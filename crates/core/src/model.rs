use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};

/// What a bullet records: the Bullet Journal's four core bullets. The method now calls them
/// action (`Task`), experience (`Event`), note and mood; the stored names stay `task`/`event`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// `•` something to do.
    Task,
    /// `○` something that happens or happened at a date.
    Event,
    /// `–` information worth keeping.
    Note,
    /// `=` a mood or feeling.
    Mood,
}

/// Where a bullet stands. Only actions are carried (migrated/scheduled); see [`State::allowed_for`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Open,
    /// `×` the task is finished.
    Done,
    /// `>` the task was carried forward; an open copy lives where it went.
    Migrated,
    /// `<` the task was scheduled for a future date; an open copy lives there.
    Scheduled,
    /// Struck through: no longer worth doing or keeping.
    Irrelevant,
}

impl Kind {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Kind::Task => "task",
            Kind::Event => "event",
            Kind::Note => "note",
            Kind::Mood => "mood",
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "task" => Some(Kind::Task),
            "event" => Some(Kind::Event),
            "note" => Some(Kind::Note),
            "mood" => Some(Kind::Mood),
            _ => None,
        }
    }
}

impl State {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            State::Open => "open",
            State::Done => "done",
            State::Migrated => "migrated",
            State::Scheduled => "scheduled",
            State::Irrelevant => "irrelevant",
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "open" => Some(State::Open),
            "done" => Some(State::Done),
            "migrated" => Some(State::Migrated),
            "scheduled" => Some(State::Scheduled),
            "irrelevant" => Some(State::Irrelevant),
            _ => None,
        }
    }

    /// Whether a bullet of `kind` may be in this state. Actions take every state; an
    /// experience can also be `Done` (it happened); notes and moods are open or struck.
    pub fn allowed_for(self, kind: Kind) -> bool {
        match self {
            State::Open | State::Irrelevant => true,
            State::Done => matches!(kind, Kind::Task | Kind::Event),
            State::Migrated | State::Scheduled => kind == Kind::Task,
        }
    }
}

/// Which kind of page a bullet lives on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    /// A daily log.
    Day,
    /// A month's task list (also what the future log shows for months ahead).
    Month,
    /// A collection: a named page of its own (a project, a list, a habit tracker).
    Collection,
}

impl Scope {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Scope::Day => "day",
            Scope::Month => "month",
            Scope::Collection => "collection",
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "day" => Some(Scope::Day),
            "month" => Some(Scope::Month),
            "collection" => Some(Scope::Collection),
            _ => None,
        }
    }
}

/// Where in the journal a bullet lives. On the wire: `{"scope": "day", "date": "2026-12-09"}`,
/// `{"scope": "month", "date": "2026-12-01"}`, or `{"scope": "collection", "id": "…"}`.
/// A month is always stored as its first day; [`Place::normalized`] takes care of that.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "scope", rename_all = "lowercase")]
pub enum Place {
    Day { date: NaiveDate },
    Month { date: NaiveDate },
    Collection { id: String },
}

impl Place {
    pub fn day(date: NaiveDate) -> Self {
        Place::Day { date }
    }

    pub fn month(date: NaiveDate) -> Self {
        Place::Month {
            date: month_start(date),
        }
    }

    pub fn collection(id: impl Into<String>) -> Self {
        Place::Collection { id: id.into() }
    }

    pub fn scope(&self) -> Scope {
        match self {
            Place::Day { .. } => Scope::Day,
            Place::Month { .. } => Scope::Month,
            Place::Collection { .. } => Scope::Collection,
        }
    }

    /// The same place with a month's date normalised to its first day.
    pub fn normalized(self) -> Self {
        match self {
            Place::Month { date } => Place::month(date),
            other => other,
        }
    }
}

pub fn month_start(date: NaiveDate) -> NaiveDate {
    date.with_day(1).expect("day 1 exists in every month")
}

/// One bullet in the journal.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub kind: Kind,
    pub text: String,
    pub state: State,
    /// `*` signifier.
    pub priority: bool,
    /// `!` signifier.
    pub inspiration: bool,
    pub scope: Scope,
    /// The day this bullet was logged on; a month bullet's month as its first day; for a
    /// collection bullet, the (UTC) day it was added.
    pub log_date: NaiveDate,
    pub parent_id: Option<String>,
    pub position: i64,
    /// Nesting depth within its page, computed when a page is read (0 = top level).
    pub depth: u32,
    /// URL → label, for links whose page title was resolved.
    pub links: serde_json::Map<String, serde_json::Value>,
    /// The collection the bullet is on (scope `collection`), or belongs to as a label.
    pub collection_id: Option<String>,
    /// For a migrated or scheduled copy: the entry it was carried from.
    pub origin_id: Option<String>,
    /// Import provenance (e.g. which old-app note it came from); `None` for bullets typed here.
    pub source: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// When to remind about this bullet: the user's local wall-clock time,
    /// `YYYY-MM-DDTHH:MM:SS`.
    pub remind_at: Option<String>,
    /// `?` signifier: something to explore or look into.
    pub explore: bool,
    /// The user's own signifiers on this bullet (their ids, see [`Signifier`]).
    pub signs: Vec<String>,
    /// A collection this bullet is threaded to (continues there / belongs with it).
    pub thread_id: Option<String>,
}

/// A signifier the user defined: a short symbol written in front of a bullet, and what it
/// means. The built-in ones (`*` priority, `!` inspiration, `?` explore) aren't stored.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Signifier {
    pub id: String,
    pub symbol: String,
    pub meaning: String,
}

impl Entry {
    /// The place this bullet lives in.
    pub fn place(&self) -> Place {
        match self.scope {
            Scope::Day => Place::Day {
                date: self.log_date,
            },
            Scope::Month => Place::Month {
                date: self.log_date,
            },
            Scope::Collection => Place::Collection {
                id: self.collection_id.clone().unwrap_or_default(),
            },
        }
    }
}

/// What a caller supplies to log a new bullet.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEntry {
    pub place: Place,
    pub kind: Kind,
    pub text: String,
    #[serde(default)]
    pub priority: bool,
    #[serde(default)]
    pub inspiration: bool,
    /// Nest under this bullet (it must be in the same place).
    #[serde(default)]
    pub parent_id: Option<String>,
}

/// What a collection page is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CollectionKind {
    /// A page of bullets: a project, a list, notes on a topic.
    List,
    /// A habit tracker: each bullet is a habit, ticked off per day.
    Habits,
    /// A mood tracker: each day gets a mood from 1 (low) to 5 (high).
    Mood,
}

impl CollectionKind {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            CollectionKind::List => "list",
            CollectionKind::Habits => "habits",
            CollectionKind::Mood => "mood",
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "list" => Some(CollectionKind::List),
            "habits" => Some(CollectionKind::Habits),
            "mood" => Some(CollectionKind::Mood),
            _ => None,
        }
    }
}

/// A named page of its own, listed in the index.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    pub kind: CollectionKind,
    pub position: i64,
    pub created_at: String,
    pub updated_at: String,
}

/// A collection as the index shows it, with how much is in it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionSummary {
    #[serde(flatten)]
    pub collection: Collection,
    /// Bullets on the page (for a habit tracker: habits).
    pub entries: i64,
    pub open_tasks: i64,
}

/// One tick in a habit tracker: habit `entry_id` was done on `date`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HabitMark {
    pub entry_id: String,
    pub date: NaiveDate,
}

/// A day's mood on a mood tracker: 1 (low) to 5 (high).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoodMark {
    pub date: NaiveDate,
    pub level: u8,
}
