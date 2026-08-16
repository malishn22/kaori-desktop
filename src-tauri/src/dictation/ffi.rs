// Raw C ABI bindings to swift-bridge/Sources/SpeechBridge/Speech.swift, linked in by
// build.rs. Only declared (see mod.rs) when target_os = "macos" — this file's contents
// are never compiled on other platforms. Kept separate from mod.rs's safe wrapper per
// this project's "Rust owns native glue" convention (see notifications.rs).
use std::os::raw::{c_char, c_void};

pub type SpStreamCallback = extern "C" fn(*mut c_void, *const c_char, bool);
pub type SpContextRefCallback = extern "C" fn(*mut c_void);

extern "C" {
    #[allow(dead_code)] // ABI-complete but unused: request_auth() always re-checks via the request_* calls below
    pub fn sp_authorization_status() -> i32;
    pub fn sp_request_authorization() -> i32;
    #[allow(dead_code)] // ABI-complete but unused, same reason as sp_authorization_status above
    pub fn sp_mic_authorization_status() -> i32;
    pub fn sp_request_mic_authorization() -> i32;

    // Returns an opaque, Swift-owned session token (nullptr on failure — e.g. no
    // recognizer available for the given locale). The token is never dereferenced on
    // the Rust side; it's only ever passed back into sp_live_recognition_stop as an
    // opaque lookup key.
    pub fn sp_live_recognition_start(
        context: *mut c_void,
        callback: SpStreamCallback,
        release: SpContextRefCallback,
        locale: *const c_char,
    ) -> *mut c_void;

    pub fn sp_live_recognition_stop(token: *mut c_void);
    #[allow(dead_code)] // ABI-complete but unused: our wrapper only ever needs the hard stop above
    pub fn sp_live_recognition_end_audio(token: *mut c_void);
}
