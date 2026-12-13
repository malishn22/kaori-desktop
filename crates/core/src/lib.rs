//! Kaori's journal core.
//!
//! Everything about the journal lives here: the Bullet Journal model, how it is stored, and the
//! rules for changing it. The app shells (Tauri today) are thin layers that call into
//! [`Journal`] and render what it returns, so the same behaviour holds on every platform.

mod collections;
mod db;
mod error;
mod import;
mod model;
mod parse;
mod plans;
mod reminders;
mod settings;
mod signifiers;

pub use db::Journal;
pub use error::{Error, Result};
pub use import::ImportReport;
pub use model::{
    Collection, CollectionKind, CollectionSummary, Entry, HabitMark, Kind, MoodMark, NewEntry,
    Place, Scope, Signifier, State, month_start,
};
pub use parse::{ParsedLine, parse_line};
pub use settings::{Settings, SettingsPatch};
