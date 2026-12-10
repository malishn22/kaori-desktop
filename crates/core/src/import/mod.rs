//! Importing the old Kaori app's data (its "export data" JSON).
//!
//! The whole import runs in one transaction: a dry run is the same code rolled back, so the
//! report it shows is exactly what a real import would do. The raw export is stored verbatim
//! in `import_records`. Every imported row carries a `source` like `kaori-app:note:<old id>`,
//! so re-importing the same export skips what is already there — which is also how archived
//! items, skipped by default, can be brought in later with `include_archived`.
//!
//! - folders → list collections (an archived folder only if something active is in it)
//! - notes → bullets, by the outline rules in [`outline`]: on their folder's collection, else
//!   in the "Imported" collection under a heading for the month they were written
//! - tasks → a task bullet (a multi-line title's other lines outlined under it): on their
//!   folder's collection, else their due day if still open, else under their month in
//!   "Imported" (headings newest month first, bullets under each in the order written)
//! - routines → habits on a "routines" tracker, with their ticked days
//! - the profile name → settings

use std::collections::{BTreeSet, HashMap, HashSet};

use chrono::{DateTime, NaiveDate, NaiveDateTime, TimeZone};
use rusqlite::{OptionalExtension, Transaction, params};
use serde::{Deserialize, Serialize};

use crate::db::{Journal, insert_entry, new_id, now};
use crate::error::{Error, Result};
use crate::model::{Kind, NewEntry, Place, State};

mod outline;

use outline::{Node, classify, outline, outline_note};

type Links = serde_json::Map<String, serde_json::Value>;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct OldExport {
    folders: Vec<OldFolder>,
    notes: Vec<OldNote>,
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
    #[serde(default)]
    archived: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OldNote {
    id: String,
    #[serde(default)]
    folder: Option<String>,
    #[serde(default)]
    text: String,
    created_at: String,
    #[serde(default)]
    pinned: bool,
    #[serde(default)]
    links: Links,
    #[serde(default)]
    archived: Option<bool>,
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
    links: Links,
    #[serde(default)]
    archived: Option<bool>,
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
    pub notes: usize,
    pub tasks: usize,
    /// Every bullet created from notes and from the extra lines of task titles.
    pub bullets: usize,
    pub habits: usize,
    pub habit_ticks: usize,
    /// Archived folders, notes and tasks left out (import again with archived included).
    pub archived_skipped: usize,
    /// Items already imported by an earlier run.
    pub skipped: usize,
    /// The profile name, if it was carried over into settings.
    pub name: Option<String>,
    pub dry_run: bool,
}

const ROUTINES_SOURCE: &str = "kaori-app:routines";
const IMPORTED_SOURCE: &str = "kaori-app:imported";

impl Journal {
    /// Import an old-app export. `tz` is the user's time zone: the old app stored instants in
    /// UTC, and a bullet's day must be the day it was on for the user.
    pub fn import_old_app<Tz: TimeZone>(
        &mut self,
        raw: &str,
        dry_run: bool,
        include_archived: bool,
        tz: &Tz,
    ) -> Result<ImportReport> {
        let export: OldExport = serde_json::from_str(raw)
            .map_err(|e| Error::Invalid(format!("that doesn't look like a Kaori export: {e}")))?;
        let tx = self.conn.transaction()?;
        let mut report = ImportReport {
            dry_run,
            ..Default::default()
        };
        let known = known_sources(&tx)?;
        let wanted = |archived: Option<bool>| include_archived || !archived.unwrap_or(false);

        // Folders → list collections, in the old app's order. An archived folder is skipped
        // unless something being imported belongs to it.
        let used: HashSet<&str> = export
            .notes
            .iter()
            .filter(|n| wanted(n.archived))
            .filter_map(|n| n.folder.as_deref())
            .chain(
                export
                    .tasks
                    .iter()
                    .filter(|t| wanted(t.archived))
                    .filter_map(|t| t.folder.as_deref()),
            )
            .collect();
        let mut folder_map: HashMap<String, String> = HashMap::new();
        let mut folders: Vec<&OldFolder> = export.folders.iter().collect();
        folders.sort_by_key(|f| f.order.unwrap_or(i64::MAX));
        for f in folders {
            if !wanted(f.archived) && !used.contains(f.id.as_str()) {
                report.archived_skipped += 1;
                continue;
            }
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

        // Folderless notes and tasks (except open tasks with a due day) go into one "Imported"
        // collection, nested under a heading per month they were written in, newest month
        // first — dated logs scattered them over hundreds of days. Headings are made up front,
        // in order, for the months that new items need.
        let folder_of =
            |folder: &Option<String>| folder.as_ref().and_then(|f| folder_map.get(f)).cloned();
        let mut months: BTreeSet<String> = BTreeSet::new();
        for n in &export.notes {
            if wanted(n.archived)
                && !known.contains(&format!("kaori-app:note:{}", n.id))
                && folder_of(&n.folder).is_none()
                && !outline(&n.text).is_empty()
                && let Some(m) = month_key(&n.created_at, tz)
            {
                months.insert(m);
            }
        }
        for t in &export.tasks {
            if wanted(t.archived)
                && !known.contains(&format!("kaori-app:task:{}", t.id))
                && folder_of(&t.folder).is_none()
                && due_day(t, tz).is_none()
                && let Some(m) = month_key(&t.created_at, tz)
            {
                months.insert(m);
            }
        }
        let mut headings: HashMap<String, String> = HashMap::new();
        let mut imported: Option<String> = None;
        if !months.is_empty() {
            let id = match collection_by_source(&tx, IMPORTED_SOURCE)? {
                Some(id) => id,
                None => {
                    report.collections += 1;
                    insert_collection(&tx, "Imported", "list", IMPORTED_SOURCE)?
                }
            };
            for m in months.iter().rev() {
                headings.insert(m.clone(), month_heading(&tx, &id, m)?);
            }
            imported = Some(id);
        }
        // Where a folderless item goes: its month's heading in "Imported".
        let in_imported = |created_at: &str| -> Option<(Place, String)> {
            let m = month_key(created_at, tz)?;
            Some((
                Place::collection(imported.as_ref()?),
                headings.get(&m)?.clone(),
            ))
        };
        let mut touched: HashSet<String> = HashSet::new();

        // Notes → outlined bullets.
        for n in &export.notes {
            if !wanted(n.archived) {
                report.archived_skipped += 1;
                continue;
            }
            let source = format!("kaori-app:note:{}", n.id);
            if known.contains(&source) {
                report.skipped += 1;
                continue;
            }
            let nodes = outline_note(&n.text);
            if nodes.is_empty() {
                continue;
            }
            let (place, heading) = match folder_of(&n.folder) {
                Some(c) => (Place::collection(c), None),
                None => {
                    let (place, heading) = in_imported(&n.created_at).ok_or_else(|| {
                        Error::Invalid(format!("note {} has a bad createdAt", n.id))
                    })?;
                    (place, Some(heading))
                }
            };
            let stamp = Stamp {
                source: &source,
                created_at: &n.created_at,
                links: &n.links,
            };
            let ids = insert_outline(&tx, &place, heading.as_deref(), &nodes, &stamp)?;
            touched.extend(heading);
            if n.pinned
                && let Some(first) = ids.first()
            {
                tx.execute(
                    "UPDATE entries SET priority = 1 WHERE id = ?1",
                    params![first],
                )?;
            }
            report.bullets += ids.len();
            report.notes += 1;
        }

        // Tasks → a task bullet; the other lines of a multi-line title outlined under it. A
        // task in a folder goes onto that folder's collection; an open task with a due date
        // goes on its due day (that's when it is to be done); anything else into "Imported".
        for t in &export.tasks {
            if !wanted(t.archived) {
                report.archived_skipped += 1;
                continue;
            }
            let source = format!("kaori-app:task:{}", t.id);
            if known.contains(&source) {
                report.skipped += 1;
                continue;
            }
            let (place, heading) = match (folder_of(&t.folder), due_day(t, tz)) {
                (Some(collection), _) => (Place::collection(collection), None),
                (None, Some(due)) => (Place::day(due), None),
                (None, None) => {
                    let (place, heading) = in_imported(&t.created_at).ok_or_else(|| {
                        Error::Invalid(format!("task {} has a bad createdAt", t.id))
                    })?;
                    (place, Some(heading))
                }
            };
            let (first, rest) = t.title.split_once('\n').unwrap_or((&t.title, ""));
            // The first line may carry its own checkbox (`[x] call the dentist`): drop it,
            // the task's own done flag decides.
            let title = classify(first).map_or_else(String::new, |l| l.text);
            let new = NewEntry {
                place: place.clone(),
                kind: Kind::Task,
                text: if title.is_empty() {
                    "untitled task".into()
                } else {
                    title
                },
                priority: t.pinned,
                inspiration: false,
                parent_id: heading.clone(),
            };
            touched.extend(heading);
            let state = if t.done { State::Done } else { State::Open };
            let id = insert_entry(&tx, &new, state, None)?;
            let remind_at = t
                .reminder_at
                .as_deref()
                .filter(|_| !t.done)
                .and_then(|r| local_datetime(r, tz))
                .map(|r| r.format("%Y-%m-%dT%H:%M:%S").to_string());
            let stamp = Stamp {
                source: &source,
                created_at: &t.created_at,
                links: &t.links,
            };
            stamp.apply(&tx, &id, &new.text)?;
            tx.execute(
                "UPDATE entries SET remind_at = ?2 WHERE id = ?1",
                params![id, remind_at],
            )?;
            let children = insert_outline(&tx, &place, Some(&id), &outline(rest), &stamp)?;
            report.bullets += children.len();
            report.tasks += 1;
        }

        // Within a month, notes and tasks were inserted in the export's order (all notes,
        // then all tasks): order each heading's bullets by when they were written instead.
        for heading in &touched {
            order_by_written(&tx, heading)?;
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
            if has_name.is_none_or(|v| v == "\"\"") {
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

/// What every bullet from one old item carries over: where it came from, when it was written,
/// and the link titles that apply to its text.
struct Stamp<'a> {
    source: &'a str,
    created_at: &'a str,
    links: &'a Links,
}

impl Stamp<'_> {
    fn apply(&self, tx: &Transaction, id: &str, text: &str) -> Result<()> {
        let links: Links = self
            .links
            .iter()
            .filter(|(url, _)| text.contains(url.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        tx.execute(
            "UPDATE entries SET source = ?2, created_at = ?3, links = ?4 WHERE id = ?1",
            params![
                id,
                self.source,
                self.created_at,
                serde_json::Value::Object(links).to_string()
            ],
        )?;
        Ok(())
    }
}

/// Insert outlined nodes into `place`, top-level ones under `parent` (or at the top), each
/// stamped. Returns the new ids in order.
fn insert_outline(
    tx: &Transaction,
    place: &Place,
    parent: Option<&str>,
    nodes: &[Node],
    stamp: &Stamp,
) -> Result<Vec<String>> {
    // stack[d] = the last bullet inserted at depth d.
    let mut stack: Vec<String> = Vec::new();
    let mut ids = Vec::new();
    for node in nodes {
        let depth = node.depth as usize;
        stack.truncate(depth.min(stack.len()));
        let parent_id = stack.last().cloned().or_else(|| parent.map(str::to_string));
        let new = NewEntry {
            place: place.clone(),
            kind: node.kind,
            text: node.text.clone(),
            priority: false,
            inspiration: false,
            parent_id,
        };
        let id = insert_entry(tx, &new, node.state, None)?;
        stamp.apply(tx, &id, &node.text)?;
        stack.push(id.clone());
        ids.push(id);
    }
    Ok(ids)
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

/// The day an old task belongs on, if it is open and has a due date.
fn due_day<Tz: TimeZone>(t: &OldTask, tz: &Tz) -> Option<NaiveDate> {
    t.due_date
        .as_deref()
        .filter(|_| !t.done)
        .and_then(|d| local_date(d, tz))
}

/// 'YYYY-MM' of an instant in the user's time zone.
fn month_key<Tz: TimeZone>(iso: &str, tz: &Tz) -> Option<String> {
    local_date(iso, tz).map(|d| d.format("%Y-%m").to_string())
}

/// The "Imported" collection's heading note for month `key` ('YYYY-MM'): the existing one,
/// or a new one added at the end of the collection.
fn month_heading(tx: &Transaction, collection: &str, key: &str) -> Result<String> {
    let source = format!("{IMPORTED_SOURCE}-month:{key}");
    if let Some(id) = tx
        .query_row(
            "SELECT id FROM entries WHERE source = ?1 AND collection_id = ?2
             AND deleted_at IS NULL",
            params![source, collection],
            |r| r.get(0),
        )
        .optional()?
    {
        return Ok(id);
    }
    let first: NaiveDate = format!("{key}-01")
        .parse()
        .map_err(|_| Error::Invalid(format!("bad month {key}")))?;
    let new = NewEntry {
        place: Place::collection(collection),
        kind: Kind::Note,
        text: first.format("%B %Y").to_string(),
        priority: false,
        inspiration: false,
        parent_id: None,
    };
    let id = insert_entry(tx, &new, State::Open, None)?;
    tx.execute(
        "UPDATE entries SET source = ?2 WHERE id = ?1",
        params![id, source],
    )?;
    Ok(id)
}

/// Renumber a bullet's children by when they were written.
fn order_by_written(tx: &Transaction, parent: &str) -> Result<()> {
    let ids: Vec<String> = tx
        .prepare(
            "SELECT id FROM entries WHERE parent_id = ?1 AND deleted_at IS NULL
             ORDER BY created_at, position",
        )?
        .query_map(params![parent], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    let ts = now();
    for (position, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE entries SET position = ?2, updated_at = ?3 WHERE id = ?1 AND position != ?2",
            params![id, position as i64, ts],
        )?;
    }
    Ok(())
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
    use crate::model::{CollectionKind, Kind, Place, Scope, State};

    /// Invented data in the old export's shape (`kaori-app/app/profile.tsx` handleExport).
    const EXPORT: &str = r##"{
      "exportedAt": "2026-12-09T10:00:00.000Z",
      "folders": [
        { "id": "f2", "name": "home", "color": "#aaa", "note": "", "createdAt": "2026-01-01T00:00:00.000Z", "pinned": false, "order": 1 },
        { "id": "f1", "name": "work", "color": "#bbb", "note": "", "createdAt": "2026-01-01T00:00:00.000Z", "pinned": true, "order": 0 },
        { "id": "f3", "name": "old project", "createdAt": "2026-01-01T00:00:00.000Z", "archived": true, "order": 2 }
      ],
      "notes": [
        { "id": "n1", "folder": "f2", "text": "Garden ideas:\n- tomatoes\n- ~~roses~~\n\n[ ] buy soil", "createdAt": "2026-03-01T09:00:00.000Z", "tags": [], "pinned": true, "links": {} },
        { "id": "n2", "text": "a thought at night\nthat runs on\n\nsee https://example.org", "createdAt": "2026-03-01T22:30:00.000Z", "pinned": false, "links": { "https://example.org": "Example Org" } },
        { "id": "n3", "folder": "f3", "text": "archived note", "createdAt": "2026-02-01T09:00:00.000Z", "pinned": false, "links": {}, "archived": true }
      ],
      "tasks": [
        { "id": "t1", "folder": null, "title": "late night task", "dueDate": null, "reminderAt": null, "done": false, "createdAt": "2026-03-01T22:30:00.000Z", "pinned": true, "links": {} },
        { "id": "t2", "folder": "f1", "title": "send report", "dueDate": null, "done": true, "createdAt": "2026-03-02T09:00:00.000Z", "pinned": false, "links": {} },
        { "id": "t3", "folder": null, "title": "dentist call", "dueDate": "2026-12-20T09:00:00.000Z", "reminderAt": "2026-12-20T06:30:00.000Z", "done": false, "createdAt": "2026-12-01T09:00:00.000Z", "pinned": false, "links": { "https://example.com": "Example" } },
        { "id": "t4", "folder": null, "title": "Homework:\nPage 93:\n[x] Nr. 1\n[ ] Nr. 2", "done": false, "createdAt": "2026-04-01T09:00:00.000Z", "pinned": false, "links": {} },
        { "id": "t5", "folder": null, "title": "[x] already ticked inline", "done": true, "createdAt": "2026-04-02T09:00:00.000Z", "pinned": false, "links": {}, "archived": true }
      ],
      "routines": [
        { "id": "r1", "title": "stretch", "daysOfWeek": [1, 3], "reminderTime": "08:00", "active": true, "createdAt": "2026-02-01T08:00:00.000Z", "pinned": false, "completions": { "2026-12-01": true, "2026-12-02": false, "2026-12-03": true }, "links": {} }
      ],
      "profile": { "name": "Sam", "initial": "s" }
    }"##;

    fn istanbul() -> FixedOffset {
        FixedOffset::east_opt(3 * 3600).unwrap()
    }

    /// The "Imported" collection's bullets.
    fn imported(j: &crate::db::Journal) -> Vec<crate::model::Entry> {
        let c = j
            .collections()
            .unwrap()
            .into_iter()
            .find(|c| c.collection.name == "Imported")
            .expect("an Imported collection");
        j.place(&Place::collection(&c.collection.id)).unwrap()
    }

    #[test]
    fn dry_run_reports_without_writing() {
        let mut j = journal();
        let r = j.import_old_app(EXPORT, true, false, &istanbul()).unwrap();
        assert_eq!(
            (r.collections, r.notes, r.tasks, r.habits, r.habit_ticks),
            (4, 2, 4, 1, 2)
        );
        // n1: heading + 2 items + task; n2: 2 paragraphs; t4: 3 lines under the task.
        assert_eq!(r.bullets, 4 + 2 + 3);
        // Folder f3, note n3, task t5.
        assert_eq!(r.archived_skipped, 3);
        assert!(j.collections().unwrap().is_empty(), "rolled back");
        assert_eq!(j.settings().unwrap().name, "");
    }

    #[test]
    fn notes_become_outlined_bullets() {
        let mut j = journal();
        j.import_old_app(EXPORT, false, false, &istanbul()).unwrap();
        let index = j.collections().unwrap();
        let home = &index[1].collection;
        assert_eq!(home.name, "home");

        let garden = j.place(&Place::collection(&home.id)).unwrap();
        assert_eq!(
            texts(&garden),
            vec![
                (0, "Garden ideas:"),
                (1, "tomatoes"),
                (1, "roses"),
                (1, "buy soil")
            ]
        );
        assert!(
            garden[0].priority,
            "pinned note → priority on its first bullet"
        );
        assert_eq!(garden[2].state, State::Irrelevant);
        assert_eq!((garden[3].kind, garden[3].state), (Kind::Task, State::Open));
        assert_eq!(garden[0].source.as_deref(), Some("kaori-app:note:n1"));
        assert_eq!(garden[0].created_at, "2026-03-01T09:00:00.000Z");

        // A note without a folder goes under its month in "Imported".
        let imported = imported(&j);
        let notes: Vec<_> = imported
            .iter()
            .filter(|e| e.source.as_deref() == Some("kaori-app:note:n2"))
            .collect();
        assert_eq!(notes[0].text, "a thought at night\nthat runs on");
        assert_eq!(notes[1].text, "see https://example.org");
        assert!(notes[0].links.is_empty());
        assert_eq!(
            notes[1]
                .links
                .get("https://example.org")
                .and_then(|v| v.as_str()),
            Some("Example Org")
        );
    }

    #[test]
    fn tasks_with_list_titles_and_placement() {
        let mut j = journal();
        let report = j.import_old_app(EXPORT, false, false, &istanbul()).unwrap();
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
                ("Imported", CollectionKind::List),
                ("routines", CollectionKind::Habits)
            ],
            "the archived, unused folder is skipped"
        );

        let task = imported(&j)
            .into_iter()
            .find(|e| e.text == "late night task")
            .unwrap();
        assert_eq!(
            (task.text.as_str(), task.priority),
            ("late night task", true)
        );

        let work = j
            .place(&Place::collection(&index[0].collection.id))
            .unwrap();
        assert_eq!(
            (work[0].text.as_str(), work[0].state),
            ("send report", State::Done)
        );
        assert_eq!(work[0].scope, Scope::Collection);

        // An open task with a due date stays on its due day.
        let due = j.day(d("2026-12-20")).unwrap();
        assert_eq!(due[0].text, "dentist call");
        assert_eq!(due[0].remind_at.as_deref(), Some("2026-12-20T09:30:00"));

        // Folderless items: one "Imported" collection, a heading per month, newest first.
        let imported = imported(&j);
        assert_eq!(
            texts(&imported),
            vec![
                (0, "April 2026"),
                (1, "Homework:"),
                (2, "Page 93:"),
                (3, "Nr. 1"),
                (3, "Nr. 2"),
                (0, "March 2026"),
                (
                    1,
                    "a thought at night
that runs on"
                ),
                (2, "see https://example.org"),
                (1, "late night task"),
            ]
        );
        assert_eq!(imported[1].kind, Kind::Task);
        assert_eq!(imported[3].state, State::Done);
        assert_eq!(imported[0].kind, Kind::Note);

        let tracker = &index[3].collection.id;
        let marks = j
            .habit_marks(tracker, d("2026-12-01"), d("2026-12-31"))
            .unwrap();
        assert_eq!(marks.len(), 2);
    }

    #[test]
    fn archived_items_come_in_later_without_duplicates() {
        let mut j = journal();
        j.import_old_app(EXPORT, false, false, &istanbul()).unwrap();
        let again = j.import_old_app(EXPORT, false, true, &istanbul()).unwrap();
        assert_eq!(
            (again.collections, again.notes, again.tasks, again.habits),
            (1, 1, 1, 0),
            "only the archived folder, note and task are new"
        );
        assert_eq!(again.archived_skipped, 0);
        // The archived task joins its month's heading, after the earlier one.
        let rows = imported(&j);
        let april: Vec<_> = rows.iter().filter(|e| e.depth == 1).take(2).collect();
        assert_eq!(april[0].text, "Homework:");
        assert_eq!(
            (april[1].text.as_str(), april[1].state),
            ("already ticked inline", State::Done),
            "a checkbox on the title's first line is dropped"
        );
        assert_eq!(j.collections().unwrap().len(), 5);
        let third = j.import_old_app(EXPORT, false, true, &istanbul()).unwrap();
        assert_eq!(third.notes + third.tasks + third.collections, 0);
        let headings: Vec<_> = imported(&j)
            .into_iter()
            .filter(|e| e.depth == 0)
            .map(|e| e.text)
            .collect();
        assert_eq!(
            headings,
            vec!["April 2026", "March 2026"],
            "no duplicate headings"
        );
    }

    #[test]
    fn imported_months_keep_notes_and_tasks_in_written_order() {
        let mut j = journal();
        let export = r#"{
          "notes": [
            { "id": "a", "text": "note on the 10th", "createdAt": "2026-05-10T09:00:00.000Z" },
            { "id": "b", "text": "note on the 20th", "createdAt": "2026-05-20T09:00:00.000Z" },
            { "id": "c", "text": "june note", "createdAt": "2026-06-01T09:00:00.000Z" }
          ],
          "tasks": [
            { "id": "x", "title": "task on the 5th", "done": true, "createdAt": "2026-05-05T09:00:00.000Z" },
            { "id": "y", "title": "task on the 15th", "createdAt": "2026-05-15T09:00:00.000Z" }
          ]
        }"#;
        j.import_old_app(export, false, false, &istanbul()).unwrap();
        assert_eq!(
            texts(&imported(&j)),
            vec![
                (0, "June 2026"),
                (1, "june note"),
                (0, "May 2026"),
                (1, "task on the 5th"),
                (1, "note on the 10th"),
                (1, "task on the 15th"),
                (1, "note on the 20th"),
            ]
        );
    }

    #[test]
    fn no_imported_collection_when_everything_has_a_place() {
        let mut j = journal();
        let export = r#"{
          "folders": [{ "id": "f", "name": "work" }],
          "notes": [{ "id": "a", "folder": "f", "text": "filed", "createdAt": "2026-05-10T09:00:00.000Z" }],
          "tasks": [{ "id": "t", "title": "due soon", "dueDate": "2026-05-12T09:00:00.000Z", "createdAt": "2026-05-01T09:00:00.000Z" }]
        }"#;
        let r = j.import_old_app(export, false, false, &istanbul()).unwrap();
        assert_eq!(r.collections, 1);
        let names: Vec<_> = j
            .collections()
            .unwrap()
            .into_iter()
            .map(|c| c.collection.name)
            .collect();
        assert_eq!(names, vec!["work"]);
        assert_eq!(
            texts(&j.day(d("2026-05-12")).unwrap()),
            vec![(0, "due soon")]
        );
    }

    #[test]
    fn garbage_is_rejected_cleanly() {
        let mut j = journal();
        assert!(
            j.import_old_app("not json", true, false, &istanbul())
                .is_err()
        );
        assert!(
            j.import_old_app(r#"{"tasks": [{"id": 1}]}"#, true, false, &istanbul())
                .is_err()
        );
    }
}
