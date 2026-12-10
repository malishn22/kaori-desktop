# Kaori

A Bullet Journal for desktop and Android. One Rust core owns the journal — its data, its
rules, its storage — and a Tauri 2 app puts one UI on top of it for every platform.

## The journal

Three logs and an index, switched from the tab bar:

- **Daily** — one day's bullets. Today also lists open tasks left on earlier days.
- **Monthly** — a calendar of the month's days with the events logged on each and a count of
  everything else (tap a day to open it), the month's task list, and below them everything
  logged on the month's days, day by day. On the current month, open tasks left on earlier
  months' lists wait at the top for the monthly migration.
- **Future** — the months ahead, with what's planned for each: month-level bullets and
  bullets already pinned to a day.
- **Index** — your collections: pages of their own for projects and lists (ordinary
  bullets, nested and migrated like any log), and habit trackers (a month grid of habits ×
  days; tap a square to tick it).

An open task can be carried to today or a later day, to next month's list, or scheduled on a
chosen day or month, or moved onto a collection; the original keeps a `>` (moved) or `<`
(scheduled ahead) mark. A dated bullet that came from a collection shows its name.

**Reminders:** any open bullet can get a reminder (its menu → Remind me…). On desktop they
notify while Kaori is open; on Android they are scheduled with the OS and arrive even when it
is closed.

**Settings** (gear on the index): your name, reminders on/off, and the
import from the old Kaori app — paste or pick its "export data" JSON, preview, then import.
Folders become collections, notes become bullets (checkbox lines → tasks, a heading with a
list → the list nested under it, other text → one note per paragraph, struck lines → struck;
each note stays one bullet, with everything after its first bullet nested under it),
tasks become task bullets, routines become habits on a "routines" tracker. Anything that was
in a folder lands on that folder's collection; an open task with a due date on its due day;
everything else in an **Imported** collection, under a heading per month (newest first), in
the order it was written. Archived items are
left out unless you tick "include archived"; importing again later adds them without
duplicating anything.

Everything is logged with **rapid logging**:

| Bullet | Meaning                     | Type it as      |
| ------ | --------------------------- | --------------- |
| •      | task                        | `call the bank` |
| ✓      | task, done                  | `x call the bank` |
| ›      | task, migrated to a later day | (action)      |
| ‹      | task, scheduled for a future date | (action)  |
| ○      | event                       | `o dentist 14:00` |
| –      | note                        | `- felt rested` |
| ~~text~~ | no longer relevant        | (action)        |

Signifiers go in front: `* ` priority, `! ` inspiration (`* x renew passport`). Indent a line
by two spaces to nest it; pasting several lines logs them all. The + in the bottom bar opens
the composer, whose Task / Event / Note chips pick the type for you.

Tap a task's bullet to tick it, tap any text to edit it. Everything else is in the bullet's
menu: long-press it (phone) or right-click it (desktop).

Open tasks left behind always get a decision: carry them
forward (`>`), schedule them (`<`), finish them, or strike them.

Keyboard (with a bullet focused): `x` complete · `.` menu · `Enter` edit ·
`Tab` / `Shift+Tab` nest / un-nest · `Alt+↑/↓` move · `↑/↓` next bullet · `Delete` delete ·
`Esc` deselect.

## Layout

```
crates/core/     kaori-core: the journal model, SQLite storage, rapid-log parser. No UI.
app/src-tauri/   Tauri shell: opens the database, exposes the core as commands.
app/src/         React + TypeScript + Tailwind UI.
```

## Develop

Prerequisites: Rust (stable), Node 20+, and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
cd app
npm install
npm run tauri dev        # desktop app with hot reload
npm run tauri build      # installer / bundle for this OS
```

```bash
cargo test -p kaori-core                         # journal rules
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all
```

### Android

One-time: install the Android NDK (Android Studio → SDK Manager → SDK Tools), set
`NDK_HOME`, and add the Rust targets:

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
cd app && npm run tauri android init
npm run tauri android dev      # on a connected phone
npm run tauri android build    # APK / AAB
```

The app id is `com.kaori.journal`, so it installs next to the previous Kaori app
(`com.kaori.app`) rather than replacing it.

## Data

The journal is one SQLite file, `journal.db`, in the OS's app-data folder for
`com.kaori.journal`. Rows are never hard-deleted (tombstones) and carry UUIDv7 ids and
`updated_at`, ready for sync later.
