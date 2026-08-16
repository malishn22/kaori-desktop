// Real scheduled notifications, macOS only — see the plan's Phase 4a for why this
// exists instead of @tauri-apps/plugin-notification (its `schedule` option is silently
// dropped on desktop). One generic command pair for both Task and Routine reminders:
// the OS-level primitive is the same "fire once N seconds from now" for both — the
// task-vs-routine semantics (single due date vs. per-weekday next-occurrence) live
// entirely in TS (kaori-desktop/src/native/notifications.ts), matching the existing
// convention that Rust owns SQL/native glue and kaori-core/TS owns domain logic.
//
// Non-macOS builds get an inert stub so Windows/Linux compile cleanly later without any
// frontend branching, per the project's stated cross-platform ambition.

#[cfg(target_os = "macos")]
mod imp {
    use mac_usernotifications::{Error, Notification};
    use std::time::Duration;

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
    pub async fn schedule(_id: String, _title: String, _body: String, _delay_secs: f64) -> Result<(), String> {
        Ok(())
    }
    pub async fn cancel(_id: String) -> Result<(), String> {
        Ok(())
    }
    pub async fn request_auth() -> Result<bool, String> {
        Ok(false)
    }
    pub async fn pending_ids() -> Vec<String> {
        Vec::new()
    }
}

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
