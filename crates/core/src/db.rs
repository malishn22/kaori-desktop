//! The journal's storage (SQLite) and every operation that changes it.
//!
//! Every bullet lives in a [`Place`]: a day (the daily log) or a month (the monthly task list
//! and the future log). Within a place bullets form a tree: top-level bullets have no parent,
//! nested ones point at their parent, and `position` orders siblings. Nothing is hard-deleted —
//! `deleted_at` tombstones keep the history a future sync needs, and every row carries
//! `updated_at` for the same reason.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use chrono::{Months, NaiveDate, SecondsFormat, Utc};
use rusqlite::{Connection, OptionalExtension, Row, Transaction, params};

use crate::error::{Error, Result};
use crate::model::{Entry, Kind, NewEntry, Place, Scope, State, month_start};
use crate::parse::parse_line;

/// Schema migrations, applied in order. `PRAGMA user_version` records how many have run.
/// Append only: an installed database has already applied every earlier step.
const MIGRATIONS: &[&str] = &[
    // 1 — entries, collections, and the raw record of every import.
    "
    CREATE TABLE collections (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        color       TEXT,
        position    INTEGER NOT NULL DEFAULT 0,
        source      TEXT,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        deleted_at  TEXT
    );

    CREATE TABLE entries (
        id            TEXT PRIMARY KEY,
        kind          TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note')),
        text          TEXT NOT NULL,
        state         TEXT NOT NULL
                      CHECK (state IN ('open', 'done', 'migrated', 'scheduled', 'irrelevant')),
        priority      INTEGER NOT NULL DEFAULT 0,
        inspiration   INTEGER NOT NULL DEFAULT 0,
        log_date      TEXT NOT NULL,
        parent_id     TEXT REFERENCES entries (id),
        position      INTEGER NOT NULL,
        links         TEXT NOT NULL DEFAULT '{}',
        collection_id TEXT REFERENCES collections (id),
        origin_id     TEXT REFERENCES entries (id),
        source        TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        deleted_at    TEXT
    );

    CREATE INDEX entries_by_day ON entries (log_date, parent_id, position);
    CREATE INDEX entries_by_state ON entries (kind, state, log_date);

    CREATE TABLE import_records (
        id          TEXT PRIMARY KEY,
        imported_at TEXT NOT NULL,
        raw         TEXT NOT NULL
    );
    ",
    // 2 — month-scoped bullets (monthly task list, future log). Existing rows are day bullets.
    "
    ALTER TABLE entries ADD COLUMN scope TEXT NOT NULL DEFAULT 'day'
        CHECK (scope IN ('day', 'month'));
    CREATE INDEX entries_by_place ON entries (scope, log_date, parent_id, position);
    ",
];

const ENTRY_COLUMNS: &str = "id, kind, text, state, priority, inspiration, scope, log_date, \
     parent_id, position, links, collection_id, origin_id, source, created_at, updated_at";

pub struct Journal {
    conn: Connection,
}

impl Journal {
    /// Open (creating if needed) the journal database at `path`.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    /// A throwaway journal, for tests.
    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        conn.pragma_update(None, "foreign_keys", true)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        let mut journal = Self { conn };
        journal.apply_schema()?;
        Ok(journal)
    }

    fn apply_schema(&mut self) -> Result<()> {
        let version: i64 = self
            .conn
            .pragma_query_value(None, "user_version", |r| r.get(0))?;
        let applied = usize::try_from(version).unwrap_or(usize::MAX);
        if applied > MIGRATIONS.len() {
            return Err(Error::Invalid(format!(
                "database schema v{applied} is newer than this app (v{})",
                MIGRATIONS.len()
            )));
        }
        let tx = self.conn.transaction()?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(applied) {
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        }
        tx.commit()?;
        Ok(())
    }

    // ── Reading ──────────────────────────────────────────────────────────────────────────

    /// The bullets in one place, in reading order (each parent followed by its children),
    /// with `depth` filled in.
    pub fn place(&self, place: Place) -> Result<Vec<Entry>> {
        let place = place.normalized();
        let rows = self.select(
            "scope = ?1 AND log_date = ?2 ORDER BY position, created_at",
            params![place.scope.as_str(), place.date.to_string()],
        )?;
        Ok(flatten_tree(rows))
    }

    /// The daily log for `date`.
    pub fn day(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.place(Place::day(date))
    }

    /// The monthly task list for the month containing `date`.
    pub fn month_tasks(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.place(Place::month(date))
    }

    /// The monthly calendar: every event logged on a day of the month containing `date`,
    /// in date order. Events are logged in daily logs; the calendar is a view over them.
    pub fn calendar(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        let (start, end) = month_bounds(date);
        self.select(
            "scope = 'day' AND kind = 'event' AND log_date >= ?1 AND log_date < ?2
             ORDER BY log_date, position",
            params![start.to_string(), end.to_string()],
        )
    }

    /// The future log: everything placed in months from `from`'s month onwards — month-level
    /// bullets and bullets already pinned to a specific future day — grouped by month (a
    /// month's own list first, then its dated bullets by day), each group in reading order.
    pub fn future(&self, from: NaiveDate) -> Result<Vec<Entry>> {
        let rows = self.select(
            "log_date >= ?1
             ORDER BY substr(log_date, 1, 7), scope DESC, log_date, position, created_at",
            params![month_start(from).to_string()],
        )?;
        Ok(flatten_tree(rows))
    }

    /// Open tasks in daily logs before `date` — the ones a daily log should offer to carry
    /// forward. Oldest first.
    pub fn open_tasks_before(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.select(
            "scope = 'day' AND kind = 'task' AND state = 'open' AND log_date < ?1
             ORDER BY log_date, position",
            params![date.to_string()],
        )
    }

    /// Open tasks on the task lists of months before `date`'s month — what the monthly
    /// migration reviews.
    pub fn open_month_tasks_before(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.select(
            "scope = 'month' AND kind = 'task' AND state = 'open' AND log_date < ?1
             ORDER BY log_date, position",
            params![month_start(date).to_string()],
        )
    }

    pub fn get(&self, id: &str) -> Result<Entry> {
        get_entry(&self.conn, id)
    }

    fn select(&self, filter: &str, values: &[&dyn rusqlite::ToSql]) -> Result<Vec<Entry>> {
        let mut stmt = self.conn.prepare(&format!(
            "SELECT {ENTRY_COLUMNS} FROM entries WHERE deleted_at IS NULL AND {filter}"
        ))?;
        let rows = stmt
            .query_map(values, row_to_entry)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    // ── Logging ──────────────────────────────────────────────────────────────────────────

    /// Log one bullet at the end of its place (or of its parent's children).
    pub fn add(&mut self, new: NewEntry) -> Result<Entry> {
        let tx = self.conn.transaction()?;
        let id = insert_entry(&tx, &new, State::Open, None)?;
        tx.commit()?;
        self.get(&id)
    }

    /// Rapid logging: parse `text` (one bullet per line, indentation for nesting) and append
    /// the bullets to `place`. With `parent_id`, top-level lines nest under that bullet.
    pub fn log(&mut self, place: Place, text: &str, parent_id: Option<&str>) -> Result<Vec<Entry>> {
        let place = place.normalized();
        let tx = self.conn.transaction()?;
        // stack[d] = the last bullet created at depth d, i.e. the parent for depth d + 1.
        let mut stack: Vec<String> = Vec::new();
        let mut created = Vec::new();
        for line in text.lines() {
            let Some(parsed) = parse_line(line) else {
                continue;
            };
            // A line can only nest one level deeper than the line before it.
            let depth = (parsed.depth as usize).min(stack.len());
            stack.truncate(depth);
            let parent = match stack.last() {
                Some(p) => Some(p.clone()),
                None => parent_id.map(str::to_string),
            };
            let new = NewEntry {
                scope: place.scope,
                log_date: place.date,
                kind: parsed.kind,
                text: parsed.text,
                priority: parsed.priority,
                inspiration: parsed.inspiration,
                parent_id: parent,
            };
            let id = insert_entry(&tx, &new, parsed.state, None)?;
            stack.push(id.clone());
            created.push(id);
        }
        tx.commit()?;
        created.iter().map(|id| self.get(id)).collect()
    }

    // ── Editing ──────────────────────────────────────────────────────────────────────────

    pub fn edit_text(&mut self, id: &str, text: &str) -> Result<Entry> {
        let text = text.trim();
        if text.is_empty() {
            return Err(Error::Invalid("a bullet needs some text".into()));
        }
        self.touch(id, "text = ?2", params![id, text])
    }

    /// Change a bullet's kind. A state the new kind can't have (a done task turned into a
    /// note) falls back to open; a task already carried forward keeps its kind, since its
    /// copy elsewhere is still a task.
    pub fn set_kind(&mut self, id: &str, kind: Kind) -> Result<Entry> {
        let entry = self.get(id)?;
        if matches!(entry.state, State::Migrated | State::Scheduled) {
            return Err(Error::Invalid("a carried-forward task stays a task".into()));
        }
        let state = if entry.state.allowed_for(kind) {
            entry.state
        } else {
            State::Open
        };
        self.touch(
            id,
            "kind = ?2, state = ?3",
            params![id, kind.as_str(), state.as_str()],
        )
    }

    /// Complete, strike out, or reopen a bullet. Migrating and scheduling go through
    /// [`Journal::migrate`], since they also create the copy in the new place.
    pub fn set_state(&mut self, id: &str, state: State) -> Result<Entry> {
        let entry = self.get(id)?;
        if matches!(state, State::Migrated | State::Scheduled) {
            return Err(Error::Invalid("use migrate to carry a task forward".into()));
        }
        if matches!(entry.state, State::Migrated | State::Scheduled) {
            return Err(Error::Invalid(
                "this task was carried forward; change the copy instead".into(),
            ));
        }
        if !state.allowed_for(entry.kind) {
            return Err(Error::Invalid(format!(
                "a {} can't be {}",
                entry.kind.as_str(),
                state.as_str()
            )));
        }
        self.touch(id, "state = ?2", params![id, state.as_str()])
    }

    pub fn set_priority(&mut self, id: &str, on: bool) -> Result<Entry> {
        self.touch(id, "priority = ?2", params![id, on])
    }

    pub fn set_inspiration(&mut self, id: &str, on: bool) -> Result<Entry> {
        self.touch(id, "inspiration = ?2", params![id, on])
    }

    /// Nest a bullet under the sibling just above it (as that sibling's last child).
    pub fn indent(&mut self, id: &str) -> Result<Entry> {
        let entry = self.get(id)?;
        let tx = self.conn.transaction()?;
        let above: Option<String> = tx
            .query_row(
                "SELECT id FROM entries
                 WHERE scope = ?1 AND log_date = ?2 AND parent_id IS ?3 AND position < ?4
                   AND deleted_at IS NULL
                 ORDER BY position DESC LIMIT 1",
                params![
                    entry.scope.as_str(),
                    entry.log_date.to_string(),
                    entry.parent_id,
                    entry.position
                ],
                |r| r.get(0),
            )
            .optional()?;
        let Some(new_parent) = above else {
            return Err(Error::Invalid(
                "there's no bullet above to nest under".into(),
            ));
        };
        let position = next_position(&tx, place_of(&entry), Some(&new_parent))?;
        tx.execute(
            "UPDATE entries SET parent_id = ?2, position = ?3, updated_at = ?4 WHERE id = ?1",
            params![id, new_parent, position, now()],
        )?;
        tx.commit()?;
        self.get(id)
    }

    /// Move a nested bullet out one level, to just after its current parent. Siblings below
    /// it come along as its children (as in an outliner), so the reading order is unchanged.
    pub fn outdent(&mut self, id: &str) -> Result<Entry> {
        let entry = self.get(id)?;
        let Some(parent_id) = entry.parent_id.as_deref() else {
            return Err(Error::Invalid("this bullet isn't nested".into()));
        };
        let parent = self.get(parent_id)?;
        let (scope, date) = (entry.scope.as_str(), entry.log_date.to_string());
        let tx = self.conn.transaction()?;
        // The siblings below follow it, appended after its own children.
        let base = next_position(&tx, place_of(&entry), Some(id))?;
        tx.execute(
            "UPDATE entries SET parent_id = ?1, position = ?2 + position - ?3 - 1, updated_at = ?4
             WHERE scope = ?5 AND log_date = ?6 AND parent_id = ?7 AND position > ?3
               AND deleted_at IS NULL",
            params![id, base, entry.position, now(), scope, date, parent_id],
        )?;
        // Make room right after the parent among its own siblings.
        tx.execute(
            "UPDATE entries SET position = position + 1
             WHERE scope = ?1 AND log_date = ?2 AND parent_id IS ?3 AND position > ?4",
            params![scope, date, parent.parent_id, parent.position],
        )?;
        tx.execute(
            "UPDATE entries SET parent_id = ?2, position = ?3, updated_at = ?4 WHERE id = ?1",
            params![id, parent.parent_id, parent.position + 1, now()],
        )?;
        tx.commit()?;
        self.get(id)
    }

    /// Swap a bullet with the sibling above (`up`) or below it.
    pub fn reorder(&mut self, id: &str, up: bool) -> Result<Entry> {
        let entry = self.get(id)?;
        let (cmp, order) = if up { ("<", "DESC") } else { (">", "ASC") };
        let tx = self.conn.transaction()?;
        let neighbour: Option<(String, i64)> = tx
            .query_row(
                &format!(
                    "SELECT id, position FROM entries
                     WHERE scope = ?1 AND log_date = ?2 AND parent_id IS ?3 AND position {cmp} ?4
                       AND deleted_at IS NULL
                     ORDER BY position {order} LIMIT 1"
                ),
                params![
                    entry.scope.as_str(),
                    entry.log_date.to_string(),
                    entry.parent_id,
                    entry.position
                ],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        if let Some((other, other_pos)) = neighbour {
            let ts = now();
            tx.execute(
                "UPDATE entries SET position = ?2, updated_at = ?3 WHERE id = ?1",
                params![id, other_pos, ts],
            )?;
            tx.execute(
                "UPDATE entries SET position = ?2, updated_at = ?3 WHERE id = ?1",
                params![other, entry.position, ts],
            )?;
        }
        tx.commit()?;
        self.get(id)
    }

    /// Carry an open task to a later place: a later day, a later month's task list, or — for a
    /// monthly task — a day within (or after) its month. The original is marked `<` scheduled
    /// when the target lies in the future relative to `today`, `>` migrated otherwise, and an
    /// open copy is logged at the end of the target. Returns the copy.
    pub fn migrate(&mut self, id: &str, target: Place, today: NaiveDate) -> Result<Entry> {
        let target = target.normalized();
        let entry = self.get(id)?;
        if entry.kind != Kind::Task {
            return Err(Error::Invalid("only tasks are migrated".into()));
        }
        if entry.state != State::Open {
            return Err(Error::Invalid(
                "only open tasks can be carried forward".into(),
            ));
        }
        let later = match (entry.scope, target.scope) {
            (Scope::Day, Scope::Day) => target.date > entry.log_date,
            (Scope::Day, Scope::Month) | (Scope::Month, Scope::Month) => {
                target.date > month_start(entry.log_date)
            }
            // A monthly task goes into a daily log of its own month or later.
            (Scope::Month, Scope::Day) => target.date >= entry.log_date,
        };
        if !later {
            return Err(Error::Invalid(
                "a task can only move to a later day or month".into(),
            ));
        }
        let in_future = match target.scope {
            Scope::Day => target.date > today,
            Scope::Month => target.date > month_start(today),
        };
        let original_state = if in_future {
            State::Scheduled
        } else {
            State::Migrated
        };

        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE entries SET state = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, original_state.as_str(), now()],
        )?;
        let copy = NewEntry {
            scope: target.scope,
            log_date: target.date,
            kind: entry.kind,
            text: entry.text.clone(),
            priority: entry.priority,
            inspiration: entry.inspiration,
            parent_id: None,
        };
        let copy_id = insert_entry(&tx, &copy, State::Open, Some(&entry))?;
        tx.commit()?;
        self.get(&copy_id)
    }

    /// Remove a bullet and everything nested under it (tombstoned, not erased).
    pub fn delete(&mut self, id: &str) -> Result<()> {
        self.get(id)?;
        let tx = self.conn.transaction()?;
        tx.execute(
            "WITH RECURSIVE subtree(id) AS (
                 SELECT ?1
                 UNION ALL
                 SELECT e.id FROM entries e JOIN subtree s ON e.parent_id = s.id
                 WHERE e.deleted_at IS NULL
             )
             UPDATE entries SET deleted_at = ?2, updated_at = ?2
             WHERE id IN (SELECT id FROM subtree)",
            params![id, now()],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Apply a single-row update (`set` uses ?1 = id and ?2.. = the given values), stamping
    /// `updated_at`, and return the fresh entry.
    fn touch(&mut self, id: &str, set: &str, values: &[&dyn rusqlite::ToSql]) -> Result<Entry> {
        let ts = now();
        let n = values.len() + 1;
        let sql = format!(
            "UPDATE entries SET {set}, updated_at = ?{n} WHERE id = ?1 AND deleted_at IS NULL"
        );
        let mut all: Vec<&dyn rusqlite::ToSql> = values.to_vec();
        all.push(&ts);
        if self.conn.execute(&sql, all.as_slice())? == 0 {
            return Err(Error::NotFound(id.to_string()));
        }
        self.get(id)
    }
}

// ── Helpers ──────────────────────────────────────────────────────────────────────────────

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn new_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

fn place_of(e: &Entry) -> Place {
    Place {
        scope: e.scope,
        date: e.log_date,
    }
}

/// First day of `date`'s month and first day of the next.
fn month_bounds(date: NaiveDate) -> (NaiveDate, NaiveDate) {
    let start = month_start(date);
    (start, start + Months::new(1))
}

fn get_entry(conn: &Connection, id: &str) -> Result<Entry> {
    conn.query_row(
        &format!("SELECT {ENTRY_COLUMNS} FROM entries WHERE id = ?1 AND deleted_at IS NULL"),
        params![id],
        row_to_entry,
    )
    .optional()?
    .ok_or_else(|| Error::NotFound(id.to_string()))
}

fn next_position(tx: &Transaction, place: Place, parent: Option<&str>) -> Result<i64> {
    Ok(tx.query_row(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM entries
         WHERE scope = ?1 AND log_date = ?2 AND parent_id IS ?3 AND deleted_at IS NULL",
        params![place.scope.as_str(), place.date.to_string(), parent],
        |r| r.get(0),
    )?)
}

/// Insert a bullet at the end of its sibling list. `origin` marks a migrated copy and carries
/// its links and collection over.
fn insert_entry(
    tx: &Transaction,
    new: &NewEntry,
    state: State,
    origin: Option<&Entry>,
) -> Result<String> {
    let place = Place {
        scope: new.scope,
        date: new.log_date,
    }
    .normalized();
    let text = new.text.trim();
    if text.is_empty() {
        return Err(Error::Invalid("a bullet needs some text".into()));
    }
    if !state.allowed_for(new.kind) {
        return Err(Error::Invalid(format!(
            "a {} can't be {}",
            new.kind.as_str(),
            state.as_str()
        )));
    }
    if let Some(parent_id) = new.parent_id.as_deref() {
        let parent_place: Option<(String, String)> = tx
            .query_row(
                "SELECT scope, log_date FROM entries WHERE id = ?1 AND deleted_at IS NULL",
                params![parent_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match parent_place {
            None => return Err(Error::NotFound(parent_id.to_string())),
            Some((s, d)) if s != place.scope.as_str() || d != place.date.to_string() => {
                return Err(Error::Invalid(
                    "a nested bullet must be in its parent's place".into(),
                ));
            }
            Some(_) => {}
        }
    }

    let id = new_id();
    let ts = now();
    let position = next_position(tx, place, new.parent_id.as_deref())?;
    let links = origin.map_or_else(
        || "{}".to_string(),
        |o| serde_json::Value::Object(o.links.clone()).to_string(),
    );
    tx.execute(
        &format!(
            "INSERT INTO entries ({ENTRY_COLUMNS})
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, NULL, ?14, ?14)"
        ),
        params![
            id,
            new.kind.as_str(),
            text,
            state.as_str(),
            new.priority,
            new.inspiration,
            place.scope.as_str(),
            place.date.to_string(),
            new.parent_id,
            position,
            links,
            origin.and_then(|o| o.collection_id.clone()),
            origin.map(|o| o.id.clone()),
            ts,
        ],
    )?;
    Ok(id)
}

fn row_to_entry(row: &Row) -> rusqlite::Result<Entry> {
    let bad = |i: usize, what: &str, value: String| {
        rusqlite::Error::FromSqlConversionFailure(
            i,
            rusqlite::types::Type::Text,
            format!("bad {what}: {value}").into(),
        )
    };
    let kind: String = row.get(1)?;
    let state: String = row.get(3)?;
    let scope: String = row.get(6)?;
    let log_date: String = row.get(7)?;
    let links: String = row.get(10)?;
    Ok(Entry {
        id: row.get(0)?,
        kind: Kind::parse(&kind).ok_or_else(|| bad(1, "kind", kind.clone()))?,
        text: row.get(2)?,
        state: State::parse(&state).ok_or_else(|| bad(3, "state", state.clone()))?,
        priority: row.get(4)?,
        inspiration: row.get(5)?,
        scope: Scope::parse(&scope).ok_or_else(|| bad(6, "scope", scope.clone()))?,
        log_date: log_date
            .parse()
            .map_err(|_| bad(7, "date", log_date.clone()))?,
        parent_id: row.get(8)?,
        position: row.get(9)?,
        depth: 0,
        links: serde_json::from_str(&links).unwrap_or_default(),
        collection_id: row.get(11)?,
        origin_id: row.get(12)?,
        source: row.get(13)?,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
    })
}

/// Order bullets for reading: each parent followed by its children (depth-first), siblings
/// in the order given. Top-level bullets keep the input order, so a query can group by place
/// first. A bullet whose parent isn't in the list is treated as top level, so a broken link
/// can never hide a bullet.
fn flatten_tree(rows: Vec<Entry>) -> Vec<Entry> {
    let ids: HashSet<String> = rows.iter().map(|e| e.id.clone()).collect();
    let mut children: HashMap<Option<String>, Vec<Entry>> = HashMap::new();
    for e in rows {
        let key = e.parent_id.clone().filter(|p| ids.contains(p));
        children.entry(key).or_default().push(e);
    }
    let mut out = Vec::new();
    fn walk(
        key: Option<String>,
        depth: u32,
        children: &mut HashMap<Option<String>, Vec<Entry>>,
        out: &mut Vec<Entry>,
    ) {
        let Some(list) = children.remove(&key) else {
            return;
        };
        for mut e in list {
            e.depth = depth;
            let id = e.id.clone();
            out.push(e);
            walk(Some(id), depth + 1, children, out);
        }
    }
    walk(None, 0, &mut children, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    fn journal() -> Journal {
        Journal::open_in_memory().unwrap()
    }

    fn texts(entries: &[Entry]) -> Vec<(u32, &str)> {
        entries.iter().map(|e| (e.depth, e.text.as_str())).collect()
    }

    fn log_day(j: &mut Journal, date: &str, text: &str) -> Vec<Entry> {
        j.log(Place::day(d(date)), text, None).unwrap()
    }

    fn log_month(j: &mut Journal, date: &str, text: &str) -> Vec<Entry> {
        j.log(Place::month(d(date)), text, None).unwrap()
    }

    #[test]
    fn rapid_log_builds_a_nested_day() {
        let mut j = journal();
        log_day(
            &mut j,
            "2026-12-09",
            "plan the week\n  - mon: gym\n  - tue: dentist\no lunch with Sam\n",
        );
        let entries = j.day(d("2026-12-09")).unwrap();
        assert_eq!(
            texts(&entries),
            vec![
                (0, "plan the week"),
                (1, "mon: gym"),
                (1, "tue: dentist"),
                (0, "lunch with Sam")
            ]
        );
        assert_eq!(entries[1].kind, Kind::Note);
        assert_eq!(entries[3].kind, Kind::Event);
        assert_eq!(entries[0].scope, Scope::Day);
    }

    #[test]
    fn over_indented_lines_nest_one_level_only() {
        let mut j = journal();
        log_day(&mut j, "2026-12-09", "top\n      way too deep");
        assert_eq!(
            texts(&j.day(d("2026-12-09")).unwrap()),
            vec![(0, "top"), (1, "way too deep")]
        );
    }

    #[test]
    fn days_and_months_are_separate_places() {
        let mut j = journal();
        log_day(&mut j, "2026-12-08", "yesterday");
        log_day(&mut j, "2026-12-01", "first of the month");
        log_day(&mut j, "2026-12-09", "today");
        log_month(&mut j, "2026-12-15", "this month");
        assert_eq!(texts(&j.day(d("2026-12-09")).unwrap()), vec![(0, "today")]);
        assert_eq!(
            texts(&j.day(d("2026-12-01")).unwrap()),
            vec![(0, "first of the month")]
        );
        let month = j.month_tasks(d("2026-12-31")).unwrap();
        assert_eq!(texts(&month), vec![(0, "this month")]);
        assert_eq!(month[0].log_date, d("2026-12-01"), "months store their 1st");
    }

    #[test]
    fn calendar_lists_the_months_events() {
        let mut j = journal();
        log_day(&mut j, "2026-11-30", "o last month");
        log_day(&mut j, "2026-12-03", "o dentist\nnot an event");
        log_day(&mut j, "2026-12-24", "o family dinner");
        log_day(&mut j, "2027-01-01", "o next month");
        let cal = j.calendar(d("2026-12-09")).unwrap();
        let got: Vec<_> = cal
            .iter()
            .map(|e| (e.log_date.to_string(), e.text.as_str()))
            .collect();
        assert_eq!(
            got,
            vec![
                ("2026-12-03".to_string(), "dentist"),
                ("2026-12-24".to_string(), "family dinner")
            ]
        );
    }

    #[test]
    fn future_log_groups_by_month() {
        let mut j = journal();
        log_month(&mut j, "2026-12-01", "this month, not future");
        log_day(&mut j, "2027-01-20", "o concert");
        log_month(&mut j, "2027-01-01", "book flights\n  - compare prices");
        log_month(&mut j, "2027-03-01", "renew passport");
        log_day(&mut j, "2027-01-05", "dentist checkup");
        let future = j.future(d("2027-01-01")).unwrap();
        assert_eq!(
            texts(&future),
            vec![
                (0, "book flights"),
                (1, "compare prices"),
                (0, "dentist checkup"),
                (0, "concert"),
                (0, "renew passport"),
            ]
        );
    }

    #[test]
    fn completing_and_striking() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-09", "x already done\nnot done\n- a note");
        assert_eq!(e[0].state, State::Done);
        assert_eq!(
            j.set_state(&e[1].id, State::Done).unwrap().state,
            State::Done
        );
        assert!(
            j.set_state(&e[2].id, State::Done).is_err(),
            "notes can't be done"
        );
        assert_eq!(
            j.set_state(&e[2].id, State::Irrelevant).unwrap().state,
            State::Irrelevant
        );
        assert!(j.set_state(&e[1].id, State::Migrated).is_err());
    }

    #[test]
    fn migrating_to_today_and_scheduling_ahead() {
        let mut j = journal();
        let (yesterday, today, next_week) = (d("2026-12-08"), d("2026-12-09"), d("2026-12-16"));
        let e = log_day(&mut j, "2026-12-08", "* renew passport\ncall mum");

        let copy = j.migrate(&e[0].id, Place::day(today), today).unwrap();
        assert_eq!(j.get(&e[0].id).unwrap().state, State::Migrated);
        assert_eq!(
            (copy.log_date, copy.state, copy.priority),
            (today, State::Open, true)
        );
        assert_eq!(copy.origin_id.as_deref(), Some(e[0].id.as_str()));

        j.migrate(&e[1].id, Place::day(next_week), today).unwrap();
        assert_eq!(j.get(&e[1].id).unwrap().state, State::Scheduled);
        assert_eq!(texts(&j.day(next_week).unwrap()), vec![(0, "call mum")]);

        assert!(
            j.migrate(&e[0].id, Place::day(today), today).is_err(),
            "already carried forward"
        );
        assert!(
            j.set_state(&e[0].id, State::Done).is_err(),
            "change the copy instead"
        );
        assert!(
            j.migrate(&copy.id, Place::day(yesterday), today).is_err(),
            "only later days"
        );
    }

    #[test]
    fn month_migrations() {
        let mut j = journal();
        let today = d("2026-12-09");
        let day_task = log_day(&mut j, "2026-12-09", "file taxes")[0].clone();
        let month_task = log_month(&mut j, "2026-12-01", "clean the attic")[0].clone();
        let old_month_task = log_month(&mut j, "2026-11-01", "return library books")[0].clone();

        // Day task → this month's list is not later; → next month's list is scheduled ahead.
        assert!(j.migrate(&day_task.id, Place::month(today), today).is_err());
        let next = j
            .migrate(&day_task.id, Place::month(d("2027-01-15")), today)
            .unwrap();
        assert_eq!((next.scope, next.log_date), (Scope::Month, d("2027-01-01")));
        assert_eq!(j.get(&day_task.id).unwrap().state, State::Scheduled);

        // Monthly task → into today's daily log: migrated, since it's not in the future.
        let into_today = j.migrate(&month_task.id, Place::day(today), today).unwrap();
        assert_eq!((into_today.scope, into_today.log_date), (Scope::Day, today));
        assert_eq!(j.get(&month_task.id).unwrap().state, State::Migrated);

        // Last month's open task shows up for the monthly migration, then moves to this month.
        let review = j.open_month_tasks_before(today).unwrap();
        assert_eq!(texts(&review), vec![(0, "return library books")]);
        j.migrate(&old_month_task.id, Place::month(today), today)
            .unwrap();
        assert_eq!(j.get(&old_month_task.id).unwrap().state, State::Migrated);
        assert!(j.open_month_tasks_before(today).unwrap().is_empty());
        assert!(
            j.open_tasks_before(today).unwrap().is_empty(),
            "month tasks never appear in the daily carry-over"
        );
    }

    #[test]
    fn only_open_tasks_are_carried_over() {
        let mut j = journal();
        let e = log_day(
            &mut j,
            "2026-12-07",
            "open one\nx done one\n- a note\nstruck",
        );
        j.set_state(&e[3].id, State::Irrelevant).unwrap();
        log_day(&mut j, "2026-12-09", "today's task");
        let carried = j.open_tasks_before(d("2026-12-09")).unwrap();
        assert_eq!(
            carried.iter().map(|e| e.text.as_str()).collect::<Vec<_>>(),
            vec!["open one"]
        );
    }

    #[test]
    fn indent_outdent_and_reorder() {
        let mut j = journal();
        let day = d("2026-12-09");
        let e = log_day(&mut j, "2026-12-09", "a\nb\nc");

        assert!(
            j.indent(&e[0].id).is_err(),
            "nothing above the first bullet"
        );
        j.indent(&e[1].id).unwrap();
        assert_eq!(
            texts(&j.day(day).unwrap()),
            vec![(0, "a"), (1, "b"), (0, "c")]
        );

        j.outdent(&e[1].id).unwrap();
        assert_eq!(
            texts(&j.day(day).unwrap()),
            vec![(0, "a"), (0, "b"), (0, "c")]
        );

        j.reorder(&e[2].id, true).unwrap();
        assert_eq!(
            texts(&j.day(day).unwrap()),
            vec![(0, "a"), (0, "c"), (0, "b")]
        );
        j.reorder(&e[0].id, true).unwrap(); // already first: no-op
        assert_eq!(texts(&j.day(day).unwrap())[0], (0, "a"));
    }

    #[test]
    fn day_and_month_siblings_never_mix() {
        let mut j = journal();
        // A month is stored as its 1st, so these two places share a log_date.
        let day = log_day(&mut j, "2026-12-01", "day one\nday two");
        log_month(&mut j, "2026-12-01", "month one");
        j.indent(&day[1].id).unwrap();
        j.reorder(&day[0].id, false).unwrap(); // nothing below at top level within the day
        assert_eq!(
            texts(&j.day(d("2026-12-01")).unwrap()),
            vec![(0, "day one"), (1, "day two")]
        );
        assert_eq!(
            texts(&j.month_tasks(d("2026-12-01")).unwrap()),
            vec![(0, "month one")]
        );
    }

    #[test]
    fn outdent_lands_right_after_the_parent() {
        let mut j = journal();
        let day = d("2026-12-09");
        let e = log_day(&mut j, "2026-12-09", "a\n  a1\n  a2\nb");
        j.outdent(&e[1].id).unwrap();
        assert_eq!(
            texts(&j.day(day).unwrap()),
            vec![(0, "a"), (0, "a1"), (1, "a2"), (0, "b")]
        );
    }

    #[test]
    fn delete_takes_the_subtree_and_leaves_tombstones() {
        let mut j = journal();
        let day = d("2026-12-09");
        let e = log_day(&mut j, "2026-12-09", "parent\n  child\nkeep");
        j.delete(&e[0].id).unwrap();
        assert_eq!(texts(&j.day(day).unwrap()), vec![(0, "keep")]);
        let tombstones: i64 = j
            .conn
            .query_row(
                "SELECT COUNT(*) FROM entries WHERE deleted_at IS NOT NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(tombstones, 2);
        assert!(matches!(j.get(&e[1].id), Err(Error::NotFound(_))));
    }

    #[test]
    fn set_kind_resets_states_the_kind_cannot_have() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-09", "x finished");
        let note = j.set_kind(&e[0].id, Kind::Note).unwrap();
        assert_eq!((note.kind, note.state), (Kind::Note, State::Open));
    }

    #[test]
    fn nesting_across_places_is_rejected() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-01", "old");
        for (scope, date) in [(Scope::Day, "2026-12-09"), (Scope::Month, "2026-12-01")] {
            let err = j.add(NewEntry {
                scope,
                log_date: d(date),
                kind: Kind::Note,
                text: "child".into(),
                priority: false,
                inspiration: false,
                parent_id: Some(e[0].id.clone()),
            });
            assert!(matches!(err, Err(Error::Invalid(_))), "{scope:?} {date}");
        }
    }

    #[test]
    fn reopening_a_database_keeps_data_and_schema() {
        let dir = std::env::temp_dir().join(format!("kaori-test-{}", new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("journal.db");
        {
            let mut j = Journal::open(&path).unwrap();
            log_day(&mut j, "2026-12-09", "persisted");
        }
        let j = Journal::open(&path).unwrap();
        assert_eq!(
            texts(&j.day(d("2026-12-09")).unwrap()),
            vec![(0, "persisted")]
        );
        drop(j);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_v1_database_upgrades_with_its_rows_as_day_bullets() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(MIGRATIONS[0]).unwrap();
        conn.pragma_update(None, "user_version", 1i64).unwrap();
        conn.execute(
            "INSERT INTO entries (id, kind, text, state, log_date, position, created_at, updated_at)
             VALUES ('old', 'task', 'from v1', 'open', '2026-12-09', 0, 'x', 'x')",
            [],
        )
        .unwrap();
        let j = Journal::init(conn).unwrap();
        let day = j.day(d("2026-12-09")).unwrap();
        assert_eq!(
            (day[0].text.as_str(), day[0].scope),
            ("from v1", Scope::Day)
        );
    }
}
