//! The monthly calendar's plans: one thing per day, the way the method's monthly page has one
//! line per day. A plan is an ordinary bullet of that day's log, either the one chosen for the
//! day (typed or moved there from the calendar, or picked) or, with no choice, the day's first
//! action or experience. Nothing is copied: the choice is only a pointer, so a bullet that is
//! struck, deleted or carried away stops being the plan and the day falls back.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Transaction, params};

use crate::db::{Journal, carry, get_entry, log_lines, now};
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
