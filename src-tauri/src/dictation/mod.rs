// Live voice dictation, macOS only — see the plan's Phase 4b for why this exists as a
// hand-rolled Swift shim (no published Rust crate composes SFSpeechRecognizer +
// AVAudioEngine into *live* streaming recognition) instead of a crate dependency, unlike
// notifications.rs's mac-usernotifications. Same shape as notifications.rs otherwise:
// #[cfg(target_os = "macos")] mod imp { ... } / inert stub on other platforms, thin
// #[tauri::command] wrappers below.
//
// Unlike notifications (fire-and-forget), dictation needs a live session object held
// across separate start/stop command invocations — the first stateful native feature in
// this app. State lives in app.manage(DictationState) (see lib.rs), a
// Mutex<Option<imp::LiveRecognition>>.

#[cfg(target_os = "macos")]
mod ffi;

use std::sync::Mutex;
pub type DictationState = Mutex<Option<imp::LiveRecognition>>;

pub fn initial_state() -> DictationState {
    Mutex::new(None)
}

#[cfg(target_os = "macos")]
mod imp {
    use super::ffi;
    use serde::Serialize;
    use std::ffi::{c_char, c_void, CStr, CString};
    use std::sync::Arc;
    use tauri::{AppHandle, Emitter, State};

    use super::DictationState;

    #[derive(Clone, Serialize)]
    struct LiveUpdate {
        transcript: String,
        is_final: bool,
        is_error: bool,
    }

    struct CallbackContext {
        app: AppHandle,
    }

    // Called by Swift (via the trampoline below) potentially off the main thread and
    // off any Rust-managed thread — must not assume anything about the calling context
    // beyond "context is a live Arc<CallbackContext> for the duration of this call".
    extern "C" fn trampoline(context: *mut c_void, transcript: *const c_char, is_final: bool) {
        if context.is_null() {
            return;
        }
        let ctx_ptr = context as *const CallbackContext;
        // Borrow without consuming: increment_strong_count balances the Arc::from_raw
        // below, so this call leaves the original reference (owned by the
        // LiveRecognition that started the session, released via release_context when
        // the session tears down) untouched.
        unsafe { Arc::increment_strong_count(ctx_ptr) };
        let ctx = unsafe { Arc::from_raw(ctx_ptr) };

        let raw = if transcript.is_null() {
            String::new()
        } else {
            unsafe { CStr::from_ptr(transcript) }.to_string_lossy().into_owned()
        };
        // The Swift layer conflates "recognition error" and "final result" into the
        // same callback signal (is_final=true either way), tagged with a "error: "
        // prefix on the transcript string. Detect and strip it here so a raw error like
        // "error: Recognition request was canceled" never gets treated as spoken text
        // by the frontend merge logic — the policy decision of what to do about an
        // error stays in JS (see useDictation.ts), this only normalizes the signal.
        let is_error = raw.starts_with("error: ");
        let payload = LiveUpdate {
            transcript: if is_error { String::new() } else { raw },
            is_final,
            is_error,
        };
        let _ = ctx.app.emit("dictation-transcript", payload);
    }

    extern "C" fn release_context(context: *mut c_void) {
        if context.is_null() {
            return;
        }
        // The real drop: consumes the strong reference `start()` created via
        // Arc::into_raw. Called by Swift exactly once per session — either
        // synchronously (session failed to start) or later when the session tears down
        // (explicit stop or unsolicited end, e.g. a silence timeout).
        unsafe { drop(Arc::from_raw(context as *const CallbackContext)) };
    }

    pub struct LiveRecognition {
        token: *mut c_void,
    }
    // Safe: `token` is an opaque handle from Swift's Unmanaged.passRetained, never
    // dereferenced on the Rust side — only ever passed back into
    // sp_live_recognition_stop as a lookup key. Moving that value across threads (e.g.
    // in/out of the Mutex from different tauri command invocations) touches no memory.
    unsafe impl Send for LiveRecognition {}

    impl Drop for LiveRecognition {
        fn drop(&mut self) {
            // Safe even if the Swift-side session already self-tore-down (silence
            // timeout finalized before this ever ran): sp_live_recognition_stop looks
            // the token up in Swift's session dictionary and no-ops if it's already
            // gone. This can only ever race a *new* session's start in one direction —
            // start() always drops (and thus stops) the outgoing session before calling
            // sp_live_recognition_start for a new one, so a stale token here can never
            // be confused with a freshly-allocated one that happens to reuse the same
            // address.
            unsafe { ffi::sp_live_recognition_stop(self.token) };
        }
    }

    fn status_to_bool(code: i32) -> bool {
        code == 3 // authorized
    }

    pub async fn request_auth() -> Result<bool, String> {
        tauri::async_runtime::spawn_blocking(|| {
            // Sequential, not parallel: these are two independent system dialogs (mic,
            // then speech) — granting one never implies the other, and requesting both
            // at once would show two overlapping dialogs.
            let mic = unsafe { ffi::sp_request_mic_authorization() };
            if !status_to_bool(mic) {
                return false;
            }
            let speech = unsafe { ffi::sp_request_authorization() };
            status_to_bool(speech)
        })
        .await
        .map_err(|e| e.to_string())
    }

    pub async fn start(app: AppHandle, state: State<'_, DictationState>, locale: Option<String>) -> Result<(), String> {
        {
            // Tear down any prior session first — Drop calls sp_live_recognition_stop.
            // Must complete before the new sp_live_recognition_start call below (see
            // the Drop impl's comment on why this ordering is what makes stale tokens
            // safe).
            let mut guard = state.lock().map_err(|_| "dictation state poisoned".to_string())?;
            *guard = None;
        }

        let ctx = Arc::new(CallbackContext { app });
        // Ownership transfers to Swift for the call's duration; Swift calls
        // release_context exactly once (synchronously on failure, later on teardown)
        // to hand it back — see release_context above.
        let ctx_ptr = Arc::into_raw(ctx) as usize; // usize to cross the spawn_blocking boundary (raw pointers aren't Send)

        let token = tauri::async_runtime::spawn_blocking(move || {
            let locale_c = locale.and_then(|l| CString::new(l).ok());
            let locale_ptr = locale_c.as_ref().map_or(std::ptr::null(), |c| c.as_ptr());
            let token = unsafe {
                ffi::sp_live_recognition_start(ctx_ptr as *mut c_void, trampoline, release_context, locale_ptr)
            };
            token as usize
        })
        .await
        .map_err(|e| e.to_string())?;

        if token == 0 {
            return Err("Speech recognizer unavailable for this locale".to_string());
        }

        let mut guard = state.lock().map_err(|_| "dictation state poisoned".to_string())?;
        *guard = Some(LiveRecognition { token: token as *mut c_void });
        Ok(())
    }

    pub fn stop(state: State<'_, DictationState>) -> Result<(), String> {
        let mut guard = state.lock().map_err(|_| "dictation state poisoned".to_string())?;
        *guard = None; // Drop calls sp_live_recognition_stop
        Ok(())
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use super::DictationState;
    use tauri::{AppHandle, State};

    pub struct LiveRecognition; // never constructed off macOS

    pub async fn request_auth() -> Result<bool, String> {
        Ok(false)
    }

    pub async fn start(_app: AppHandle, _state: State<'_, DictationState>, _locale: Option<String>) -> Result<(), String> {
        Err("Dictation is only available on macOS".to_string())
    }

    pub fn stop(_state: State<'_, DictationState>) -> Result<(), String> {
        Ok(())
    }
}

#[tauri::command]
pub async fn request_dictation_auth() -> Result<bool, String> {
    imp::request_auth().await
}

#[tauri::command]
pub async fn start_dictation(
    app: tauri::AppHandle,
    state: tauri::State<'_, DictationState>,
    locale: Option<String>,
) -> Result<(), String> {
    imp::start(app, state, locale).await
}

#[tauri::command]
pub fn stop_dictation(state: tauri::State<'_, DictationState>) -> Result<(), String> {
    imp::stop(state)
}
