//! App settings: a small key → JSON value table, read as one typed [`Settings`] with defaults
//! for anything never set. Keys this version doesn't know (e.g. the theme keys of earlier
//! builds) are ignored.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::db::{Journal, now};
use crate::error::Result;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// What to call the user; empty until set (or imported from the old app).
    pub name: String,
    /// Whether bullet reminders notify.
    pub reminders: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            name: String::new(),
            reminders: true,
        }
    }
}

/// A partial update: only the fields given change.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub name: Option<String>,
    pub reminders: Option<bool>,
}

impl Journal {
    pub fn settings(&self) -> Result<Settings> {
        let mut stmt = self.conn.prepare("SELECT key, value FROM settings")?;
        let mut obj = serde_json::Map::new();
        for row in stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
            let (key, value) = row?;
            if let Ok(v) = serde_json::from_str(&value) {
                obj.insert(key, v);
            }
        }
        // Unknown or malformed keys fall back to defaults rather than failing the app.
        Ok(serde_json::from_value(serde_json::Value::Object(obj)).unwrap_or_default())
    }

    pub fn update_settings(&mut self, patch: SettingsPatch) -> Result<Settings> {
        let mut values: Vec<(&str, serde_json::Value)> = Vec::new();
        if let Some(v) = patch.name {
            values.push(("name", v.trim().into()));
        }
        if let Some(v) = patch.reminders {
            values.push(("reminders", v.into()));
        }
        let ts = now();
        let tx = self.conn.transaction()?;
        for (key, value) in values {
            tx.execute(
                "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value,
                                                 updated_at = excluded.updated_at",
                params![key, value.to_string(), ts],
            )?;
        }
        tx.commit()?;
        self.settings()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::journal;

    #[test]
    fn defaults_then_partial_updates() {
        let mut j = journal();
        assert_eq!(j.settings().unwrap(), Settings::default());
        let s = j
            .update_settings(SettingsPatch {
                name: Some("  Sam ".into()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(s.name, "Sam");
        let s = j
            .update_settings(SettingsPatch {
                reminders: Some(false),
                ..Default::default()
            })
            .unwrap();
        assert!(!s.reminders);
        assert_eq!(s.name, "Sam", "untouched fields keep their value");
    }

    #[test]
    fn keys_from_older_builds_are_ignored() {
        let j = journal();
        j.conn
            .execute(
                "INSERT INTO settings (key, value, updated_at) VALUES ('tone', '\"forest\"', 'x')",
                [],
            )
            .unwrap();
        assert_eq!(j.settings().unwrap(), Settings::default());
    }
}
