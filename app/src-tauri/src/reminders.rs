//! Desktop reminders: a background loop that asks the journal for due reminders and shows them
//! as notifications. It only runs while the app is open — desktop notification plugins can't
//! schedule ahead. (Android schedules with the OS from the UI instead, so reminders arrive even
//! when the app is closed.)

#![cfg_attr(not(desktop), allow(dead_code))]

use std::time::Duration;

use chrono::Local;
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::Db;

const EVERY: Duration = Duration::from_secs(20);

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            fire_due(&app);
            std::thread::sleep(EVERY);
        }
    });
}

fn fire_due(app: &AppHandle) {
    let db = app.state::<Db>();
    let Ok(mut journal) = db.0.lock() else {
        return;
    };
    let enabled = journal.settings().map(|s| s.reminders).unwrap_or(true);
    let Ok(due) = journal.due_reminders(Local::now().naive_local()) else {
        return;
    };
    for entry in due {
        if enabled {
            let _ = app
                .notification()
                .builder()
                .title("Kaori")
                .body(&entry.text)
                .show();
        }
        // Marked even when notifications are off, so turning them back on doesn't replay a
        // backlog.
        let _ = journal.mark_reminded(&entry.id);
    }
}
