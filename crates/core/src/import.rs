//! Importing the old Kaori app's data (its "export data" JSON).
//!
//! The whole import runs in one transaction: a dry run is the same code rolled back, so the
//! report it shows is exactly what a real import would do. The raw export is stored verbatim
//! in `import_records`, so anything not converted yet stays recoverable and a conversion can be
//! redone later. Every imported row carries a `source` like `kaori-app:task:<old id>`, which
//! makes re-importing the same export skip what is already there.
//!
//! Converted: folders → list collections, tasks → task bullets, routines → habits on a
//! "routines" tracker (with their ticks), the profile name → settings.
//! **Not converted yet: notes.** How a note becomes bullets is being designed with the user
//! from real examples; until then notes are only counted (and kept in the raw record).

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, NaiveDate, NaiveDateTime, TimeZone};
use rusqlite::{OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};

use crate::db::{Journal, insert_entry, new_id, now};
use crate::error::{Error, Result};
use crate::model::{Kind, NewEntry, Place, State};

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct OldExport {
    folders: Vec<OldFolder>,
    notes: Vec<serde_json::Value>,
    tasks: Vec<OldTask>,
    routines: Vec<OldRoutine>,
    profile: Option<OldProfile>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OldFolder {
    id: String,
    name: String,
    #[serde(default)]
    order: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OldTask {
    id: String,
    #[serde(default)]
    folder: Option<String>,
    #[serde(default)]
    title: String,
    #[serde(default)]
    due_date: Option<String>,
    #[serde(default)]
    reminder_at: Option<String>,
    #[serde(default)]
    done: bool,
    created_at: String,
    #[serde(default)]
    pinned: bool,
    #[serde(default)]
    links: serde_json::Map<String, serde_json::Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OldRoutine {
    id: String,
    #[serde(default)]
    title: String,
    created_at: String,
    #[serde(default)]
    completions: HashMap<String, bool>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct OldProfile {
    name: Option<String>,
}

/// What an import did (or, for a dry run, would do).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub collections: usize,
    pub tasks: usize,
    pub habits: usize,
    pub habit_ticks: usize,
    /// Notes in the export, held back until their conversion rules exist.
    pub notes_waiting: usize,
    /// Items already imported by an earlier run.
    pub skipped: usize,
    /// The profile name, if it was carried over into settings.
    pub name: Option<String>,
    pub dry_run: bool,
}

const ROUTINES_SOURCE: &str = "kaori-app:routines";

impl Journal {
    /// Import an old-app export. `tz` is the user's time zone: the old app stored instants in
    /// UTC, and a bullet's day must be the day it was on for the user.
    pub fn import_old_app<Tz: TimeZone>(
        &mut self,
        raw: &str,
        dry_run: bool,
        tz: &Tz,
    ) -> Result<ImportReport> {
        let export: OldExport = serde_json::from_str(raw)
            .map_err(|e| Error::Invalid(format!("that doesn't look like a Kaori export: {e}")))?;
        let tx = self.conn.transaction()?;
        let mut report = ImportReport {
            dry_run,
            notes_waiting: export.notes.len(),
            ..Default::default()
        };
        let known = known_sources(&tx)?;

        // Folders → list collections, in the old app's order.
        let mut folder_map: HashMap<String, String> = HashMap::new();
        let mut folders: Vec<&OldFolder> = export.folders.iter().collect();
        folders.sort_by_key(|f| f.order.unwrap_or(i64::MAX));
        for f in folders {
            let source = format!("kaori-app:folder:{}", f.id);
            if let Some(id) = collection_by_source(&tx, &source)? {
                folder_map.insert(f.id.clone(), id);
                report.skipped += 1;
                continue;
            }
            let id = insert_collection(&tx, f.name.trim(), "list", &source)?;
            folder_map.insert(f.id.clone(), id);
            report.collections += 1;
        }

        // Tasks → task bullets. A task in a folder goes onto that folder's collection; an open
        // task with a due date goes on its due day (that's when it is to be done); anything
        // else on the day it was created.
        for t in &export.tasks {
            let source = format!("kaori-app:task:{}", t.id);
            if known.contains(&source) {
                report.skipped += 1;
                continue;
            }
            let place = match t.folder.as_ref().and_then(|f| folder_map.get(f)) {
                Some(collection) => Place::collection(collection),
                None => {
                    let due = t
                        .due_date
                        .as_deref()
                        .filter(|_| !t.done)
                        .and_then(|d| local_date(d, tz));
                    let created = local_date(&t.created_at, tz).ok_or_else(|| {
                        Error::Invalid(format!("task {} has a bad createdAt", t.id))
                    })?;
                    Place::day(due.unwrap_or(created))
                }
            };
            let title = t.title.trim();
            let new = NewEntry {
                place,
                kind: Kind::Task,
                text: if title.is_empty() {
                    "untitled task".into()
                } else {
                    title.into()
                },
                priority: t.pinned,
                inspiration: false,
                parent_id: None,
            };
            let state = if t.done { State::Done } else { State::Open };
            let id = insert_entry(&tx, &new, state, None)?;
            let remind_at = t
                .reminder_at
                .as_deref()
                .filter(|_| !t.done)
                .and_then(|r| local_datetime(r, tz))
                .map(|r| r.format("%Y-%m-%dT%H:%M:%S").to_string());
            tx.execute(
                "UPDATE entries SET source = ?2, links = ?3, created_at = ?4, remind_at = ?5
                 WHERE id = ?1",
                params![
                    id,
                    source,
                    serde_json::Value::Object(t.links.clone()).to_string(),
                    t.created_at,
                    remind_at
                ],
            )?;
            report.tasks += 1;
        }

        // Routines → habits on one "routines" tracker, with their completed days as ticks.
        // Weekdays and reminder times stay in the raw record until habits can use them.
        let fresh: Vec<&OldRoutine> = export
            .routines
            .iter()
            .filter(|r| {
                let new = !known.contains(&format!("kaori-app:routine:{}", r.id));
                if !new {
                    report.skipped += 1;
                }
                new
            })
            .collect();
        if !fresh.is_empty() {
            let tracker = match collection_by_source(&tx, ROUTINES_SOURCE)? {
                Some(id) => id,
                None => {
                    report.collections += 1;
                    insert_collection(&tx, "routines", "habits", ROUTINES_SOURCE)?
                }
            };
            for r in fresh {
                let title = r.title.trim();
                let new = NewEntry {
                    place: Place::collection(&tracker),
                    kind: Kind::Note,
                    text: if title.is_empty() {
                        "untitled routine".into()
                    } else {
                        title.into()
                    },
                    priority: false,
                    inspiration: false,
                    parent_id: None,
                };
                let id = insert_entry(&tx, &new, State::Open, None)?;
                tx.execute(
                    "UPDATE entries SET source = ?2, created_at = ?3 WHERE id = ?1",
                    params![id, format!("kaori-app:routine:{}", r.id), r.created_at],
                )?;
                let ts = now();
                for (day, done) in &r.completions {
                    if !done || day.parse::<NaiveDate>().is_err() {
                        continue;
                    }
                    tx.execute(
                        "INSERT OR IGNORE INTO habit_marks (entry_id, date, updated_at)
                         VALUES (?1, ?2, ?3)",
                        params![id, day, ts],
                    )?;
                    report.habit_ticks += 1;
                }
                report.habits += 1;
            }
        }

        // The profile name, unless one is set already.
        if let Some(name) = export
            .profile
            .and_then(|p| p.name)
            .map(|n| n.trim().to_string())
            && !name.is_empty()
        {
            let has_name: Option<String> = tx
                .query_row("SELECT value FROM settings WHERE key = 'name'", [], |r| {
                    r.get(0)
                })
                .optional()?;
            let empty = has_name.is_none_or(|v| v == "\"\"");
            if empty {
                tx.execute(
                    "INSERT INTO settings (key, value, updated_at) VALUES ('name', ?1, ?2)
                     ON CONFLICT (key) DO UPDATE SET value = excluded.value,
                                                     updated_at = excluded.updated_at",
                    params![serde_json::Value::from(name.clone()).to_string(), now()],
                )?;
                report.name = Some(name);
            }
        }

        if dry_run {
            // Dropping the transaction rolls everything back.
            return Ok(report);
        }
        tx.execute(
            "INSERT INTO import_records (id, imported_at, raw) VALUES (?1, ?2, ?3)",
            params![new_id(), now(), raw],
        )?;
        tx.commit()?;
        Ok(report)
    }
}

fn known_sources(tx: &Transaction) -> Result<HashSet<String>> {
    let mut stmt =
        tx.prepare("SELECT source FROM entries WHERE source IS NOT NULL AND deleted_at IS NULL")?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<HashSet<_>>>()?;
    Ok(rows)
}

fn collection_by_source(tx: &Transaction, source: &str) -> Result<Option<String>> {
    Ok(tx
        .query_row(
            "SELECT id FROM collections WHERE source = ?1 AND deleted_at IS NULL",
            params![source],
            |r| r.get(0),
        )
        .optional()?)
}

fn insert_collection(tx: &Transaction, name: &str, kind: &str, source: &str) -> Result<String> {
    let id = new_id();
    let ts = now();
    let name = if name.is_empty() { "untitled" } else { name };
    tx.execute(
        "INSERT INTO collections (id, name, kind, position, source, created_at, updated_at)
         VALUES (?1, ?2, ?3,
                 (SELECT COALESCE(MAX(position), -1) + 1 FROM collections
                  WHERE deleted_at IS NULL),
                 ?4, ?5, ?5)",
        params![id, name, kind, source, ts],
    )?;
    Ok(id)
}

fn local_datetime<Tz: TimeZone>(iso: &str, tz: &Tz) -> Option<NaiveDateTime> {
    DateTime::parse_from_rfc3339(iso)
        .ok()
        .map(|t| t.with_timezone(tz).naive_local())
}

fn local_date<Tz: TimeZone>(iso: &str, tz: &Tz) -> Option<NaiveDate> {
    local_datetime(iso, tz).map(|t| t.date())
}

#[cfg(test)]
mod tests {
    use chrono::FixedOffset;

    use crate::db::tests::{d, journal, texts};
    use crate::model::{CollectionKind, Place, Scope, State};

    /// Invented data in the old export's shape (`kaori-app/app/profile.tsx` handleExport).
    const EXPORT: &str = r##"{
      "exportedAt": "2026-12-09T10:00:00.000Z",
      "folders": [
        { "id": "f2", "name": "home", "color": "#aaa", "note": "", "createdAt": "2026-01-01T00:00:00.000Z", "pinned": false, "order": 1 },
        { "id": "f1", "name": "work", "color": "#bbb", "note": "", "createdAt": "2026-01-01T00:00:00.000Z", "pinned": true, "order": 0 }
      ],
      "notes": [
        { "id": "n1", "folder": null, "text": "[ ] something\n- a line", "time": "", "date": "", "createdAt": "2026-03-01T09:00:00.000Z", "tags": [], "pinned": false, "links": {} }
      ],
      "tasks": [
        { "id": "t1", "folder": null, "title": "late night task", "dueDate": null, "reminderAt": null, "done": false, "createdAt": "2026-03-01T22:30:00.000Z", "pinned": true, "links": {} },
        { "id": "t2", "folder": "f1", "title": "send report", "dueDate": null, "done": true, "createdAt": "2026-03-02T09:00:00.000Z", "pinned": false, "links": {} },
        { "id": "t3", "folder": null, "title": "dentist call", "dueDate": "2026-12-20T09:00:00.000Z", "reminderAt": "2026-12-20T06:30:00.000Z", "done": false, "createdAt": "2026-12-01T09:00:00.000Z", "pinned": false, "links": { "https://example.com": "Example" } }
      ],
      "routines": [
        { "id": "r1", "title": "stretch", "daysOfWeek": [1, 3], "reminderTime": "08:00", "active": true, "createdAt": "2026-02-01T08:00:00.000Z", "pinned": false, "completions": { "2026-12-01": true, "2026-12-02": false, "2026-12-03": true }, "links": {} }
      ],
      "profile": { "name": "Sam", "initial": "s" }
    }"##;

    fn istanbul() -> FixedOffset {
        FixedOffset::east_opt(3 * 3600).unwrap()
    }

    #[test]
    fn dry_run_reports_without_writing() {
        let mut j = journal();
        let report = j.import_old_app(EXPORT, true, &istanbul()).unwrap();
        assert_eq!(
            (
                report.collections,
                report.tasks,
                report.habits,
                report.habit_ticks
            ),
            (3, 3, 1, 2)
        );
        assert_eq!(report.notes_waiting, 1);
        assert!(j.collections().unwrap().is_empty(), "rolled back");
        assert_eq!(j.settings().unwrap().name, "");
    }

    #[test]
    fn import_converts_folders_tasks_and_routines() {
        let mut j = journal();
        let tz = istanbul();
        let report = j.import_old_app(EXPORT, false, &tz).unwrap();
        assert_eq!(report.name.as_deref(), Some("Sam"));

        let index = j.collections().unwrap();
        let names: Vec<_> = index
            .iter()
            .map(|c| (c.collection.name.as_str(), c.collection.kind))
            .collect();
        assert_eq!(
            names,
            vec![
                ("work", CollectionKind::List),
                ("home", CollectionKind::List),
                ("routines", CollectionKind::Habits)
            ]
        );

        // 22:30 UTC on 1 March is already 2 March in Istanbul.
        let late = j.day(d("2026-03-02")).unwrap();
        assert_eq!(texts(&late), vec![(0, "late night task")]);
        assert!(late[0].priority, "pinned → priority");

        // Foldered task lands on its collection, done.
        let work = j
            .place(&Place::collection(&index[0].collection.id))
            .unwrap();
        assert_eq!(
            (work[0].text.as_str(), work[0].state),
            ("send report", State::Done)
        );
        assert_eq!(work[0].scope, Scope::Collection);

        // Open task with a due date sits on its due day, reminder in local time, links kept.
        let due = j.day(d("2026-12-20")).unwrap();
        assert_eq!(due[0].text, "dentist call");
        assert_eq!(due[0].remind_at.as_deref(), Some("2026-12-20T09:30:00"));
        assert_eq!(
            due[0]
                .links
                .get("https://example.com")
                .and_then(|v| v.as_str()),
            Some("Example")
        );
        assert_eq!(due[0].source.as_deref(), Some("kaori-app:task:t3"));

        // Routine → habit with its done days ticked (false completions ignored).
        let tracker = &index[2].collection.id;
        let marks = j
            .habit_marks(tracker, d("2026-12-01"), d("2026-12-31"))
            .unwrap();
        assert_eq!(
            marks.iter().map(|m| m.date.to_string()).collect::<Vec<_>>(),
            vec!["2026-12-01", "2026-12-03"]
        );

        let raw: i64 = j
            .conn
            .query_row("SELECT COUNT(*) FROM import_records", [], |r| r.get(0))
            .unwrap();
        assert_eq!(raw, 1, "raw export kept");
    }

    #[test]
    fn reimporting_skips_what_is_already_there() {
        let mut j = journal();
        j.import_old_app(EXPORT, false, &istanbul()).unwrap();
        let again = j.import_old_app(EXPORT, false, &istanbul()).unwrap();
        assert_eq!((again.collections, again.tasks, again.habits), (0, 0, 0));
        assert_eq!(again.skipped, 2 + 3 + 1);
        assert_eq!(j.collections().unwrap().len(), 3);
        assert_eq!(again.name, None, "name already set");
    }

    #[test]
    fn garbage_is_rejected_cleanly() {
        let mut j = journal();
        assert!(j.import_old_app("not json", true, &istanbul()).is_err());
        assert!(
            j.import_old_app(r#"{"tasks": [{"id": 1}]}"#, true, &istanbul())
                .is_err()
        );
    }
}
