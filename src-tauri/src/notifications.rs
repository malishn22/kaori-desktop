// Scheduled reminders. One generic command set for both Task and Routine reminders: the
// primitive is the same "fire once N seconds from now", and what that means for a due date or
// a weekday lives in TS (src/native/notifications.ts).
//
// macOS hands the reminder to the system, so it fires even when Kaori is closed
// (@tauri-apps/plugin-notification can't: its `schedule` option is silently dropped on
// desktop). Windows does the same for the installed app (see `toasts`). A copy that was never
// installed, and Linux, have no such hand-off: Kaori keeps the list and watches the clock
// itself, so reminders only fire while it is open.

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
    #[cfg(windows)]
    use std::sync::atomic::{AtomicU32, Ordering};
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
        #[cfg(windows)]
        if super::toasts::start(&app.config().identifier) {
            return;
        }
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(1));
            #[cfg(windows)]
            if hand_over(&app.config().identifier) {
                return;
            }
            let now = SystemTime::now();
            let due: Vec<Pending> = pending().extract_if(|_, p| p.at <= now).map(|(_, p)| p).collect();
            for p in due {
                if let Err(e) = app.notification().builder().title(p.title).body(p.body).show() {
                    eprintln!("could not show a reminder: {e}");
                }
            }
        });
    }

    // The installer can open Kaori a few seconds before Windows lists it among the installed apps,
    // so keep looking for a while, and then move what was scheduled meanwhile over to Windows.
    #[cfg(windows)]
    fn hand_over(identifier: &str) -> bool {
        static TRIES_LEFT: AtomicU32 = AtomicU32::new(120);
        if TRIES_LEFT.load(Ordering::Relaxed) == 0 {
            return false;
        }
        TRIES_LEFT.fetch_sub(1, Ordering::Relaxed);

        // The commands wait for this lock, so none of them sees the list half moved.
        let mut list = pending();
        if !super::toasts::start(identifier) {
            return false;
        }
        let moved = super::toasts::notifier().unwrap_or(Err("not registered".into())).and_then(|toasts| {
            super::toasts::replace_all(&toasts, list.iter().map(|(id, p)| (id.as_str(), p.title.as_str(), p.body.as_str(), p.at)))
                .map_err(|e| e.to_string())
        });
        if let Err(e) = moved {
            eprintln!("could not hand the reminders to Windows: {e}");
        }
        list.clear();
        true
    }

    pub async fn schedule(id: String, title: String, body: String, delay_secs: f64) -> Result<(), String> {
        let delay = Duration::try_from_secs_f64(delay_secs).map_err(|e| e.to_string())?;
        let at = SystemTime::now().checked_add(delay).ok_or("reminder is too far ahead")?;
        let mut list = pending();
        #[cfg(windows)]
        if let Some(toasts) = super::toasts::notifier() {
            return super::toasts::schedule(&toasts?, &id, &title, &body, at).map_err(|e| e.to_string());
        }
        list.insert(id, Pending { at, title, body });
        Ok(())
    }

    pub async fn cancel(id: String) -> Result<(), String> {
        let mut list = pending();
        #[cfg(windows)]
        if let Some(toasts) = super::toasts::notifier() {
            return super::toasts::cancel(&toasts?, &id).map_err(|e| e.to_string());
        }
        list.remove(&id);
        Ok(())
    }

    pub async fn request_auth() -> Result<bool, String> {
        Ok(true) // Windows asks for nothing; its own notification settings decide
    }

    pub async fn pending_ids() -> Vec<String> {
        let list = pending();
        #[cfg(windows)]
        if let Some(toasts) = super::toasts::notifier() {
            return toasts.and_then(|t| super::toasts::ids(&t).map_err(|e| e.to_string())).unwrap_or_else(|e| {
                eprintln!("could not list the reminders: {e}");
                Vec::new()
            });
        }
        list.keys().cloned().collect()
    }
}

// Windows' own list of scheduled notifications. Windows keeps it on disk and shows each one at
// its time, whether or not Kaori is running, so it also outlives a restart of the app.
#[cfg(windows)]
mod toasts {
    use std::sync::OnceLock;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};
    use windows::core::{Result, HSTRING};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Foundation::DateTime;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{IShellItem, SHCreateItemFromParsingName};
    use windows::UI::Notifications::{
        ScheduledToastNotification, ToastNotification, ToastNotificationManager, ToastNotifier,
    };

    // WinRT counts time in 100 ns ticks since 1601, which is this long before 1970.
    const SECS_1601_TO_1970: u64 = 11_644_473_600;

    // The app's identity, set only when Windows looks after the reminders.
    static APP_ID: OnceLock<HSTRING> = OnceLock::new();

    /// Takes over the reminders if Windows can show them while Kaori is closed, and says whether it did.
    pub fn start(identifier: &str) -> bool {
        let id = HSTRING::from(identifier);
        if !is_installed(identifier) {
            return false;
        }
        if let Err(e) = register(&id) {
            eprintln!("could not register for notifications: {e}");
            return false;
        }
        APP_ID.set(id).is_ok()
    }

    // Windows only shows notifications for an app id that a Start menu shortcut carries, which the
    // installer sets up. For any other id scheduling still reports success and nothing ever
    // appears, so look for the app among the installed ones.
    fn is_installed(identifier: &str) -> bool {
        let path = HSTRING::from(format!("shell:AppsFolder\\{identifier}"));
        unsafe {
            // Already done on the main thread, where this is refused or does nothing.
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            SHCreateItemFromParsingName::<_, _, IShellItem>(&path, None).is_ok()
        }
    }

    // After a fresh install Windows doesn't know the app's notifications until it has sent one
    // itself: until then scheduled ones are silently thrown away at their time, and `Setting`
    // fails. So send one that makes no sound and no popup, and take it straight back.
    fn register(id: &HSTRING) -> Result<()> {
        let toasts = ToastNotificationManager::CreateToastNotifierWithId(id)?;
        if toasts.Setting().is_ok() {
            return Ok(());
        }
        let toast = ToastNotification::CreateToastNotification(&content("Kaori", "Reminders are on")?)?;
        toast.SetSuppressPopup(true)?;
        toasts.Show(&toast)?;
        toasts.Hide(&toast)
    }

    fn content(title: &str, body: &str) -> Result<XmlDocument> {
        let content = XmlDocument::new()?;
        content.LoadXml(&HSTRING::from(
            "<toast><visual><binding template='ToastGeneric'><text/><text/></binding></visual></toast>",
        ))?;
        let lines = content.GetElementsByTagName(&HSTRING::from("text"))?;
        lines.Item(0)?.AppendChild(&content.CreateTextNode(&HSTRING::from(title))?)?;
        lines.Item(1)?.AppendChild(&content.CreateTextNode(&HSTRING::from(body))?)?;
        Ok(content)
    }

    /// None when reminders are left to Kaori's own clock.
    pub fn notifier() -> Option<std::result::Result<ToastNotifier, String>> {
        let id = APP_ID.get()?;
        Some(ToastNotificationManager::CreateToastNotifierWithId(id).map_err(|e| e.to_string()))
    }

    // The reminder's id is kept in the tag, which holds up to 63 characters. The `Id` property is
    // no use for it: it refuses anything from 16 up.
    pub fn schedule(toasts: &ToastNotifier, id: &str, title: &str, body: &str, at: SystemTime) -> Result<()> {
        cancel(toasts, id)?;

        // A time that has passed by the time Windows looks at it is refused.
        let at = at.max(SystemTime::now() + Duration::from_secs(1));
        let since_1601 = at.duration_since(UNIX_EPOCH).unwrap_or_default() + Duration::from_secs(SECS_1601_TO_1970);
        let time = DateTime { UniversalTime: (since_1601.as_nanos() / 100) as i64 };

        let toast = ScheduledToastNotification::CreateScheduledToastNotification(&content(title, body)?, time)?;
        toast.SetTag(&HSTRING::from(id))?;
        toasts.AddToSchedule(&toast)
    }

    pub fn cancel(toasts: &ToastNotifier, id: &str) -> Result<()> {
        for toast in toasts.GetScheduledToastNotifications()? {
            if toast.Tag()? == id {
                toasts.RemoveFromSchedule(&toast)?;
            }
        }
        Ok(())
    }

    /// Makes `reminders` the whole list.
    pub fn replace_all<'a>(
        toasts: &ToastNotifier,
        reminders: impl Iterator<Item = (&'a str, &'a str, &'a str, SystemTime)>,
    ) -> Result<()> {
        for toast in toasts.GetScheduledToastNotifications()? {
            toasts.RemoveFromSchedule(&toast)?;
        }
        for (id, title, body, at) in reminders {
            schedule(toasts, id, title, body, at)?;
        }
        Ok(())
    }

    pub fn ids(toasts: &ToastNotifier) -> Result<Vec<String>> {
        toasts.GetScheduledToastNotifications()?.into_iter().map(|t| Ok(t.Tag()?.to_string())).collect()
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

#[cfg(all(test, windows))]
mod tests {
    use super::toasts;
    use std::time::{Duration, SystemTime};
    use windows::core::HSTRING;
    use windows::UI::Notifications::ToastNotificationManager;

    // Windows keeps a list for an app id it doesn't know, it just never shows anything from it.
    #[test]
    fn keeps_replaces_and_cancels_scheduled_toasts() {
        let app = HSTRING::from("com.kaori.desktop.unit-test");
        let connect = || ToastNotificationManager::CreateToastNotifierWithId(&app).unwrap();
        let tomorrow = SystemTime::now() + Duration::from_secs(24 * 60 * 60);
        toasts::replace_all(&connect(), [].into_iter()).unwrap();

        let routine = format!("routine-{}:6:3", "x".repeat(36));
        toasts::schedule(&connect(), "task-1", "Action Reminder", "<b> & \"quotes\" çığ 🎉", tomorrow).unwrap();
        toasts::schedule(&connect(), "task-1", "Action Reminder", "changed", tomorrow).unwrap();
        toasts::schedule(&connect(), &routine, "Routine Reminder", "water", tomorrow).unwrap();
        let mut ids = toasts::ids(&connect()).unwrap();
        ids.sort();
        assert_eq!(ids, [routine.as_str(), "task-1"]);

        toasts::cancel(&connect(), "task-1").unwrap();
        assert_eq!(toasts::ids(&connect()).unwrap(), [routine.as_str()]);

        toasts::replace_all(&connect(), [("task-2", "Action Reminder", "moved", tomorrow)].into_iter()).unwrap();
        assert_eq!(toasts::ids(&connect()).unwrap(), ["task-2"]);
        toasts::cancel(&connect(), "task-2").unwrap();
        assert!(toasts::ids(&connect()).unwrap().is_empty());
    }

    #[test]
    fn leaves_an_app_windows_does_not_know_to_the_clock() {
        assert!(!toasts::start("com.kaori.desktop.unit-test"));
        assert!(toasts::notifier().is_none());
    }
}
