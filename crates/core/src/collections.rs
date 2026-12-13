//! Collections — named pages of their own (projects, lists, habit trackers) — and the index
//! that lists them. A collection's bullets are ordinary entries with scope `collection`, so
//! everything in `db.rs` (logging, nesting, states, migrating) works on them unchanged.

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension, Row, params};

use crate::db::{ENTRY_COLUMNS, Journal, now, row_to_entry};
use crate::error::{Error, Result};
use crate::model::{
    Collection, CollectionKind, CollectionSummary, Entry, HabitMark, MoodMark, Scope,
};

const COLLECTION_COLUMNS: &str = "id, name, kind, position, created_at, updated_at";

/// The kind of a live collection, or `NotFound`. Also the existence check used when logging
/// or migrating onto a collection.
pub(crate) fn collection_kind(conn: &Connection, id: &str) -> Result<CollectionKind> {
    let kind: Option<String> = conn
        .query_row(
            "SELECT kind FROM collections WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |r| r.get(0),
        )
        .optional()?;
    let kind = kind.ok_or_else(|| Error::NotFound(id.to_string()))?;
    CollectionKind::parse(&kind)
        .ok_or_else(|| Error::Invalid(format!("bad collection kind {kind}")))
}

fn row_to_collection(row: &Row) -> rusqlite::Result<Collection> {
    let kind: String = row.get(2)?;
    Ok(Collection {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: CollectionKind::parse(&kind).unwrap_or(CollectionKind::List),
        position: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn clean_name(name: &str) -> Result<&str> {
    let name = name.trim();
    if name.is_empty() {
        return Err(Error::Invalid("a collection needs a name".into()));
    }
    Ok(name)
}

impl Journal {
    /// The index: every collection in order, with how much is on each.
    pub fn collections(&self) -> Result<Vec<CollectionSummary>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {cols},
                    (SELECT COUNT(*) FROM entries e
                     WHERE e.scope = 'collection' AND e.collection_id = c.id
                       AND e.deleted_at IS NULL AND e.parent_id IS NULL),
                    (SELECT COUNT(*) FROM entries e
                     WHERE e.scope = 'collection' AND e.collection_id = c.id
                       AND e.deleted_at IS NULL AND e.kind = 'task' AND e.state = 'open')
             FROM collections c
             WHERE c.deleted_at IS NULL
             ORDER BY c.position, c.created_at",
            cols = COLLECTION_COLUMNS
                .split(", ")
                .map(|c| format!("c.{c}"))
                .collect::<Vec<_>>()
                .join(", ")
        ))?;
        let rows = stmt
            .query_map([], |r| {
                Ok(CollectionSummary {
                    collection: row_to_collection(r)?,
                    entries: r.get(6)?,
                    open_tasks: r.get(7)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn collection(&self, id: &str) -> Result<Collection> {
        self.conn
            .query_row(
                &format!(
                    "SELECT {COLLECTION_COLUMNS} FROM collections
                     WHERE id = ?1 AND deleted_at IS NULL"
                ),
                params![id],
                row_to_collection,
            )
            .optional()?
            .ok_or_else(|| Error::NotFound(id.to_string()))
    }

    /// Add a collection at the end of the index.
    pub fn create_collection(&mut self, name: &str, kind: CollectionKind) -> Result<Collection> {
        let name = clean_name(name)?;
        let id = crate::db::new_id();
        let ts = now();
        self.conn.execute(
            "INSERT INTO collections (id, name, kind, position, created_at, updated_at)
             VALUES (?1, ?2, ?3,
                     (SELECT COALESCE(MAX(position), -1) + 1 FROM collections
                      WHERE deleted_at IS NULL),
                     ?4, ?4)",
            params![id, name, kind.as_str(), ts],
        )?;
        self.collection(&id)
    }

    pub fn rename_collection(&mut self, id: &str, name: &str) -> Result<Collection> {
        let name = clean_name(name)?;
        let n = self.conn.execute(
            "UPDATE collections SET name = ?2, updated_at = ?3
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, name, now()],
        )?;
        if n == 0 {
            return Err(Error::NotFound(id.to_string()));
        }
        self.collection(id)
    }

    /// Remove a collection and the bullets on it (tombstoned). Dated bullets that merely
    /// carry it as a label stay where they are, unlabelled.
    pub fn delete_collection(&mut self, id: &str) -> Result<()> {
        self.collection(id)?;
        let ts = now();
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE entries SET deleted_at = ?2, updated_at = ?2
             WHERE scope = 'collection' AND collection_id = ?1 AND deleted_at IS NULL",
            params![id, ts],
        )?;
        tx.execute(
            "UPDATE entries SET collection_id = NULL, updated_at = ?2
             WHERE scope <> 'collection' AND collection_id = ?1",
            params![id, ts],
        )?;
        // Threads to it lead nowhere now.
        tx.execute(
            "UPDATE entries SET thread_id = NULL, updated_at = ?2 WHERE thread_id = ?1",
            params![id, ts],
        )?;
        tx.execute(
            "UPDATE collections SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![id, ts],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Thread a bullet to a collection (or, with `None`, cut its thread). A bullet on that
    /// collection itself can't thread to it.
    pub fn set_thread(&mut self, entry_id: &str, collection_id: Option<&str>) -> Result<Entry> {
        let entry = self.get(entry_id)?;
        if let Some(c) = collection_id {
            collection_kind(&self.conn, c)?;
            if entry.scope == Scope::Collection && entry.collection_id.as_deref() == Some(c) {
                return Err(Error::Invalid(
                    "a bullet on a collection is already there".into(),
                ));
            }
        }
        self.conn.execute(
            "UPDATE entries SET thread_id = ?2, updated_at = ?3
             WHERE id = ?1 AND deleted_at IS NULL",
            params![entry_id, collection_id, now()],
        )?;
        self.get(entry_id)
    }

    /// The bullets threaded to a collection, newest first.
    pub fn threads_to(&self, collection_id: &str) -> Result<Vec<Entry>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {ENTRY_COLUMNS} FROM entries
             WHERE thread_id = ?1 AND deleted_at IS NULL
             ORDER BY created_at DESC, id DESC"
        ))?;
        let rows = stmt
            .query_map(params![collection_id], row_to_entry)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Swap a collection with its neighbour above (`up`) or below in the index.
    pub fn move_collection(&mut self, id: &str, up: bool) -> Result<()> {
        let me = self.collection(id)?;
        let (cmp, order) = if up { ("<", "DESC") } else { (">", "ASC") };
        let tx = self.conn.transaction()?;
        let neighbour: Option<(String, i64)> = tx
            .query_row(
                &format!(
                    "SELECT id, position FROM collections
                     WHERE deleted_at IS NULL AND position {cmp} ?1
                     ORDER BY position {order} LIMIT 1"
                ),
                params![me.position],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((other, pos)) = neighbour {
            let ts = now();
            tx.execute(
                "UPDATE collections SET position = ?2, updated_at = ?3 WHERE id = ?1",
                params![id, pos, ts],
            )?;
            tx.execute(
                "UPDATE collections SET position = ?2, updated_at = ?3 WHERE id = ?1",
                params![other, me.position, ts],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    // ── Habit trackers ───────────────────────────────────────────────────────────────────

    /// Ticks on a habit tracker's habits for days in `from..=to`.
    pub fn habit_marks(
        &self,
        collection_id: &str,
        from: NaiveDate,
        to: NaiveDate,
    ) -> Result<Vec<HabitMark>> {
        let mut stmt = self.conn.prepare(
            "SELECT m.entry_id, m.date FROM habit_marks m
             JOIN entries e ON e.id = m.entry_id
             WHERE e.collection_id = ?1 AND e.scope = 'collection' AND e.deleted_at IS NULL
               AND m.deleted_at IS NULL AND m.date >= ?2 AND m.date <= ?3
             ORDER BY m.date",
        )?;
        let rows = stmt
            .query_map(
                params![collection_id, from.to_string(), to.to_string()],
                |r| {
                    let date: String = r.get(1)?;
                    Ok((r.get::<_, String>(0)?, date))
                },
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows
            .into_iter()
            .filter_map(|(entry_id, date)| {
                Some(HabitMark {
                    entry_id,
                    date: date.parse().ok()?,
                })
            })
            .collect())
    }

    /// Tick or untick a habit for `date`. Returns whether it is ticked now.
    pub fn toggle_habit(&mut self, entry_id: &str, date: NaiveDate) -> Result<bool> {
        let entry = self.get(entry_id)?;
        let on_tracker = entry.scope == Scope::Collection
            && entry
                .collection_id
                .as_deref()
                .map(|c| collection_kind(&self.conn, c))
                .transpose()?
                == Some(CollectionKind::Habits);
        if !on_tracker {
            return Err(Error::Invalid("that bullet isn't a habit".into()));
        }
        let ticked: Option<Option<String>> = self
            .conn
            .query_row(
                "SELECT deleted_at FROM habit_marks WHERE entry_id = ?1 AND date = ?2",
                params![entry_id, date.to_string()],
                |r| r.get(0),
            )
            .optional()?;
        // A row with deleted_at NULL is a live tick; flip it. Unticks are tombstones too.
        let now_on = !matches!(ticked, Some(None));
        let ts = now();
        self.conn.execute(
            "INSERT INTO habit_marks (entry_id, date, updated_at, deleted_at)
             VALUES (?1, ?2, ?3, CASE WHEN ?4 THEN NULL ELSE ?3 END)
             ON CONFLICT (entry_id, date) DO UPDATE
             SET updated_at = excluded.updated_at, deleted_at = excluded.deleted_at",
            params![entry_id, date.to_string(), ts, now_on],
        )?;
        Ok(now_on)
    }

    // ── Mood trackers ────────────────────────────────────────────────────────────────────

    /// The moods on a mood tracker for days in `from..=to`.
    pub fn mood_marks(
        &self,
        collection_id: &str,
        from: NaiveDate,
        to: NaiveDate,
    ) -> Result<Vec<MoodMark>> {
        let mut stmt = self.conn.prepare(
            "SELECT date, level FROM mood_marks
             WHERE collection_id = ?1 AND deleted_at IS NULL AND date >= ?2 AND date <= ?3
             ORDER BY date",
        )?;
        let rows = stmt
            .query_map(
                params![collection_id, from.to_string(), to.to_string()],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, u8>(1)?)),
            )?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows
            .into_iter()
            .filter_map(|(date, level)| {
                Some(MoodMark {
                    date: date.parse().ok()?,
                    level,
                })
            })
            .collect())
    }

    /// Set a day's mood (1 low – 5 high) on a mood tracker, or clear it with `None`
    /// (tombstoned).
    pub fn set_mood(
        &mut self,
        collection_id: &str,
        date: NaiveDate,
        level: Option<u8>,
    ) -> Result<()> {
        if collection_kind(&self.conn, collection_id)? != CollectionKind::Mood {
            return Err(Error::Invalid(
                "that collection isn't a mood tracker".into(),
            ));
        }
        let ts = now();
        match level {
            Some(level) => {
                if !(1..=5).contains(&level) {
                    return Err(Error::Invalid("a mood is from 1 to 5".into()));
                }
                self.conn.execute(
                    "INSERT INTO mood_marks (collection_id, date, level, updated_at, deleted_at)
                     VALUES (?1, ?2, ?3, ?4, NULL)
                     ON CONFLICT (collection_id, date) DO UPDATE
                     SET level = excluded.level, updated_at = excluded.updated_at,
                         deleted_at = NULL",
                    params![collection_id, date.to_string(), level, ts],
                )?;
            }
            None => {
                self.conn.execute(
                    "UPDATE mood_marks SET deleted_at = ?3, updated_at = ?3
                     WHERE collection_id = ?1 AND date = ?2 AND deleted_at IS NULL",
                    params![collection_id, date.to_string(), ts],
                )?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::db::tests::{d, journal, texts};
    use crate::error::Error;
    use crate::model::{CollectionKind, Place, Scope, State};

    #[test]
    fn the_index_lists_collections_in_order_with_counts() {
        let mut j = journal();
        let trip = j
            .create_collection("trip to japan", CollectionKind::List)
            .unwrap();
        let habits = j
            .create_collection("habits", CollectionKind::Habits)
            .unwrap();
        j.log(
            Place::collection(&trip.id),
            "book flights\nx get visa\n- ryokan list\n  - kyoto",
            None,
        )
        .unwrap();
        j.log(Place::collection(&habits.id), "- read\n- run", None)
            .unwrap();

        let index = j.collections().unwrap();
        let rows: Vec<_> = index
            .iter()
            .map(|s| (s.collection.name.as_str(), s.entries, s.open_tasks))
            .collect();
        assert_eq!(rows, vec![("trip to japan", 3, 1), ("habits", 2, 0)]);

        j.move_collection(&habits.id, true).unwrap();
        assert_eq!(j.collections().unwrap()[0].collection.name, "habits");
        j.rename_collection(&trip.id, "japan 2027").unwrap();
        assert_eq!(j.collection(&trip.id).unwrap().name, "japan 2027");
        assert!(j.create_collection("   ", CollectionKind::List).is_err());
    }

    #[test]
    fn a_collection_is_a_page_of_ordinary_bullets() {
        let mut j = journal();
        let c = j
            .create_collection("reading", CollectionKind::List)
            .unwrap();
        let e = j
            .log(
                Place::collection(&c.id),
                "dune\n  - borrow from Sam\nsnow crash",
                None,
            )
            .unwrap();
        assert_eq!(e[0].scope, Scope::Collection);
        assert_eq!(e[0].collection_id.as_deref(), Some(c.id.as_str()));
        j.reorder(&e[2].id, true).unwrap();
        assert_eq!(
            texts(&j.place(&Place::collection(&c.id)).unwrap()),
            vec![(0, "snow crash"), (0, "dune"), (1, "borrow from Sam")]
        );
        assert!(
            j.day(e[0].log_date).unwrap().is_empty(),
            "not on any daily log"
        );
    }

    #[test]
    fn tasks_move_between_logs_and_collections() {
        let mut j = journal();
        let today = d("2026-12-09");
        let project = j.create_collection("garden", CollectionKind::List).unwrap();
        let task = j
            .log(Place::day(today), "* buy seeds", None)
            .unwrap()
            .remove(0);

        // Day → collection.
        let on_project = j
            .migrate(&task.id, Place::collection(&project.id), today)
            .unwrap();
        assert_eq!(j.get(&task.id).unwrap().state, State::Migrated);
        assert_eq!(
            (on_project.scope, on_project.priority),
            (Scope::Collection, true)
        );

        // Collection → a past-or-present day is fine (it was never dated), and the copy keeps
        // the collection as a label.
        let back = j
            .migrate(&on_project.id, Place::day(d("2026-12-01")), today)
            .unwrap();
        assert_eq!(back.collection_id.as_deref(), Some(project.id.as_str()));
        assert_eq!(back.scope, Scope::Day);

        // Not onto the collection it is already on.
        let again = j
            .log(Place::collection(&project.id), "water", None)
            .unwrap()
            .remove(0);
        assert!(
            j.migrate(&again.id, Place::collection(&project.id), today)
                .is_err()
        );
    }

    #[test]
    fn deleting_a_collection_keeps_labelled_daily_bullets() {
        let mut j = journal();
        let today = d("2026-12-09");
        let c = j
            .create_collection("move house", CollectionKind::List)
            .unwrap();
        let on_page = j
            .log(Place::collection(&c.id), "pack books", None)
            .unwrap()
            .remove(0);
        let dated = j.migrate(&on_page.id, Place::day(today), today).unwrap();
        j.delete_collection(&c.id).unwrap();
        assert!(j.collections().unwrap().is_empty());
        assert!(matches!(j.get(&on_page.id), Err(Error::NotFound(_))));
        let survivor = j.get(&dated.id).unwrap();
        assert_eq!(survivor.collection_id, None);
        assert!(j.log(Place::collection(&c.id), "late", None).is_err());
    }

    #[test]
    fn threads_point_bullets_at_a_collection() {
        let mut j = journal();
        let trip = j
            .create_collection("trip to japan", CollectionKind::List)
            .unwrap();
        let other = j.create_collection("misc", CollectionKind::List).unwrap();
        let day = j
            .log(Place::day(d("2026-12-01")), "book the ryokan", None)
            .unwrap()
            .remove(0);
        let later = j
            .log(Place::day(d("2026-12-05")), "- rail pass prices", None)
            .unwrap()
            .remove(0);
        j.set_thread(&day.id, Some(&trip.id)).unwrap();
        let threaded = j.set_thread(&later.id, Some(&trip.id)).unwrap();
        assert_eq!(threaded.thread_id.as_deref(), Some(trip.id.as_str()));

        let here: Vec<_> = j
            .threads_to(&trip.id)
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(
            here,
            vec!["rail pass prices", "book the ryokan"],
            "newest first"
        );
        assert!(j.threads_to(&other.id).unwrap().is_empty());

        // A carried copy keeps the thread; cutting it removes it from the list.
        let copy = j
            .migrate(&day.id, Place::day(d("2026-12-06")), d("2026-12-06"))
            .unwrap();
        assert_eq!(copy.thread_id.as_deref(), Some(trip.id.as_str()));
        j.set_thread(&later.id, None).unwrap();
        assert_eq!(j.threads_to(&trip.id).unwrap().len(), 2, "original + copy");

        // Not to its own page, not to a missing collection; cleared when the target goes.
        let on_trip = j
            .log(Place::collection(&trip.id), "visa?", None)
            .unwrap()
            .remove(0);
        assert!(j.set_thread(&on_trip.id, Some(&trip.id)).is_err());
        assert!(j.set_thread(&day.id, Some("nope")).is_err());
        j.delete_collection(&trip.id).unwrap();
        assert_eq!(j.get(&copy.id).unwrap().thread_id, None);
    }

    #[test]
    fn a_mood_tracker_keeps_one_mood_per_day() {
        let mut j = journal();
        let moods = j.create_collection("mood", CollectionKind::Mood).unwrap();
        j.set_mood(&moods.id, d("2026-12-01"), Some(4)).unwrap();
        j.set_mood(&moods.id, d("2026-12-02"), Some(2)).unwrap();
        j.set_mood(&moods.id, d("2026-12-02"), Some(3)).unwrap();
        j.set_mood(&moods.id, d("2026-11-30"), Some(5)).unwrap();
        let dec: Vec<_> = j
            .mood_marks(&moods.id, d("2026-12-01"), d("2026-12-31"))
            .unwrap()
            .into_iter()
            .map(|m| (m.date.to_string(), m.level))
            .collect();
        assert_eq!(
            dec,
            vec![("2026-12-01".to_string(), 4), ("2026-12-02".to_string(), 3)]
        );

        j.set_mood(&moods.id, d("2026-12-01"), None).unwrap();
        assert_eq!(
            j.mood_marks(&moods.id, d("2026-12-01"), d("2026-12-31"))
                .unwrap()
                .len(),
            1
        );
        j.set_mood(&moods.id, d("2026-12-01"), Some(1)).unwrap();
        assert_eq!(
            j.mood_marks(&moods.id, d("2026-12-01"), d("2026-12-01"))
                .unwrap()[0]
                .level,
            1,
            "a cleared day can be set again"
        );

        for level in [0, 6] {
            assert!(j.set_mood(&moods.id, d("2026-12-03"), Some(level)).is_err());
        }
        let list = j.create_collection("list", CollectionKind::List).unwrap();
        assert!(j.set_mood(&list.id, d("2026-12-03"), Some(3)).is_err());
    }

    #[test]
    fn upgrading_to_mood_trackers_keeps_collections_and_their_bullets() {
        use crate::db::Journal;
        use rusqlite::Connection;
        let path = std::env::temp_dir().join(format!("kaori-v8-{}.db", crate::db::new_id()));
        {
            let mut j = Journal::open(&path).unwrap();
            let c = j.create_collection("house", CollectionKind::List).unwrap();
            j.log(Place::collection(&c.id), "fix the tap", None)
                .unwrap();
        }
        // Roll the schema version back to before step 8 and undo it, as an old install.
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "PRAGMA foreign_keys = OFF;
                 DROP TABLE day_plans;
                 DROP TABLE mood_marks;
                 CREATE TABLE c7 AS SELECT * FROM collections;
                 DROP TABLE collections;
                 CREATE TABLE collections (
                     id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT,
                     position INTEGER NOT NULL DEFAULT 0, source TEXT,
                     created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
                     kind TEXT NOT NULL DEFAULT 'list' CHECK (kind IN ('list', 'habits')));
                 INSERT INTO collections SELECT * FROM c7;
                 DROP TABLE c7;
                 PRAGMA user_version = 7;",
            )
            .unwrap();
        }
        let mut j = Journal::open(&path).unwrap();
        let index = j.collections().unwrap();
        assert_eq!(index[0].collection.name, "house");
        let page = j
            .place(&Place::collection(&index[0].collection.id))
            .unwrap();
        assert_eq!(page[0].text, "fix the tap");
        assert!(j.create_collection("mood", CollectionKind::Mood).is_ok());
        drop(j);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn habits_tick_per_day() {
        let mut j = journal();
        let tracker = j
            .create_collection("habits", CollectionKind::Habits)
            .unwrap();
        let read = j
            .log(Place::collection(&tracker.id), "- read", None)
            .unwrap()
            .remove(0);

        assert!(j.toggle_habit(&read.id, d("2026-12-01")).unwrap());
        assert!(j.toggle_habit(&read.id, d("2026-12-03")).unwrap());
        assert!(
            !j.toggle_habit(&read.id, d("2026-12-03")).unwrap(),
            "untick"
        );
        assert!(
            j.toggle_habit(&read.id, d("2026-12-03")).unwrap(),
            "tick again"
        );
        assert!(j.toggle_habit(&read.id, d("2026-11-30")).unwrap());

        let marks = j
            .habit_marks(&tracker.id, d("2026-12-01"), d("2026-12-31"))
            .unwrap();
        let days: Vec<_> = marks.iter().map(|m| m.date.to_string()).collect();
        assert_eq!(days, vec!["2026-12-01", "2026-12-03"]);

        let list = j
            .create_collection("not habits", CollectionKind::List)
            .unwrap();
        let plain = j
            .log(Place::collection(&list.id), "- x", None)
            .unwrap()
            .remove(0);
        assert!(j.toggle_habit(&plain.id, d("2026-12-01")).is_err());
        let task = j
            .log(Place::day(d("2026-12-09")), "task", None)
            .unwrap()
            .remove(0);
        assert!(
            j.migrate(&task.id, Place::collection(&tracker.id), d("2026-12-09"))
                .is_err(),
            "tasks don't go onto a habit tracker"
        );
    }
}
