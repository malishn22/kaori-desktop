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
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:kaori.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            notifications::schedule_reminder,
            notifications::cancel_reminder,
            notifications::request_notification_auth,
            notifications::list_pending_reminder_ids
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
