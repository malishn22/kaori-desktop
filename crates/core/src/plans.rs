//! The monthly calendar's plans: one thing per day, the way the method's monthly page has one
//! line per day. A plan is an ordinary bullet of that day's log, either the one chosen for the
//! day (typed or moved there from the calendar, or picked) or, with no choice, the day's first
//! action or experience. Nothing is copied: the choice is only a pointer, so a bullet that is
//! struck, deleted or carried away stops being the plan and the day falls back.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Transaction, params};

use crate::db::{Journal, carry, carry_back, delete_tree, get_entry, log_lines, now};
use crate::error::{Error, Result};
use crate::model::{Entry, Kind, Place, Scope, State};

/// Whether a bullet still stands where it is: planned, or done and worth seeing.
fn stands(e: &Entry) -> bool {
    matches!(e.state, State::Open | State::Done)
}

impl Journal {
    /// The plan of each day of the month containing `date` that has one, in date order.
    pub fn month_plans(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        let chosen: HashMap<String, String> = self
            .conn
            .prepare("SELECT date, entry_id FROM day_plans WHERE deleted_at IS NULL")?
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let days = self.month_days(date)?;
        let mut plans = Vec::new();
        for day in days.chunk_by(|a, b| a.log_date == b.log_date) {
            let choice = chosen.get(&day[0].log_date.to_string());
            let plan = day
                .iter()
                .find(|e| Some(&e.id) == choice && stands(e))
                .or_else(|| {
                    day.iter()
                        .find(|e| matches!(e.kind, Kind::Task | Kind::Event) && stands(e))
                });
            plans.extend(plan.cloned());
        }
        Ok(plans)
    }

    /// Make a bullet the plan of the day it is on, in place of that day's earlier choice.
    pub fn set_day_plan(&mut self, entry_id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        choose(&tx, entry_id)?;
        tx.commit()?;
        Ok(())
    }

    /// Type one thing onto a day from the calendar: logged there (rapid-log keys work) and
    /// made the day's plan.
    pub fn plan_day(&mut self, date: NaiveDate, text: &str) -> Result<Entry> {
        let key = self.signifiers()?;
        let tx = self.conn.transaction()?;
        let ids = log_lines(&tx, &key, Place::day(date), text, None)?;
        let [id] = ids.as_slice() else {
            return Err(Error::Invalid("a day's plan is one line of text".into()));
        };
        choose(&tx, id)?;
        tx.commit()?;
        self.get(id)
    }

    /// Move an open action onto a day (by [`Journal::migrate`]'s rules) and make it the
    /// day's plan. Returns the copy on that day.
    pub fn move_to_day(&mut self, id: &str, date: NaiveDate, today: NaiveDate) -> Result<Entry> {
        let tx = self.conn.transaction()?;
        let copy = carry(&tx, id, Place::day(date), today)?;
        choose(&tx, &copy)?;
        tx.commit()?;
        self.get(&copy)
    }

    /// Take a bullet off its day: one that was moved there goes back to where it came from,
    /// anything else is deleted (with what is nested under it).
    pub fn take_off_day(&mut self, id: &str) -> Result<()> {
        let tx = self.conn.transaction()?;
        let entry = get_entry(&tx, id)?;
        if entry.scope != Scope::Day || !stands(&entry) {
            return Err(Error::Invalid(
                "only a bullet still standing on a day can be taken off it".into(),
            ));
        }
        if !carry_back(&tx, id)? {
            delete_tree(&tx, id)?;
        }
        tx.commit()?;
        Ok(())
    }
}

fn choose(tx: &Transaction, entry_id: &str) -> Result<()> {
    let entry = get_entry(tx, entry_id)?;
    if entry.scope != Scope::Day {
        return Err(Error::Invalid(
            "only a bullet on a day can be its plan".into(),
        ));
    }
    if !stands(&entry) {
        return Err(Error::Invalid(
            "a struck or carried bullet can't be a day's plan".into(),
        ));
    }
    tx.execute(
        "INSERT INTO day_plans (date, entry_id, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (date) DO UPDATE
         SET entry_id = excluded.entry_id, updated_at = excluded.updated_at, deleted_at = NULL",
        params![entry.log_date.to_string(), entry_id, now()],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::{d, journal};

    const TODAY: &str = "2026-12-09";

    fn log(j: &mut Journal, date: &str, text: &str) -> Vec<Entry> {
        j.log(Place::day(d(date)), text, None).unwrap()
    }

    /// The month's plans as "day text".
    fn plans(j: &Journal) -> Vec<String> {
        j.month_plans(d(TODAY))
            .unwrap()
            .iter()
            .map(|e| format!("{} {}", &e.log_date.to_string()[8..], e.text))
            .collect()
    }

    #[test]
    fn without_a_choice_a_day_shows_its_first_action_or_experience() {
        let mut j = journal();
        log(
            &mut j,
            "2026-12-24",
            "- buy paper first\no family dinner\nwrap gifts",
        );
        log(&mut j, "2026-12-03", "= tired\n- just a note");
        log(&mut j, "2026-12-04", "call the bank\no dentist");
        log(&mut j, "2026-11-30", "last month");
        log(&mut j, "2027-01-01", "next month");
        j.log(Place::month(d(TODAY)), "on the list", None).unwrap();
        assert_eq!(plans(&j), vec!["04 call the bank", "24 family dinner"]);
    }

    #[test]
    fn typing_moving_and_picking_each_replace_the_plan() {
        let mut j = journal();
        let first = log(&mut j, "2026-12-15", "call the bank").remove(0);
        let typed = j.plan_day(d("2026-12-15"), "o dentist 14:00").unwrap();
        assert_eq!(
            (typed.kind, typed.text.as_str()),
            (Kind::Event, "dentist 14:00")
        );
        assert_eq!(plans(&j), vec!["15 dentist 14:00"]);

        let item = j
            .log(Place::month(d(TODAY)), "* send report", None)
            .unwrap()
            .remove(0);
        let moved = j.move_to_day(&item.id, d("2026-12-15"), d(TODAY)).unwrap();
        assert_eq!(plans(&j), vec!["15 send report"]);
        assert!(moved.priority, "carried like any migration");
        assert_eq!(j.get(&item.id).unwrap().state, State::Scheduled);

        j.set_day_plan(&first.id).unwrap();
        assert_eq!(plans(&j), vec!["15 call the bank"]);
        assert_eq!(j.day(d("2026-12-15")).unwrap().len(), 3, "nothing is lost");
        let note = log(&mut j, "2026-12-15", "- signed the contract").remove(0);
        j.set_day_plan(&note.id).unwrap();
        assert_eq!(
            plans(&j),
            vec!["15 signed the contract"],
            "any bullet if picked"
        );
    }

    #[test]
    fn a_plan_that_no_longer_stands_falls_back() {
        let mut j = journal();
        log(&mut j, "2026-12-15", "call the bank");
        let a = j.plan_day(d("2026-12-15"), "a").unwrap();
        j.set_state(&a.id, State::Done).unwrap();
        assert_eq!(plans(&j), vec!["15 a"], "a done plan stays");
        j.set_state(&a.id, State::Irrelevant).unwrap();
        assert_eq!(plans(&j), vec!["15 call the bank"], "struck");

        let b = j.plan_day(d("2026-12-15"), "b").unwrap();
        j.delete(&b.id).unwrap();
        assert_eq!(plans(&j), vec!["15 call the bank"], "deleted");

        let c = j.plan_day(d("2026-12-15"), "c").unwrap();
        j.move_to_day(&c.id, d("2026-12-20"), d(TODAY)).unwrap();
        assert_eq!(plans(&j), vec!["15 call the bank", "20 c"], "carried away");
    }

    #[test]
    fn taking_off_a_typed_bullet_deletes_it() {
        let mut j = journal();
        log(&mut j, "2026-12-15", "call the bank");
        let typed = j.plan_day(d("2026-12-15"), "o dentist").unwrap();
        j.take_off_day(&typed.id).unwrap();
        assert!(j.get(&typed.id).is_err());
        assert_eq!(plans(&j), vec!["15 call the bank"]);
    }

    #[test]
    fn taking_off_a_moved_bullet_puts_it_back() {
        let mut j = journal();
        let item = j
            .log(Place::month(d(TODAY)), "send report", None)
            .unwrap()
            .remove(0);
        let day = d("2026-12-15");
        let copy = j.move_to_day(&item.id, day, d(TODAY)).unwrap();
        j.take_off_day(&copy.id).unwrap();
        assert_eq!(j.get(&item.id).unwrap().state, State::Open);
        assert!(j.day(day).unwrap().is_empty());

        // It can move again, and what happened to it on the day goes back with it.
        let copy = j.move_to_day(&item.id, day, d(TODAY)).unwrap();
        j.edit_text(&copy.id, "send final report").unwrap();
        j.set_state(&copy.id, State::Done).unwrap();
        j.log(
            Place::day(day),
            "- attach figures\n  - page 2",
            Some(&copy.id),
        )
        .unwrap();
        j.take_off_day(&copy.id).unwrap();
        assert!(j.day(day).unwrap().is_empty());
        let month: Vec<_> = j
            .month_tasks(d(TODAY))
            .unwrap()
            .into_iter()
            .map(|e| (e.depth, e.text, e.state))
            .collect();
        assert_eq!(
            month,
            vec![
                (0, "send final report".to_string(), State::Done),
                (1, "attach figures".to_string(), State::Open),
                (2, "page 2".to_string(), State::Open),
            ]
        );
    }

    #[test]
    fn taking_off_when_there_is_no_way_back() {
        let mut j = journal();
        let first = log(&mut j, "2026-12-10", "call the bank").remove(0);
        let copy = j.move_to_day(&first.id, d("2026-12-15"), d(TODAY)).unwrap();
        assert!(j.take_off_day(&first.id).is_err(), "already carried on");
        j.delete(&first.id).unwrap();
        j.take_off_day(&copy.id).unwrap();
        assert!(plans(&j).is_empty(), "its original is gone: just deleted");

        let item = j
            .log(Place::month(d(TODAY)), "not on a day", None)
            .unwrap()
            .remove(0);
        assert!(j.take_off_day(&item.id).is_err());
        assert_eq!(j.get(&item.id).unwrap().state, State::Open);
    }

    #[test]
    fn refusals_leave_nothing_behind() {
        let mut j = journal();
        let item = j
            .log(Place::month(d("2026-12-01")), "december item", None)
            .unwrap()
            .remove(0);
        assert!(j.set_day_plan(&item.id).is_err(), "not on a day");
        assert!(j.move_to_day(&item.id, d("2026-11-30"), d(TODAY)).is_err());
        assert_eq!(j.get(&item.id).unwrap().state, State::Open);
        for text in ["", "  ", "- ", "two\nlines"] {
            assert!(j.plan_day(d("2026-12-15"), text).is_err(), "{text:?}");
        }
        assert!(j.day(d("2026-12-15")).unwrap().is_empty());
        let struck = log(&mut j, "2026-12-16", "gone").remove(0);
        j.set_state(&struck.id, State::Irrelevant).unwrap();
        assert!(j.set_day_plan(&struck.id).is_err());
        assert!(plans(&j).is_empty());
    }
}
