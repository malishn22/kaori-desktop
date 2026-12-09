//! App settings: a small key → JSON value table, read as one typed [`Settings`] with defaults
//! for anything never set.

use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::db::{Journal, now};
use crate::error::{Error, Result};

pub const TONES: &[&str] = &["warm-ink", "pure-black", "cool", "forest"];
pub const ACCENTS: &[&str] = &["amber", "cream", "coral", "sage", "mono"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// What to call the user; empty until set (or imported from the old app).
    pub name: String,
    /// Background tone, one of [`TONES`].
    pub tone: String,
    /// Accent colour, one of [`ACCENTS`].
    pub accent: String,
    /// Whether bullet reminders notify.
    pub reminders: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            name: String::new(),
            tone: "warm-ink".into(),
            accent: "amber".into(),
            reminders: true,
        }
    }
}

/// A partial update: only the fields given change.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub name: Option<String>,
    pub tone: Option<String>,
    pub accent: Option<String>,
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
        if let Some(tone) = &patch.tone
            && !TONES.contains(&tone.as_str())
        {
            return Err(Error::Invalid(format!("unknown tone {tone}")));
        }
        if let Some(accent) = &patch.accent
            && !ACCENTS.contains(&accent.as_str())
        {
            return Err(Error::Invalid(format!("unknown accent {accent}")));
        }
        let mut values: Vec<(&str, serde_json::Value)> = Vec::new();
        if let Some(v) = patch.name {
            values.push(("name", v.trim().into()));
        }
        if let Some(v) = patch.tone {
            values.push(("tone", v.into()));
        }
        if let Some(v) = patch.accent {
            values.push(("accent", v.into()));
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
                tone: Some("forest".into()),
                name: Some("  Mali ".into()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(
            (s.tone.as_str(), s.name.as_str(), s.accent.as_str()),
            ("forest", "Mali", "amber")
        );
        let s = j
            .update_settings(SettingsPatch {
                reminders: Some(false),
                ..Default::default()
            })
            .unwrap();
        assert!(!s.reminders);
        assert_eq!(s.tone, "forest", "untouched fields keep their value");
        assert!(
            j.update_settings(SettingsPatch {
                accent: Some("neon".into()),
                ..Default::default()
            })
            .is_err()
        );
    }
}
