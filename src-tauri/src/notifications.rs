// Scheduled reminders. One generic command set for both Task and Routine reminders: the
// primitive is the same "fire once N seconds from now", and what that means for a due date or
// a weekday lives in TS (src/native/notifications.ts).
//
// macOS hands the reminder to the system, so it fires even when Kaori is closed
// (@tauri-apps/plugin-notification can't: its `schedule` option is silently dropped on
// desktop). Windows and Linux have no such hand-off here: Kaori keeps the list and watches the
// clock itself, so reminders only fire while it is open.

#[cfg(target_os = "macos")]
mod imp {
    use mac_usernotifications::{Error, Notification};
    use std::time::Duration;

    pub fn start(_app: tauri::AppHandle) {}

    pub async fn schedule(id: String, title: String, body: String, delay_secs: f64) -> Result<(), String> {
        if delay_secs <= 0.0 {
            return Ok(()); // stale/past trigger — silently skip, mirrors kaori-app's own guard
        }
        // Cancel-then-schedule: belt-and-suspenders against any ambiguity in whether
        // id-replacement covers *pending* (not just *displayed*) requests.
        cancel(id.clone()).await?;
        Notification::new()
            .title(title)
            .message(body)
            .id(&id)
            .schedule_in(Duration::from_secs_f64(delay_secs))
            .send()
            .await
            .map(|_| ())
            .map_err(|e: Error| e.to_string())
    }

    pub async fn cancel(id: String) -> Result<(), String> {
        mac_usernotifications::cancel_pending(&id).await;
        Ok(())
    }

    pub async fn request_auth() -> Result<bool, String> {
        mac_usernotifications::check_bundle().map_err(|e| e.to_string())?;
        mac_usernotifications::request_auth().await.map_err(|e| e.to_string())
    }

    pub async fn pending_ids() -> Vec<String> {
        mac_usernotifications::get_pending_notification_ids().await
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use std::collections::HashMap;
    use std::sync::{LazyLock, Mutex, MutexGuard};
    use std::time::{Duration, SystemTime};
    use tauri_plugin_notification::NotificationExt;

    struct Pending {
        at: SystemTime,
        title: String,
        body: String,
    }

    static PENDING: LazyLock<Mutex<HashMap<String, Pending>>> = LazyLock::new(Default::default);

    fn pending() -> MutexGuard<'static, HashMap<String, Pending>> {
        PENDING.lock().unwrap_or_else(|e| e.into_inner())
    }

    // Compares against the wall clock every second rather than sleeping until the reminder:
    // a long sleep stops counting while the PC is asleep and would fire late.
    pub fn start(app: tauri::AppHandle) {
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(1));
            let now = SystemTime::now();
            let due: Vec<Pending> = pending().extract_if(|_, p| p.at <= now).map(|(_, p)| p).collect();
            for p in due {
                if let Err(e) = app.notification().builder().title(p.title).body(p.body).show() {
                    eprintln!("could not show a reminder: {e}");
                }
            }
        });
    }

    pub async fn schedule(id: String, title: String, body: String, delay_secs: f64) -> Result<(), String> {
        let delay = Duration::try_from_secs_f64(delay_secs).map_err(|e| e.to_string())?;
        let at = SystemTime::now().checked_add(delay).ok_or("reminder is too far ahead")?;
        pending().insert(id, Pending { at, title, body });
        Ok(())
    }

    pub async fn cancel(id: String) -> Result<(), String> {
        pending().remove(&id);
        Ok(())
    }

    pub async fn request_auth() -> Result<bool, String> {
        Ok(true) // Windows asks for nothing; its own notification settings decide
    }

    pub async fn pending_ids() -> Vec<String> {
        pending().keys().cloned().collect()
    }
}

pub use imp::start;

#[tauri::command]
pub async fn schedule_reminder(id: String, title: String, body: String, delay_secs: f64) -> Result<(), String> {
    imp::schedule(id, title, body, delay_secs).await
}

#[tauri::command]
pub async fn cancel_reminder(id: String) -> Result<(), String> {
    imp::cancel(id).await
}

#[tauri::command]
pub async fn request_notification_auth() -> Result<bool, String> {
    imp::request_auth().await
}

#[tauri::command]
pub async fn list_pending_reminder_ids() -> Vec<String> {
    imp::pending_ids().await
}
