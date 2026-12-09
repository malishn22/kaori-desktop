use chrono::{Datelike, NaiveDate};
use serde::{Deserialize, Serialize};

/// What a bullet records. Bullet Journal's three core bullet types.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// `•` something to do.
    Task,
    /// `○` something that happens or happened at a date.
    Event,
    /// `–` information worth keeping.
    Note,
}

/// Where a bullet stands. Only tasks move beyond `Open`/`Irrelevant`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Open,
    /// `×` the task is finished.
    Done,
    /// `>` the task was carried forward to a later day; an open copy lives there.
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
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "task" => Some(Kind::Task),
            "event" => Some(Kind::Event),
            "note" => Some(Kind::Note),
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

    /// Whether a bullet of `kind` may be in this state.
    pub fn allowed_for(self, kind: Kind) -> bool {
        matches!(self, State::Open | State::Irrelevant) || kind == Kind::Task
    }
}

/// What a bullet's date means: logged on a specific day (daily log), or belonging to a whole
/// month (the monthly task list, and the future log for months ahead).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    #[default]
    Day,
    Month,
}

impl Scope {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Scope::Day => "day",
            Scope::Month => "month",
        }
    }

    pub(crate) fn parse(s: &str) -> Option<Self> {
        match s {
            "day" => Some(Scope::Day),
            "month" => Some(Scope::Month),
            _ => None,
        }
    }
}

/// Where in the journal a bullet lives: a day, or a month. A month is always stored as its
/// first day, so `Place::month` normalises whatever date it is given.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    pub scope: Scope,
    pub date: NaiveDate,
}

impl Place {
    pub fn day(date: NaiveDate) -> Self {
        Self {
            scope: Scope::Day,
            date,
        }
    }

    pub fn month(date: NaiveDate) -> Self {
        Self {
            scope: Scope::Month,
            date: month_start(date),
        }
    }

    /// The same place with a month's date normalised to its first day.
    pub fn normalized(self) -> Self {
        match self.scope {
            Scope::Day => self,
            Scope::Month => Self::month(self.date),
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
    /// The day this bullet was logged on; for a month-scoped bullet, the month's first day.
    pub log_date: NaiveDate,
    pub parent_id: Option<String>,
    pub position: i64,
    /// Nesting depth within its day, computed when a day is read (0 = top level).
    pub depth: u32,
    /// URL → label, for links whose page title was resolved.
    pub links: serde_json::Map<String, serde_json::Value>,
    pub collection_id: Option<String>,
    /// For a migrated or scheduled copy: the entry it was carried from.
    pub origin_id: Option<String>,
    /// Import provenance (e.g. which old-app note it came from); `None` for bullets typed here.
    pub source: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// What a caller supplies to log a new bullet.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewEntry {
    #[serde(default)]
    pub scope: Scope,
    pub log_date: NaiveDate,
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
