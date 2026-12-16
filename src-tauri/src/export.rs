// The actual file write for the settings screen's "export data" button. The native
// save-location picker itself is handled entirely on the TS side via
// @tauri-apps/plugin-dialog's `save()` — this command only writes the already-
// serialized JSON string (built by kaori-core's buildExportPayload) to the chosen path.
// A plain command rather than @tauri-apps/plugin-fs: matches this codebase's "Rust owns
// native glue" convention (see notifications.rs/dictation/mod.rs) and sidesteps
// plugin-fs's capability-scope configuration — custom invoke_handler commands aren't
// capability-gated, same as every other command in this app.
use std::fs;

#[tauri::command]
pub fn write_export_file(path: String, contents: String) -> Result<(), String> {
    fs::write(&path, contents).map_err(|e| e.to_string())
}
