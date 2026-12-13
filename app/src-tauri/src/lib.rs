//! The Tauri shell: opens the journal database and exposes [`kaori_core::Journal`] to the UI
//! as commands. No journal rules live here — each command is a thin wrapper, so the
//! behaviour is the core's on every platform.

use std::sync::Mutex;

use chrono::{Local, NaiveDate, NaiveDateTime};
use kaori_core::{
    Collection, CollectionKind, CollectionSummary, Entry, HabitMark, ImportReport, Journal, Kind,
    MoodMark, Place, Settings, SettingsPatch, Signifier, State,
};
use tauri::Manager;

mod reminders;

/// One connection for the whole app, behind a mutex: SQLite work here is small and quick,
/// so serialising it is simpler than a pool and never noticeable.
struct Db(Mutex<Journal>);

/// Errors cross to the UI as plain strings — the core's messages are written to be shown.
type CmdResult<T> = Result<T, String>;

fn with<T>(
    db: &tauri::State<Db>,
    f: impl FnOnce(&mut Journal) -> kaori_core::Result<T>,
) -> CmdResult<T> {
    let mut journal =
        db.0.lock()
            .map_err(|_| "the journal is unavailable".to_string())?;
    f(&mut journal).map_err(|e| e.to_string())
}

#[tauri::command]
fn day(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.day(date))
}

#[tauri::command]
fn open_tasks_before(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.open_tasks_before(date))
}

#[tauri::command]
fn place(db: tauri::State<Db>, place: Place) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.place(&place))
}

#[tauri::command]
fn collections(db: tauri::State<Db>) -> CmdResult<Vec<CollectionSummary>> {
    with(&db, |j| j.collections())
}

#[tauri::command]
fn collection(db: tauri::State<Db>, id: String) -> CmdResult<Collection> {
    with(&db, |j| j.collection(&id))
}

#[tauri::command]
fn create_collection(
    db: tauri::State<Db>,
    name: String,
    kind: CollectionKind,
) -> CmdResult<Collection> {
    with(&db, |j| j.create_collection(&name, kind))
}

#[tauri::command]
fn rename_collection(db: tauri::State<Db>, id: String, name: String) -> CmdResult<Collection> {
    with(&db, |j| j.rename_collection(&id, &name))
}

#[tauri::command]
fn delete_collection(db: tauri::State<Db>, id: String) -> CmdResult<()> {
    with(&db, |j| j.delete_collection(&id))
}

#[tauri::command]
fn move_collection(db: tauri::State<Db>, id: String, up: bool) -> CmdResult<()> {
    with(&db, |j| j.move_collection(&id, up))
}

#[tauri::command]
fn set_thread(db: tauri::State<Db>, id: String, collection_id: Option<String>) -> CmdResult<Entry> {
    with(&db, |j| j.set_thread(&id, collection_id.as_deref()))
}

#[tauri::command]
fn threads_to(db: tauri::State<Db>, collection_id: String) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.threads_to(&collection_id))
}

#[tauri::command]
fn habit_marks(
    db: tauri::State<Db>,
    collection_id: String,
    from: NaiveDate,
    to: NaiveDate,
) -> CmdResult<Vec<HabitMark>> {
    with(&db, |j| j.habit_marks(&collection_id, from, to))
}

#[tauri::command]
fn mood_marks(
    db: tauri::State<Db>,
    collection_id: String,
    from: NaiveDate,
    to: NaiveDate,
) -> CmdResult<Vec<MoodMark>> {
    with(&db, |j| j.mood_marks(&collection_id, from, to))
}

#[tauri::command]
fn set_mood(
    db: tauri::State<Db>,
    collection_id: String,
    date: NaiveDate,
    level: Option<u8>,
) -> CmdResult<()> {
    with(&db, |j| j.set_mood(&collection_id, date, level))
}

#[tauri::command]
fn toggle_habit(db: tauri::State<Db>, entry_id: String, date: NaiveDate) -> CmdResult<bool> {
    with(&db, |j| j.toggle_habit(&entry_id, date))
}

#[tauri::command]
fn month_tasks(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.month_tasks(date))
}

#[tauri::command]
fn month_plans(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.month_plans(date))
}

#[tauri::command]
fn set_day_plan(db: tauri::State<Db>, id: String) -> CmdResult<()> {
    with(&db, |j| j.set_day_plan(&id))
}

#[tauri::command]
fn plan_day(db: tauri::State<Db>, date: NaiveDate, text: String) -> CmdResult<Entry> {
    with(&db, |j| j.plan_day(date, &text))
}

#[tauri::command]
fn take_off_day(db: tauri::State<Db>, id: String) -> CmdResult<()> {
    with(&db, |j| j.take_off_day(&id))
}

/// `today` comes from the UI, as in [`migrate`].
#[tauri::command]
fn move_to_day(
    db: tauri::State<Db>,
    id: String,
    date: NaiveDate,
    today: NaiveDate,
) -> CmdResult<Entry> {
    with(&db, |j| j.move_to_day(&id, date, today))
}

#[tauri::command]
fn month_days(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.month_days(date))
}

#[tauri::command]
fn search(db: tauri::State<Db>, query: String) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.search(&query))
}

#[tauri::command]
fn open_tasks_in(db: tauri::State<Db>, from: NaiveDate, to: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.open_tasks_in(from, to))
}

#[tauri::command]
fn open_collection_tasks(db: tauri::State<Db>) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.open_collection_tasks())
}

#[tauri::command]
fn future(db: tauri::State<Db>, from: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.future(from))
}

#[tauri::command]
fn open_month_tasks_before(db: tauri::State<Db>, date: NaiveDate) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.open_month_tasks_before(date))
}

#[tauri::command]
fn log(
    db: tauri::State<Db>,
    place: Place,
    text: String,
    parent_id: Option<String>,
) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.log(place, &text, parent_id.as_deref()))
}

#[tauri::command]
fn edit_text(db: tauri::State<Db>, id: String, text: String) -> CmdResult<Entry> {
    with(&db, |j| j.edit_text(&id, &text))
}

#[tauri::command]
fn set_kind(db: tauri::State<Db>, id: String, kind: Kind) -> CmdResult<Entry> {
    with(&db, |j| j.set_kind(&id, kind))
}

#[tauri::command]
fn set_state(db: tauri::State<Db>, id: String, state: State) -> CmdResult<Entry> {
    with(&db, |j| j.set_state(&id, state))
}

#[tauri::command]
fn set_priority(db: tauri::State<Db>, id: String, on: bool) -> CmdResult<Entry> {
    with(&db, |j| j.set_priority(&id, on))
}

#[tauri::command]
fn set_inspiration(db: tauri::State<Db>, id: String, on: bool) -> CmdResult<Entry> {
    with(&db, |j| j.set_inspiration(&id, on))
}

#[tauri::command]
fn set_explore(db: tauri::State<Db>, id: String, on: bool) -> CmdResult<Entry> {
    with(&db, |j| j.set_explore(&id, on))
}

#[tauri::command]
fn toggle_sign(db: tauri::State<Db>, id: String, signifier_id: String) -> CmdResult<Entry> {
    with(&db, |j| j.toggle_sign(&id, &signifier_id))
}

#[tauri::command]
fn signifiers(db: tauri::State<Db>) -> CmdResult<Vec<Signifier>> {
    with(&db, |j| j.signifiers())
}

#[tauri::command]
fn add_signifier(db: tauri::State<Db>, symbol: String, meaning: String) -> CmdResult<Signifier> {
    with(&db, |j| j.add_signifier(&symbol, &meaning))
}

#[tauri::command]
fn edit_signifier(
    db: tauri::State<Db>,
    id: String,
    symbol: String,
    meaning: String,
) -> CmdResult<Signifier> {
    with(&db, |j| j.edit_signifier(&id, &symbol, &meaning))
}

#[tauri::command]
fn remove_signifier(db: tauri::State<Db>, id: String) -> CmdResult<()> {
    with(&db, |j| j.remove_signifier(&id))
}

#[tauri::command]
fn indent(db: tauri::State<Db>, id: String) -> CmdResult<Entry> {
    with(&db, |j| j.indent(&id))
}

#[tauri::command]
fn outdent(db: tauri::State<Db>, id: String) -> CmdResult<Entry> {
    with(&db, |j| j.outdent(&id))
}

#[tauri::command]
fn reorder(db: tauri::State<Db>, id: String, up: bool) -> CmdResult<Entry> {
    with(&db, |j| j.reorder(&id, up))
}

/// `today` comes from the UI: the user's local date is the UI's to know, not the core's.
#[tauri::command]
fn migrate(db: tauri::State<Db>, id: String, target: Place, today: NaiveDate) -> CmdResult<Entry> {
    with(&db, |j| j.migrate(&id, target, today))
}

#[tauri::command]
fn delete(db: tauri::State<Db>, id: String) -> CmdResult<()> {
    with(&db, |j| j.delete(&id))
}

#[tauri::command]
fn settings(db: tauri::State<Db>) -> CmdResult<Settings> {
    with(&db, |j| j.settings())
}

#[tauri::command]
fn update_settings(db: tauri::State<Db>, patch: SettingsPatch) -> CmdResult<Settings> {
    with(&db, |j| j.update_settings(patch))
}

/// `at` is the user's local wall-clock time, or null to clear.
#[tauri::command]
fn set_reminder(db: tauri::State<Db>, id: String, at: Option<NaiveDateTime>) -> CmdResult<Entry> {
    with(&db, |j| j.set_reminder(&id, at))
}

/// Reminders still ahead, for a phone to schedule with the OS.
#[tauri::command]
fn upcoming_reminders(db: tauri::State<Db>) -> CmdResult<Vec<Entry>> {
    with(&db, |j| j.upcoming_reminders(Local::now().naive_local()))
}

/// Import the old Kaori app's export. Dates convert in this device's time zone.
#[tauri::command]
fn import_old_app(
    db: tauri::State<Db>,
    raw: String,
    dry_run: bool,
    include_archived: bool,
) -> CmdResult<ImportReport> {
    with(&db, |j| {
        j.import_old_app(&raw, dry_run, include_archived, &Local)
    })
}

/// The OS this is running on ("windows", "macos", "android", …): the UI schedules reminders
/// itself only on Android.
#[tauri::command]
fn platform() -> &'static str {
    std::env::consts::OS
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let journal = Journal::open(dir.join("journal.db"))?;
            app.manage(Db(Mutex::new(journal)));
            #[cfg(desktop)]
            reminders::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            settings,
            update_settings,
            set_reminder,
            upcoming_reminders,
            import_old_app,
            platform,
            day,
            place,
            collections,
            collection,
            create_collection,
            rename_collection,
            delete_collection,
            move_collection,
            set_thread,
            threads_to,
            habit_marks,
            toggle_habit,
            mood_marks,
            set_mood,
            open_tasks_before,
            month_tasks,
            month_plans,
            set_day_plan,
            plan_day,
            move_to_day,
            take_off_day,
            month_days,
            search,
            open_tasks_in,
            open_collection_tasks,
            future,
            open_month_tasks_before,
            log,
            edit_text,
            set_kind,
            set_state,
            set_priority,
            set_inspiration,
            set_explore,
            toggle_sign,
            signifiers,
            add_signifier,
            edit_signifier,
            remove_signifier,
            indent,
            outdent,
            reorder,
            migrate,
            delete,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kaori");
}
