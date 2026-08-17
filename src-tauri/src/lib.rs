use tauri::menu::{MenuBuilder, SubmenuBuilder};
use tauri_plugin_sql::{Migration, MigrationKind};

// Schema mirrors kaori-core's Note type. tags/links are JSON-serialized to TEXT columns
// since SQLite has no native array/object type — same trade-off kaori-app already makes
// serializing its whole notes array to AsyncStorage, just at row granularity here.
const CREATE_NOTES_TABLE: &str = "
    CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        folder TEXT,
        text TEXT NOT NULL,
        time TEXT NOT NULL,
        date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        tags TEXT NOT NULL DEFAULT '[]',
        pinned INTEGER NOT NULL DEFAULT 0,
        links TEXT NOT NULL DEFAULT '{}',
        archived INTEGER DEFAULT 0
    );
";

// Same conventions as the notes table above: JSON-stringified array/object fields,
// booleans as 0/1. `order` is a SQL keyword, so Folder.order maps to `sort_order`.
// count/updated columns mirror the Folder type 1:1 but are never written after
// creation — kaori-core's createFolderActions deliberately doesn't maintain them,
// since kaori-app's own UI never reads them either (counts are computed live).
const CREATE_TASKS_ROUTINES_FOLDERS_TABLES: &str = "
    CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        folder TEXT,
        title TEXT NOT NULL,
        due_date TEXT,
        reminder_at TEXT,
        done INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        links TEXT NOT NULL DEFAULT '{}',
        archived INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS routines (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        days_of_week TEXT NOT NULL DEFAULT '[]',
        reminder_time TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER DEFAULT 0,
        completions TEXT NOT NULL DEFAULT '{}',
        links TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        color TEXT NOT NULL,
        updated TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
    );
";

// Singleton row (id is always 1) rather than a key/value table — matches kaori-core's
// Settings type: a small fixed set of fields, not an open-ended list. Seeded via
// INSERT OR IGNORE so a SqliteSettingsAdapter read can always assume exactly one row
// exists, no "does the row exist yet" branch needed on the TS side.
const CREATE_SETTINGS_TABLE: &str = "
    CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        tone TEXT NOT NULL DEFAULT 'warm-ink',
        accent TEXT NOT NULL DEFAULT 'amber',
        notifications_enabled INTEGER NOT NULL DEFAULT 1
    );
    INSERT OR IGNORE INTO settings (id, tone, accent, notifications_enabled) VALUES (1, 'warm-ink', 'amber', 1);
";

// Profile (name/initial) lives in the same singleton row as the rest of app-level
// state — one row, two independent get/update contracts on the TS side
// (SettingsStorage/ProfileStorage) rather than a second table for two columns.
const ADD_PROFILE_COLUMNS: &str = "
    ALTER TABLE settings ADD COLUMN name TEXT NOT NULL DEFAULT 'Mali';
    ALTER TABLE settings ADD COLUMN initial TEXT NOT NULL DEFAULT 'm';
";

// One table holds both the list metadata and the drawing itself, read by two separate
// TS paths: sqliteCanvasAdapter selects the metadata columns only (so listing canvases
// never parses a stroke), sqliteCanvasSceneStore reads/writes `scene` alone. Splitting
// elements into their own rows table would buy nothing — no query ever wants part of a
// scene, they always load whole.
//
// Every column the feature plausibly needs is created up front, since migrations here
// are additive-only. Forward compatibility for the drawing itself comes from the
// `version` field *inside* the scene JSON (upcast on read by kaori-core's parseScene),
// not from SQL — `schema_version` mirrors it purely so a future migration can find old
// rows without parsing every blob.
const CREATE_CANVASES_TABLE: &str = "
    CREATE TABLE IF NOT EXISTS canvases (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT 'untitled',
        folder TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        archived INTEGER DEFAULT 0,
        links TEXT NOT NULL DEFAULT '{}',
        schema_version INTEGER NOT NULL DEFAULT 1,
        scene TEXT NOT NULL DEFAULT '{}'
    );
";

// Binary assets referenced by scenes — image bytes today. Deliberately its own table
// rather than a column on `canvases`: a scene row is rewritten on every debounced save,
// and carrying megabytes of image through each of those writes would be pure waste.
// `id` is a content hash, so the same picture used twice is stored once.
const CREATE_CANVAS_FILES_TABLE: &str = "
    CREATE TABLE IF NOT EXISTS canvas_files (
        id TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        data BLOB NOT NULL,
        created_at TEXT NOT NULL
    );
";

mod dictation;
mod export;
mod notifications;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Additive migrations only — never edit an already-shipped version, installed DBs
    // have recorded it as applied.
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_notes_table",
            sql: CREATE_NOTES_TABLE,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "create_tasks_routines_folders_tables",
            sql: CREATE_TASKS_ROUTINES_FOLDERS_TABLES,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "create_settings_table",
            sql: CREATE_SETTINGS_TABLE,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "add_profile_fields_to_settings",
            sql: ADD_PROFILE_COLUMNS,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "create_canvases_table",
            sql: CREATE_CANVASES_TABLE,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "create_canvas_files_table",
            sql: CREATE_CANVAS_FILES_TABLE,
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:kaori.db", migrations)
                .build(),
        )
        .manage(dictation::initial_state())
        .invoke_handler(tauri::generate_handler![
            notifications::schedule_reminder,
            notifications::cancel_reminder,
            notifications::request_notification_auth,
            notifications::list_pending_reminder_ids,
            dictation::request_dictation_auth,
            dictation::start_dictation,
            dictation::stop_dictation,
            export::write_export_file
        ])
        .setup(|app| {
            // Basic native menu bar: App/Edit/Window. Kept minimal for this v1 —
            // no custom File items, no auto-updater/tray, that's later polish.
            let app_menu = SubmenuBuilder::new(app, "Kaori")
                .about(None)
                .separator()
                .services()
                .separator()
                .hide()
                .hide_others()
                .show_all()
                .separator()
                .quit()
                .build()?;

            let edit_menu = SubmenuBuilder::new(app, "Edit")
                .undo()
                .redo()
                .separator()
                .cut()
                .copy()
                .paste()
                .select_all()
                .build()?;

            let window_menu = SubmenuBuilder::new(app, "Window")
                .minimize()
                .close_window()
                .build()?;

            let menu = MenuBuilder::new(app)
                .items(&[&app_menu, &edit_menu, &window_menu])
                .build()?;

            app.set_menu(menu)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
