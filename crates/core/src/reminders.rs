//! Reminders on bullets. A reminder is a local wall-clock time on an open bullet; the shells
//! turn it into a notification (desktop polls [`Journal::due_reminders`] while running,
//! Android schedules [`Journal::upcoming_reminders`] with the OS).

use chrono::{Duration, NaiveDateTime};
use rusqlite::params;

use crate::db::{ENTRY_COLUMNS, Journal, now, row_to_entry};
use crate::error::{Error, Result};
use crate::model::{Entry, State};

/// Stored format for reminder times: sortable as text.
const FORMAT: &str = "%Y-%m-%dT%H:%M:%S";

/// Reminders missed by more than this (the app was closed) are dropped rather than fired late.
const GRACE: Duration = Duration::hours(12);

impl Journal {
    /// Set or clear a bullet's reminder. Setting it again re-arms it.
    pub fn set_reminder(&mut self, id: &str, at: Option<NaiveDateTime>) -> Result<Entry> {
        let entry = self.get(id)?;
        if at.is_some() && entry.state != State::Open {
            return Err(Error::Invalid(
                "only open bullets can have a reminder".into(),
            ));
        }
        let at = at.map(stamp);
        self.conn.execute(
            "UPDATE entries SET remind_at = ?2, reminded_at = NULL, updated_at = ?3 WHERE id = ?1",
            params![id, at, now()],
        )?;
        self.get(id)
    }

    /// Reminders that are due at `now` (local time) and haven't fired: open, not deleted,
    /// and due within the last [`GRACE`] period.
    pub fn due_reminders(&self, now: NaiveDateTime) -> Result<Vec<Entry>> {
        self.reminder_query(
            "remind_at <= ?1 AND remind_at > ?2 AND reminded_at IS NULL",
            &[&stamp(now), &stamp(now - GRACE)],
        )
    }

    /// Reminders still ahead of `now`, soonest first — what a phone schedules with the OS.
    pub fn upcoming_reminders(&self, now: NaiveDateTime) -> Result<Vec<Entry>> {
        self.reminder_query("remind_at > ?1", &[&stamp(now)])
    }

    /// Record that a reminder fired, so it doesn't fire again.
    pub fn mark_reminded(&mut self, id: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE entries SET reminded_at = ?2 WHERE id = ?1",
            params![id, now()],
        )?;
        Ok(())
    }

    fn reminder_query(&self, filter: &str, values: &[&dyn rusqlite::ToSql]) -> Result<Vec<Entry>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {ENTRY_COLUMNS} FROM entries
             WHERE deleted_at IS NULL AND state = 'open' AND remind_at IS NOT NULL AND {filter}
             ORDER BY remind_at"
        ))?;
        let rows = stmt
            .query_map(values, row_to_entry)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }
}

fn stamp(t: NaiveDateTime) -> String {
    t.format(FORMAT).to_string()
}

#[cfg(test)]
mod tests {
    use crate::db::tests::{d, journal};
    use crate::model::{Place, State};
    use chrono::NaiveDateTime;

    fn t(s: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M").unwrap()
    }

    #[test]
    fn reminders_fire_once_within_the_grace_period() {
        let mut j = journal();
        let e = j
            .log(Place::day(d("2026-12-09")), "call the bank\npay rent", None)
            .unwrap();
        j.set_reminder(&e[0].id, Some(t("2026-12-09 14:00")))
            .unwrap();
        j.set_reminder(&e[1].id, Some(t("2026-12-10 09:00")))
            .unwrap();
        assert_eq!(
            j.get(&e[0].id).unwrap().remind_at.as_deref(),
            Some("2026-12-09T14:00:00")
        );

        assert!(j.due_reminders(t("2026-12-09 13:59")).unwrap().is_empty());
        let due = j.due_reminders(t("2026-12-09 14:00")).unwrap();
        assert_eq!(due.len(), 1);
        j.mark_reminded(&due[0].id).unwrap();
        assert!(
            j.due_reminders(t("2026-12-09 14:30")).unwrap().is_empty(),
            "fires once"
        );

        let upcoming = j.upcoming_reminders(t("2026-12-09 15:00")).unwrap();
        assert_eq!(
            upcoming.iter().map(|e| e.text.as_str()).collect::<Vec<_>>(),
            vec!["pay rent"]
        );

        // Opened a day late: too stale to fire.
        assert!(j.due_reminders(t("2026-12-11 10:00")).unwrap().is_empty());
    }

    #[test]
    fn finished_or_rearmed_reminders() {
        let mut j = journal();
        let e = j
            .log(Place::day(d("2026-12-09")), "water plants", None)
            .unwrap()
            .remove(0);
        j.set_reminder(&e.id, Some(t("2026-12-09 08:00"))).unwrap();
        j.set_state(&e.id, State::Done).unwrap();
        assert!(
            j.due_reminders(t("2026-12-09 08:00")).unwrap().is_empty(),
            "done: no reminder"
        );
        assert!(j.set_reminder(&e.id, Some(t("2026-12-09 09:00"))).is_err());

        j.set_state(&e.id, State::Open).unwrap();
        j.set_reminder(&e.id, Some(t("2026-12-09 09:00"))).unwrap();
        j.mark_reminded(&e.id).unwrap();
        j.set_reminder(&e.id, Some(t("2026-12-09 10:00"))).unwrap();
        assert_eq!(
            j.due_reminders(t("2026-12-09 10:00")).unwrap().len(),
            1,
            "re-armed"
        );
        j.set_reminder(&e.id, None).unwrap();
        assert!(
            j.due_reminders(t("2026-12-09 10:00")).unwrap().is_empty(),
            "cleared"
        );
    }
}
