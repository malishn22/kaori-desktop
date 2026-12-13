//! The journal's storage (SQLite) and every operation on bullets.
//!
//! Every bullet lives in a [`Place`]: a day (the daily log), a month (the monthly task list
//! and the future log), or a collection. Within a place bullets form a tree: top-level
//! bullets have no parent, nested ones point at their parent, and `position` orders
//! siblings. Nothing is hard-deleted — `deleted_at` tombstones keep the history a future sync
//! needs, and every row carries `updated_at` for the same reason.

use std::collections::{HashMap, HashSet};
use std::path::Path;

use chrono::{Months, NaiveDate, SecondsFormat, Utc};
use rusqlite::{Connection, OptionalExtension, Row, Transaction, named_params, params};

use crate::error::{Error, Result};
use crate::model::{
    CollectionKind, Entry, Kind, NewEntry, Place, Scope, Signifier, State, month_start,
};
use crate::parse::parse_line;

/// Schema migrations, applied in order. `PRAGMA user_version` records how many have run.
/// Append only: an installed database has already applied every earlier step. They run with
/// foreign keys off (SQLite's required procedure for rebuilding a table) and are checked
/// before committing.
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
    // 3 — collections become pages: bullets can live on one (scope 'collection'), a collection
    // can be a habit tracker, and habits get their daily ticks. SQLite can't widen a CHECK in
    // place, so `entries` is rebuilt.
    "
    CREATE TABLE entries_v3 (
        id            TEXT PRIMARY KEY,
        kind          TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note')),
        text          TEXT NOT NULL,
        state         TEXT NOT NULL
                      CHECK (state IN ('open', 'done', 'migrated', 'scheduled', 'irrelevant')),
        priority      INTEGER NOT NULL DEFAULT 0,
        inspiration   INTEGER NOT NULL DEFAULT 0,
        scope         TEXT NOT NULL DEFAULT 'day'
                      CHECK (scope IN ('day', 'month', 'collection')),
        log_date      TEXT NOT NULL,
        parent_id     TEXT REFERENCES entries (id),
        position      INTEGER NOT NULL,
        links         TEXT NOT NULL DEFAULT '{}',
        collection_id TEXT REFERENCES collections (id),
        origin_id     TEXT REFERENCES entries (id),
        source        TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        deleted_at    TEXT,
        CHECK (scope <> 'collection' OR collection_id IS NOT NULL)
    );
    INSERT INTO entries_v3 (id, kind, text, state, priority, inspiration, scope, log_date,
                            parent_id, position, links, collection_id, origin_id, source,
                            created_at, updated_at, deleted_at)
        SELECT id, kind, text, state, priority, inspiration, scope, log_date,
               parent_id, position, links, collection_id, origin_id, source,
               created_at, updated_at, deleted_at
        FROM entries;
    DROP TABLE entries;
    ALTER TABLE entries_v3 RENAME TO entries;
    CREATE INDEX entries_by_place ON entries (scope, log_date, parent_id, position);
    CREATE INDEX entries_by_collection ON entries (collection_id, parent_id, position);
    CREATE INDEX entries_by_state ON entries (kind, state, log_date);

    ALTER TABLE collections ADD COLUMN kind TEXT NOT NULL DEFAULT 'list'
        CHECK (kind IN ('list', 'habits'));

    CREATE TABLE habit_marks (
        entry_id    TEXT NOT NULL REFERENCES entries (id),
        date        TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        deleted_at  TEXT,
        PRIMARY KEY (entry_id, date)
    );
    ",
    // 4 — app settings, and reminders on bullets. remind_at is the user's local wall-clock
    // time ('YYYY-MM-DDTHH:MM:SS'); reminded_at records that a reminder has fired.
    "
    CREATE TABLE settings (
        key         TEXT PRIMARY KEY,
        value       TEXT NOT NULL,
        updated_at  TEXT NOT NULL
    );
    ALTER TABLE entries ADD COLUMN remind_at TEXT;
    ALTER TABLE entries ADD COLUMN reminded_at TEXT;
    CREATE INDEX entries_by_reminder ON entries (remind_at) WHERE remind_at IS NOT NULL;
    ",
    // 5 — the fourth core bullet, mood (`=`). The kind CHECK can't be widened in place, so
    // `entries` is rebuilt; every column and row is carried over as is.
    "
    CREATE TABLE entries_v5 (
        id            TEXT PRIMARY KEY,
        kind          TEXT NOT NULL CHECK (kind IN ('task', 'event', 'note', 'mood')),
        text          TEXT NOT NULL,
        state         TEXT NOT NULL
                      CHECK (state IN ('open', 'done', 'migrated', 'scheduled', 'irrelevant')),
        priority      INTEGER NOT NULL DEFAULT 0,
        inspiration   INTEGER NOT NULL DEFAULT 0,
        scope         TEXT NOT NULL DEFAULT 'day'
                      CHECK (scope IN ('day', 'month', 'collection')),
        log_date      TEXT NOT NULL,
        parent_id     TEXT REFERENCES entries (id),
        position      INTEGER NOT NULL,
        links         TEXT NOT NULL DEFAULT '{}',
        collection_id TEXT REFERENCES collections (id),
        origin_id     TEXT REFERENCES entries (id),
        source        TEXT,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        deleted_at    TEXT,
        remind_at     TEXT,
        reminded_at   TEXT,
        CHECK (scope <> 'collection' OR collection_id IS NOT NULL)
    );
    INSERT INTO entries_v5 (id, kind, text, state, priority, inspiration, scope, log_date,
                            parent_id, position, links, collection_id, origin_id, source,
                            created_at, updated_at, deleted_at, remind_at, reminded_at)
        SELECT id, kind, text, state, priority, inspiration, scope, log_date,
               parent_id, position, links, collection_id, origin_id, source,
               created_at, updated_at, deleted_at, remind_at, reminded_at
        FROM entries;
    DROP TABLE entries;
    ALTER TABLE entries_v5 RENAME TO entries;
    CREATE INDEX entries_by_place ON entries (scope, log_date, parent_id, position);
    CREATE INDEX entries_by_collection ON entries (collection_id, parent_id, position);
    CREATE INDEX entries_by_state ON entries (kind, state, log_date);
    CREATE INDEX entries_by_reminder ON entries (remind_at) WHERE remind_at IS NOT NULL;
    ",
    // 6 — signifiers: the method's Explore (`?`, things to look into) beside priority and
    // inspiration, and the user's own key (symbol + meaning). A bullet lists the ids of the
    // custom signifiers it carries, as JSON.
    "
    ALTER TABLE entries ADD COLUMN explore INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE entries ADD COLUMN signs TEXT NOT NULL DEFAULT '[]';
    CREATE TABLE signifiers (
        id          TEXT PRIMARY KEY,
        symbol      TEXT NOT NULL,
        meaning     TEXT NOT NULL,
        position    INTEGER NOT NULL,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        deleted_at  TEXT
    );
    ",
    // 7 — threading: a bullet can point to a collection it continues or belongs with (the
    // paper method's page-number threads between scattered pages).
    "
    ALTER TABLE entries ADD COLUMN thread_id TEXT REFERENCES collections (id);
    CREATE INDEX entries_by_thread ON entries (thread_id) WHERE thread_id IS NOT NULL;
    ",
    // 8 — mood trackers: a collection kind whose days each get a mood from 1 (low) to 5
    // (high). The kind CHECK can't be widened in place, so `collections` is rebuilt.
    "
    CREATE TABLE collections_v8 (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        color       TEXT,
        position    INTEGER NOT NULL DEFAULT 0,
        source      TEXT,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL,
        deleted_at  TEXT,
        kind        TEXT NOT NULL DEFAULT 'list' CHECK (kind IN ('list', 'habits', 'mood'))
    );
    INSERT INTO collections_v8 (id, name, color, position, source, created_at, updated_at,
                                deleted_at, kind)
        SELECT id, name, color, position, source, created_at, updated_at, deleted_at, kind
        FROM collections;
    DROP TABLE collections;
    ALTER TABLE collections_v8 RENAME TO collections;

    CREATE TABLE mood_marks (
        collection_id TEXT NOT NULL REFERENCES collections (id),
        date          TEXT NOT NULL,
        level         INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
        updated_at    TEXT NOT NULL,
        deleted_at    TEXT,
        PRIMARY KEY (collection_id, date)
    );
    ",
    // 9 — the monthly calendar shows one planned thing per day: the bullet chosen for a day.
    // A day without a row falls back to its first action or experience (see `plans.rs`).
    "
    CREATE TABLE day_plans (
        date        TEXT PRIMARY KEY,
        entry_id    TEXT NOT NULL REFERENCES entries (id),
        updated_at  TEXT NOT NULL,
        deleted_at  TEXT
    );
    ",
];

pub(crate) const ENTRY_COLUMNS: &str = "id, kind, text, state, priority, inspiration, scope, \
     log_date, parent_id, position, links, collection_id, origin_id, source, created_at, \
     updated_at, remind_at, explore, signs, thread_id";

/// The most results [`Journal::search`] returns.
pub const SEARCH_LIMIT: usize = 200;

pub struct Journal {
    pub(crate) conn: Connection,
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
        conn.pragma_update(None, "journal_mode", "WAL")?;
        let mut journal = Self { conn };
        journal.apply_schema()?;
        journal.conn.pragma_update(None, "foreign_keys", true)?;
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
        if applied == MIGRATIONS.len() {
            return Ok(());
        }
        // Must be set outside a transaction to take effect.
        self.conn.pragma_update(None, "foreign_keys", false)?;
        let tx = self.conn.transaction()?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(applied) {
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", (i + 1) as i64)?;
        }
        let broken: i64 =
            tx.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |r| {
                r.get(0)
            })?;
        if broken > 0 {
            return Err(Error::Invalid(format!(
                "schema upgrade left {broken} broken references; nothing was changed"
            )));
        }
        tx.commit()?;
        Ok(())
    }

    // ── Reading ──────────────────────────────────────────────────────────────────────────

    /// The bullets in one place, in reading order (each parent followed by its children),
    /// with `depth` filled in.
    pub fn place(&self, place: &Place) -> Result<Vec<Entry>> {
        let place = place.clone().normalized();
        let (col, key) = place_key(&place);
        let rows = self.select(
            &format!("scope = ?1 AND {col} = ?2 ORDER BY position, created_at"),
            params![place.scope().as_str(), key],
        )?;
        Ok(flatten_tree(rows))
    }

    /// The daily log for `date`.
    pub fn day(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.place(&Place::day(date))
    }

    /// The monthly task list for the month containing `date`.
    pub fn month_tasks(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        self.place(&Place::month(date))
    }

    /// Everything logged on the days of the month containing `date` (every kind, nested as
    /// on each day), day by day in reading order — the monthly page's overview of its days.
    pub fn month_days(&self, date: NaiveDate) -> Result<Vec<Entry>> {
        let start = month_start(date);
        let end = start + Months::new(1);
        let rows = self.select(
            "scope = 'day' AND log_date >= ?1 AND log_date < ?2
             ORDER BY log_date, position, created_at",
            params![start.to_string(), end.to_string()],
        )?;
        Ok(flatten_tree(rows))
    }

    /// Actions still open in the daily logs and monthly lists dated `from` up to (not
    /// including) `to`, oldest first: what a monthly or yearly reflection walks through.
    pub fn open_tasks_in(&self, from: NaiveDate, to: NaiveDate) -> Result<Vec<Entry>> {
        self.select(
            "scope IN ('day', 'month') AND kind = 'task' AND state = 'open'
             AND log_date >= ?1 AND log_date < ?2
             ORDER BY log_date, scope DESC, position",
            params![from.to_string(), to.to_string()],
        )
    }

    /// Actions still open on collections, collection by collection: the yearly reflection
    /// reviews these too.
    pub fn open_collection_tasks(&self) -> Result<Vec<Entry>> {
        self.select(
            "scope = 'collection' AND kind = 'task' AND state = 'open'
             AND collection_id IN (SELECT id FROM collections WHERE deleted_at IS NULL)
             ORDER BY collection_id, position",
            params![],
        )
    }

    /// Find bullets by their words, anywhere in the journal: every word of `query` must
    /// appear in the text, ignoring case (in any script, which SQL `LIKE` can't). Newest
    /// first, at most `SEARCH_LIMIT`. The paper Index's job of "where did I write about X".
    pub fn search(&self, query: &str) -> Result<Vec<Entry>> {
        // Lowercase, and let Turkish İ/ı match a plain i (İ lowercases to "i" + a combining
        // dot, which would otherwise hide "İstanbul" from "istanbul").
        let fold = |s: &str| s.to_lowercase().replace('\u{307}', "").replace('ı', "i");
        let words: Vec<String> = query.split_whitespace().map(fold).collect();
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let all = self.select("1 = 1 ORDER BY created_at DESC, id DESC", params![])?;
        Ok(all
            .into_iter()
            .filter(|e| {
                let text = fold(&e.text);
                words.iter().all(|w| text.contains(w.as_str()))
            })
            .take(SEARCH_LIMIT)
            .collect())
    }

    /// The future log: everything placed in months from `from`'s month onwards — month-level
    /// bullets and bullets already pinned to a specific future day — grouped by month (a
    /// month's own list first, then its dated bullets by day), each group in reading order.
    pub fn future(&self, from: NaiveDate) -> Result<Vec<Entry>> {
        let rows = self.select(
            "scope IN ('day', 'month') AND log_date >= ?1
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
        let key = self.signifiers()?;
        let tx = self.conn.transaction()?;
        let created = log_lines(&tx, &key, place, text, parent_id)?;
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

    pub fn set_explore(&mut self, id: &str, on: bool) -> Result<Entry> {
        self.touch(id, "explore = ?2", params![id, on])
    }

    /// Put one of the user's signifiers on a bullet, or take it off if it's there.
    pub fn toggle_sign(&mut self, id: &str, signifier_id: &str) -> Result<Entry> {
        let entry = self.get(id)?;
        if !self.signifiers()?.iter().any(|s| s.id == signifier_id) {
            return Err(Error::NotFound(signifier_id.to_string()));
        }
        let mut signs = entry.signs;
        if let Some(i) = signs.iter().position(|s| s == signifier_id) {
            signs.remove(i);
        } else {
            signs.push(signifier_id.to_string());
        }
        self.touch(id, "signs = ?2", params![id, json_list(&signs)])
    }

    /// Nest a bullet under the sibling just above it (as that sibling's last child).
    pub fn indent(&mut self, id: &str) -> Result<Entry> {
        let entry = self.get(id)?;
        let place = entry.place();
        let (col, key) = place_key(&place);
        let tx = self.conn.transaction()?;
        let above: Option<String> = tx
            .query_row(
                &format!(
                    "SELECT id FROM entries
                     WHERE scope = :scope AND {col} = :key AND parent_id IS :parent
                       AND position < :pos AND deleted_at IS NULL
                     ORDER BY position DESC LIMIT 1"
                ),
                named_params! {
                    ":scope": place.scope().as_str(),
                    ":key": key,
                    ":parent": entry.parent_id,
                    ":pos": entry.position,
                },
                |r| r.get(0),
            )
            .optional()?;
        let Some(new_parent) = above else {
            return Err(Error::Invalid(
                "there's no bullet above to nest under".into(),
            ));
        };
        let position = next_position(&tx, &place, Some(&new_parent))?;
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
        let place = entry.place();
        let (col, key) = place_key(&place);
        let scope = place.scope().as_str();
        let tx = self.conn.transaction()?;
        // The siblings below follow it, appended after its own children.
        let base = next_position(&tx, &place, Some(id))?;
        tx.execute(
            &format!(
                "UPDATE entries
                 SET parent_id = :id, position = :base + position - :pos - 1, updated_at = :now
                 WHERE scope = :scope AND {col} = :key AND parent_id = :old_parent
                   AND position > :pos AND deleted_at IS NULL"
            ),
            named_params! {
                ":id": id, ":base": base, ":pos": entry.position, ":now": now(),
                ":scope": scope, ":key": key, ":old_parent": parent_id,
            },
        )?;
        // Make room right after the parent among its own siblings.
        tx.execute(
            &format!(
                "UPDATE entries SET position = position + 1
                 WHERE scope = :scope AND {col} = :key AND parent_id IS :grandparent
                   AND position > :ppos"
            ),
            named_params! {
                ":scope": scope, ":key": key, ":grandparent": parent.parent_id,
                ":ppos": parent.position,
            },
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
        let place = entry.place();
        let (col, key) = place_key(&place);
        let (cmp, order) = if up { ("<", "DESC") } else { (">", "ASC") };
        let tx = self.conn.transaction()?;
        let neighbour: Option<(String, i64)> = tx
            .query_row(
                &format!(
                    "SELECT id, position FROM entries
                     WHERE scope = :scope AND {col} = :key AND parent_id IS :parent
                       AND position {cmp} :pos AND deleted_at IS NULL
                     ORDER BY position {order} LIMIT 1"
                ),
                named_params! {
                    ":scope": place.scope().as_str(),
                    ":key": key,
                    ":parent": entry.parent_id,
                    ":pos": entry.position,
                },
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

    /// Carry an open task somewhere else, logging an open copy at the end of `target` and
    /// marking the original. Allowed moves:
    /// - from a day or month: to a later day, or a later month's list;
    /// - from a month's list: into a day of that month or after;
    /// - from a collection: to any day or month (it was never dated);
    /// - from anywhere: onto a list collection it isn't already on.
    ///
    /// The original becomes `<` scheduled when the target is a day or month still ahead of
    /// `today`, `>` migrated otherwise. Returns the copy.
    pub fn migrate(&mut self, id: &str, target: Place, today: NaiveDate) -> Result<Entry> {
        let tx = self.conn.transaction()?;
        let copy_id = carry(&tx, id, target, today)?;
        tx.commit()?;
        self.get(&copy_id)
    }

    /// Remove a bullet and everything nested under it (tombstoned, not erased).
    pub fn delete(&mut self, id: &str) -> Result<()> {
        self.get(id)?;
        let tx = self.conn.transaction()?;
        delete_tree(&tx, id)?;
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

pub(crate) fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// A list of ids as the JSON stored in a text column.
pub(crate) fn json_list(ids: &[String]) -> String {
    serde_json::to_string(ids).unwrap_or_else(|_| "[]".into())
}

pub(crate) fn new_id() -> String {
    uuid::Uuid::now_v7().to_string()
}

/// The body of [`Journal::log`], in the caller's transaction: parse and insert each line,
/// knowing the user's signifiers (`key`). Returns the new ids in order.
pub(crate) fn log_lines(
    tx: &Transaction,
    key: &[Signifier],
    place: Place,
    text: &str,
    parent_id: Option<&str>,
) -> Result<Vec<String>> {
    let place = place.normalized();
    let symbols: Vec<&str> = key.iter().map(|s| s.symbol.as_str()).collect();
    // stack[d] = the last bullet created at depth d, i.e. the parent for depth d + 1.
    let mut stack: Vec<String> = Vec::new();
    let mut created = Vec::new();
    for line in text.lines() {
        let Some(parsed) = parse_line(line, &symbols) else {
            continue;
        };
        let signs: Vec<String> = parsed
            .signs
            .iter()
            .filter_map(|sym| key.iter().find(|s| &s.symbol == sym).map(|s| s.id.clone()))
            .collect();
        // A line can only nest one level deeper than the line before it.
        let depth = (parsed.depth as usize).min(stack.len());
        stack.truncate(depth);
        let parent = match stack.last() {
            Some(p) => Some(p.clone()),
            None => parent_id.map(str::to_string),
        };
        let new = NewEntry {
            place: place.clone(),
            kind: parsed.kind,
            text: parsed.text,
            priority: parsed.priority,
            inspiration: parsed.inspiration,
            parent_id: parent,
        };
        let id = insert_entry(tx, &new, parsed.state, None)?;
        if parsed.explore || !signs.is_empty() {
            tx.execute(
                "UPDATE entries SET explore = ?2, signs = ?3 WHERE id = ?1",
                params![id, parsed.explore, json_list(&signs)],
            )?;
        }
        stack.push(id.clone());
        created.push(id);
    }
    Ok(created)
}

/// The body of [`Journal::migrate`], in the caller's transaction. Returns the copy's id.
pub(crate) fn carry(tx: &Transaction, id: &str, target: Place, today: NaiveDate) -> Result<String> {
    let target = target.normalized();
    let entry = get_entry(tx, id)?;
    if entry.kind != Kind::Task {
        return Err(Error::Invalid("only tasks are migrated".into()));
    }
    if entry.state != State::Open {
        return Err(Error::Invalid(
            "only open tasks can be carried forward".into(),
        ));
    }
    let allowed = match (&entry.place(), &target) {
        (_, Place::Collection { id: to }) => {
            let kind = crate::collections::collection_kind(tx, to)?;
            if kind != CollectionKind::List {
                return Err(Error::Invalid(
                    "tasks can't be moved onto a habit tracker".into(),
                ));
            }
            entry.collection_id.as_deref() != Some(to.as_str()) || entry.scope != Scope::Collection
        }
        (Place::Collection { .. }, _) => true,
        (Place::Day { date: from }, Place::Day { date: to }) => to > from,
        (Place::Day { date: from } | Place::Month { date: from }, Place::Month { date: to }) => {
            *to > month_start(*from)
        }
        (Place::Month { date: from }, Place::Day { date: to }) => to >= from,
    };
    if !allowed {
        return Err(Error::Invalid(
            "a task can only move to a later day, a later month, or another collection".into(),
        ));
    }
    let in_future = match &target {
        Place::Day { date } => *date > today,
        Place::Month { date } => *date > month_start(today),
        Place::Collection { .. } => false,
    };
    let original_state = if in_future {
        State::Scheduled
    } else {
        State::Migrated
    };

    tx.execute(
        "UPDATE entries SET state = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, original_state.as_str(), now()],
    )?;
    let copy = NewEntry {
        place: target,
        kind: entry.kind,
        text: entry.text.clone(),
        priority: entry.priority,
        inspiration: entry.inspiration,
        parent_id: None,
    };
    insert_entry(tx, &copy, State::Open, Some(&entry))
}

/// The body of [`Journal::delete`], in the caller's transaction.
pub(crate) fn delete_tree(tx: &Transaction, id: &str) -> Result<()> {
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
    Ok(())
}

/// Undo a [`carry`]: put the copy `id` back as its original, with whatever happened to it
/// since (its text, state and signs, and the bullets nested under it). Returns false, changing
/// nothing, when there is no carried original left to go back to.
pub(crate) fn carry_back(tx: &Transaction, id: &str) -> Result<bool> {
    let copy = get_entry(tx, id)?;
    let origin = match copy.origin_id.as_deref().map(|o| get_entry(tx, o)) {
        Some(Ok(o)) if matches!(o.state, State::Migrated | State::Scheduled) => o,
        None | Some(Ok(_) | Err(Error::NotFound(_))) => return Ok(false),
        Some(Err(e)) => return Err(e),
    };
    let ts = now();
    tx.execute(
        "UPDATE entries AS o
         SET kind = c.kind, text = c.text, state = c.state, priority = c.priority,
             inspiration = c.inspiration, links = c.links, explore = c.explore, signs = c.signs,
             thread_id = c.thread_id, updated_at = ?3
         FROM entries AS c WHERE o.id = ?1 AND c.id = ?2",
        params![origin.id, id, ts],
    )?;
    tx.execute(
        "WITH RECURSIVE subtree(id) AS (
             SELECT id FROM entries WHERE parent_id = ?2 AND deleted_at IS NULL
             UNION ALL
             SELECT e.id FROM entries e JOIN subtree s ON e.parent_id = s.id
             WHERE e.deleted_at IS NULL
         )
         UPDATE entries
         SET scope = o.scope, log_date = o.log_date, collection_id = o.collection_id,
             parent_id = CASE parent_id WHEN ?2 THEN ?1 ELSE parent_id END, updated_at = ?3
         FROM (SELECT scope, log_date, collection_id FROM entries WHERE id = ?1) AS o
         WHERE id IN (SELECT id FROM subtree)",
        params![origin.id, id, ts],
    )?;
    delete_tree(tx, id)?;
    Ok(true)
}

/// The column and value that identify a place among bullets of its scope.
fn place_key(place: &Place) -> (&'static str, String) {
    match place {
        Place::Day { date } | Place::Month { date } => ("log_date", date.to_string()),
        Place::Collection { id } => ("collection_id", id.clone()),
    }
}

pub(crate) fn get_entry(conn: &Connection, id: &str) -> Result<Entry> {
    conn.query_row(
        &format!("SELECT {ENTRY_COLUMNS} FROM entries WHERE id = ?1 AND deleted_at IS NULL"),
        params![id],
        row_to_entry,
    )
    .optional()?
    .ok_or_else(|| Error::NotFound(id.to_string()))
}

fn next_position(tx: &Transaction, place: &Place, parent: Option<&str>) -> Result<i64> {
    let (col, key) = place_key(place);
    Ok(tx.query_row(
        &format!(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM entries
             WHERE scope = ?1 AND {col} = ?2 AND parent_id IS ?3 AND deleted_at IS NULL"
        ),
        params![place.scope().as_str(), key, parent],
        |r| r.get(0),
    )?)
}

/// Insert a bullet at the end of its sibling list. `origin` marks a migrated copy and carries
/// its links over, and its collection label unless the copy lands on a collection itself.
pub(crate) fn insert_entry(
    tx: &Transaction,
    new: &NewEntry,
    state: State,
    origin: Option<&Entry>,
) -> Result<String> {
    let place = new.place.clone().normalized();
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
    let (log_date, collection_id) = match &place {
        Place::Day { date } | Place::Month { date } => {
            (*date, origin.and_then(|o| o.collection_id.clone()))
        }
        Place::Collection { id } => {
            crate::collections::collection_kind(tx, id)?;
            (Utc::now().date_naive(), Some(id.clone()))
        }
    };
    if let Some(parent_id) = new.parent_id.as_deref() {
        let parent = get_entry(tx, parent_id)?;
        if parent.place() != place {
            return Err(Error::Invalid(
                "a nested bullet must be in its parent's place".into(),
            ));
        }
    }

    let id = new_id();
    let ts = now();
    let position = next_position(tx, &place, new.parent_id.as_deref())?;
    let links = origin.map_or_else(
        || "{}".to_string(),
        |o| serde_json::Value::Object(o.links.clone()).to_string(),
    );
    tx.execute(
        &format!(
            "INSERT INTO entries ({ENTRY_COLUMNS})
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, NULL, ?14, ?14, NULL,
                     ?15, ?16, ?17)"
        ),
        params![
            id,
            new.kind.as_str(),
            text,
            state.as_str(),
            new.priority,
            new.inspiration,
            place.scope().as_str(),
            log_date.to_string(),
            new.parent_id,
            position,
            links,
            collection_id,
            origin.map(|o| o.id.clone()),
            ts,
            // A carried copy keeps its signifiers.
            origin.is_some_and(|o| o.explore),
            json_list(origin.map_or(&[][..], |o| &o.signs)),
            origin.and_then(|o| o.thread_id.clone()),
        ],
    )?;
    Ok(id)
}

pub(crate) fn row_to_entry(row: &Row) -> rusqlite::Result<Entry> {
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
        remind_at: row.get(16)?,
        explore: row.get(17)?,
        signs: serde_json::from_str(&row.get::<_, String>(18)?).unwrap_or_default(),
        thread_id: row.get(19)?,
    })
}

/// Order bullets for reading: each parent followed by its children (depth-first), siblings
/// in the order given. Top-level bullets keep the input order, so a query can group by place
/// first. A bullet whose parent isn't in the list is treated as top level, so a broken link
/// can never hide a bullet.
pub(crate) fn flatten_tree(rows: Vec<Entry>) -> Vec<Entry> {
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
pub(crate) mod tests {
    use super::*;

    pub(crate) fn d(s: &str) -> NaiveDate {
        s.parse().unwrap()
    }

    pub(crate) fn journal() -> Journal {
        Journal::open_in_memory().unwrap()
    }

    pub(crate) fn texts(entries: &[Entry]) -> Vec<(u32, &str)> {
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
    fn month_days_lists_everything_logged_on_the_months_days() {
        let mut j = journal();
        log_day(&mut j, "2026-11-30", "last month");
        log_day(&mut j, "2026-12-24", "o family dinner\n- bring wine");
        log_day(&mut j, "2026-12-03", "call the bank\n  - ask about fees");
        let gone = log_day(&mut j, "2026-12-03", "deleted later");
        j.delete(&gone[0].id).unwrap();
        log_month(&mut j, "2026-12-01", "a month task");
        let c = j.create_collection("ideas", CollectionKind::List).unwrap();
        j.log(Place::collection(&c.id), "in a collection", None)
            .unwrap();
        log_day(&mut j, "2027-01-01", "next month");

        let got = j.month_days(d("2026-12-15")).unwrap();
        let rows: Vec<_> = got
            .iter()
            .map(|e| (e.log_date.to_string(), e.depth, e.text.as_str()))
            .collect();
        assert_eq!(
            rows,
            vec![
                ("2026-12-03".to_string(), 0, "call the bank"),
                ("2026-12-03".to_string(), 1, "ask about fees"),
                ("2026-12-24".to_string(), 0, "family dinner"),
                ("2026-12-24".to_string(), 0, "bring wine"),
            ]
        );
    }

    #[test]
    fn search_finds_words_anywhere_ignoring_case() {
        let mut j = journal();
        log_day(
            &mut j,
            "2026-12-01",
            "Call İstanbul office about Şubat taxes",
        );
        log_month(&mut j, "2026-12-01", "taxes: gather receipts");
        let c = j.create_collection("Money", CollectionKind::List).unwrap();
        j.log(Place::collection(&c.id), "- tax advisor Ayşe", None)
            .unwrap();
        let gone = log_day(&mut j, "2026-12-02", "old taxes note");
        j.delete(&gone[0].id).unwrap();

        let texts =
            |q: &str| -> Vec<String> { j.search(q).unwrap().into_iter().map(|e| e.text).collect() };
        let tax = texts("TAX");
        assert_eq!(
            tax.len(),
            3,
            "all three places, not the deleted one: {tax:?}"
        );
        assert_eq!(tax[0], "tax advisor Ayşe", "newest first");
        assert_eq!(
            texts("şubat istanbul"),
            vec!["Call İstanbul office about Şubat taxes"],
            "İ matches a plain i"
        );
        assert_eq!(texts("ISTANBUL").len(), 1, "and so does I");
        assert_eq!(texts("ayse").len(), 0, "ş is still its own letter");
        assert_eq!(
            texts("şubat office"),
            vec!["Call İstanbul office about Şubat taxes"]
        );
        assert_eq!(texts("AYŞE"), vec!["tax advisor Ayşe"]);
        assert!(texts("   ").is_empty());
        assert!(texts("taxes %").is_empty(), "% is an ordinary character");
    }

    #[test]
    fn open_actions_for_a_reflection() {
        let mut j = journal();
        log_day(&mut j, "2026-11-30", "november leftover");
        log_day(
            &mut j,
            "2026-12-02",
            "open in december\nx done in december\n- a note",
        );
        log_month(&mut j, "2026-12-01", "december list item");
        log_day(&mut j, "2027-01-02", "january");
        let c = j.create_collection("house", CollectionKind::List).unwrap();
        j.log(Place::collection(&c.id), "fix the tap\nx paint", None)
            .unwrap();

        let dec: Vec<_> = j
            .open_tasks_in(d("2026-12-01"), d("2027-01-01"))
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(dec, vec!["december list item", "open in december"]);
        let year = j.open_tasks_in(d("2026-01-01"), d("2027-01-01")).unwrap();
        assert_eq!(year.len(), 3);
        let on_collections: Vec<_> = j
            .open_collection_tasks()
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(on_collections, vec!["fix the tap"]);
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
    fn moods_are_logged_and_only_open_or_struck() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-09", "= tired but calm");
        assert_eq!(
            (e[0].kind, e[0].text.as_str()),
            (Kind::Mood, "tired but calm")
        );
        for state in [State::Done, State::Migrated, State::Scheduled] {
            assert!(j.set_state(&e[0].id, state).is_err(), "{state:?}");
        }
        assert_eq!(
            j.set_state(&e[0].id, State::Irrelevant).unwrap().state,
            State::Irrelevant
        );
        let moved = j.migrate(&e[0].id, Place::day(d("2026-12-10")), d("2026-12-09"));
        assert!(moved.is_err(), "moods aren't carried");
    }

    #[test]
    fn an_experience_can_be_marked_as_happened() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-09", "o lunch with Sam");
        let done = j.set_state(&e[0].id, State::Done).unwrap();
        assert_eq!((done.kind, done.state), (Kind::Event, State::Done));
        assert!(j.set_state(&e[0].id, State::Migrated).is_err());
        let note = j.set_kind(&e[0].id, Kind::Note).unwrap();
        assert_eq!(note.state, State::Open, "a note can't be done");
    }

    #[test]
    fn upgrading_to_the_mood_schema_keeps_every_bullet() {
        // A database as the app left it before moods (schema v4), with a bullet in it.
        let conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..4] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 4).unwrap();
        conn.execute(
            "INSERT INTO entries (id, kind, text, state, scope, log_date, position, created_at,
                                  updated_at, remind_at)
             VALUES ('a', 'task', 'old task', 'open', 'day', '2026-12-01', 0, 't', 't',
                     '2026-12-01T09:00:00')",
            [],
        )
        .unwrap();
        let mut j = Journal::init(conn).unwrap();
        let old = j.day(d("2026-12-01")).unwrap();
        assert_eq!(old[0].text, "old task");
        assert_eq!(old[0].remind_at.as_deref(), Some("2026-12-01T09:00:00"));
        assert_eq!(
            log_day(&mut j, "2026-12-01", "= fine")[0].kind,
            Kind::Mood,
            "the new kind is accepted"
        );
    }

    #[test]
    fn nesting_across_places_is_rejected() {
        let mut j = journal();
        let e = log_day(&mut j, "2026-12-01", "old");
        for place in [Place::day(d("2026-12-09")), Place::month(d("2026-12-01"))] {
            let err = j.add(NewEntry {
                place: place.clone(),
                kind: Kind::Note,
                text: "child".into(),
                priority: false,
                inspiration: false,
                parent_id: Some(e[0].id.clone()),
            });
            assert!(matches!(err, Err(Error::Invalid(_))), "{place:?}");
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
    fn older_databases_upgrade_keeping_their_bullets() {
        for version in [1usize, 2] {
            let conn = Connection::open_in_memory().unwrap();
            for sql in &MIGRATIONS[..version] {
                conn.execute_batch(sql).unwrap();
            }
            conn.pragma_update(None, "user_version", version as i64)
                .unwrap();
            conn.execute(
                "INSERT INTO entries (id, kind, text, state, log_date, position, created_at,
                                      updated_at)
                 VALUES ('p', 'task', 'parent', 'open', '2026-12-09', 0, 'x', 'x')",
                [],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO entries (id, kind, text, state, log_date, parent_id, position,
                                      created_at, updated_at)
                 VALUES ('c', 'note', 'child', 'open', '2026-12-09', 'p', 0, 'x', 'x')",
                [],
            )
            .unwrap();
            let j = Journal::init(conn).unwrap();
            let day = j.day(d("2026-12-09")).unwrap();
            assert_eq!(
                texts(&day),
                vec![(0, "parent"), (1, "child")],
                "from v{version}"
            );
            assert_eq!(day[0].scope, Scope::Day);
            let fk: bool = j
                .conn
                .pragma_query_value(None, "foreign_keys", |r| r.get(0))
                .unwrap();
            assert!(fk, "foreign keys are back on after the upgrade");
        }
    }
}
