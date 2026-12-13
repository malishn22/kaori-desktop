# Kaori

A Bullet Journal for desktop and Android. One Rust core owns the journal — its data, its
rules, its storage — and a Tauri 2 app puts one UI on top of it for every platform.

## The journal

Three logs and an index, switched from the tab bar:

- **Daily** — one day's bullets. Today also lists open actions left on earlier days, and
  offers the method's two daily reflections: **morning** (decide on each action still open
  from earlier days, then set up today) and **evening** (tick what got done, carry or let go
  of what's left, write down what's on your mind and how you feel).
- **Monthly** — a calendar with the one thing planned for each day, the month's actions, and
  below them everything logged on the month's days. Tap a day to plan it: type something, move
  one of the month's open actions onto it, pick which of its bullets the calendar shows, take
  one off again (a moved action goes back to where it came from), or open the day. With nothing picked, a day shows its first action or experience.

  On the current month, open actions left on earlier months' lists wait at the top for the
  monthly migration, and **Reflect on <last month>** walks every action left open there through
  the method's filter (vital? matters? consequences?) — into this month, a later month, a
  collection, or let go — and ends with a few lines on how the month went, kept in a "Reviews"
  collection. In December and January, the Future log offers the same for the whole year (and
  the open actions on collections).
- **Future** — the months ahead, with what's planned for each: month-level bullets and
  bullets already pinned to a day.
- **Index** — search everything you wrote (every word typed must appear; tap a result to
  open its page), and your collections: pages of their own for projects and lists (ordinary
  bullets, nested and migrated like any log), habit trackers (a month grid of habits ×
  days; tap a square to tick it), mood trackers (a month of days, each set to a mood from Low
  to Great; the evening reflection can set today's), and gratitude logs (a list that asks
  for something you're grateful for).

**Threading:** any bullet can be threaded to a collection (its menu → Thread to a
collection…): it shows a `→ name` link that opens the collection, and the collection lists
the bullets threaded to it under "Threads here" — the paper method's page-number threads
between scattered pages.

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
everything else in an **Imported** collection, newest first. Archived items are
left out unless you tick "include archived"; importing again later adds them without
duplicating anything.

Everything is logged with **rapid logging**:

The bullets follow the method's current names: **actions** (what was "tasks"),
**experiences** (what was "events"), **notes**, and **moods**, the fourth core bullet.

| Bullet | Meaning                                  | Type it as        |
| ------ | ---------------------------------------- | ----------------- |
| •      | action                                   | `call the bank`   |
| ✓      | action, done                             | `x call the bank` |
| ›      | action, migrated to a later day          | (menu)            |
| ‹      | action, scheduled for a future date      | (menu)            |
| ○      | experience                               | `o dentist 14:00` |
| ●      | experience that happened (or on a past day) | (tap the ○)    |
| –      | note                                     | `- felt rested`   |
| =      | mood or feeling                          | `= calm after the walk` |
| ~~text~~ | no longer relevant                     | (menu)            |

Signifiers go in front: `* ` priority, `! ` inspiration, `? ` explore (shown ◉: something to
look into), and any you define yourself in Settings → Key, each a symbol followed by a space
(`* x renew passport`, `$ pay rent`). They are also toggled from the bullet's menu. Indent a line
by two spaces to nest it; pasting several lines logs them all. The + in the bottom bar opens
the composer, whose Action / Experience / Note / Mood chips pick the type for you.

Tap an action's bullet to tick it (an experience's to mark it happened), tap any text to edit
it. Everything else is in the bullet's menu: long-press it (phone) or right-click it
(desktop).

Open actions left behind always get a decision: carry them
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

One-time setup (Windows, PowerShell): the Android SDK with `ANDROID_HOME` set, the NDK
(Android Studio → SDK Manager → SDK Tools → NDK (Side by side)), a JDK 17+ in `JAVA_HOME`
(Android Studio's bundled `jbr` works), and the Rust targets:

```powershell
[Environment]::SetEnvironmentVariable('NDK_HOME', "$env:ANDROID_HOME\ndk\<version>", 'User')
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

The Android Studio project is committed in `app/src-tauri/gen/android` (no need to run
`tauri android init`). Hand-edited parts, which a re-init would overwrite:

- `MainActivity.kt` — draws edge to edge with light bar icons, keeps the WebView above the
  keyboard (edge-to-edge windows aren't resized for it), and hands the system-bar insets to
  the page (`app/src/insets.ts` → the `--safe-*` CSS variables).
- `AndroidManifest.xml` — `USE_EXACT_ALARM` (Android 13+) / `SCHEDULE_EXACT_ALARM`
  (Android 12) so reminders fire on the minute; both are granted at install.
- `app/build.gradle.kts` — release signing: the debug key, or an own keystore from
  `keystore.properties`.

`.cargo/config.toml` links the 64-bit Android library with 16 KB page alignment, which
Android 15+ devices with 16 KB pages require.

**Icon.** `app/scripts/draw-icon.ps1` draws the master
(`app/src-tauri/icons/source/master-square-1024.png`) in the app's colours; then
`npx tauri icon src-tauri/icons/source/master-square-1024.png` (in `app/`) makes every size,
the Android launcher icons included. Then run `app/scripts/android-icon-foreground.ps1`:
`tauri icon` fills Android's whole 108 dp foreground, of which launchers show only the middle
72 dp, so the sphere would come out half again too large. Keep `ic_launcher_background` in
`gen/android/.../values/ic_launcher_background.xml` at `#161618` (the generator resets it
to white) and delete the `icons/ios/` it adds.
- `res/values*/themes.xml` — a dark window, so there is no white flash at start.

Run on a phone (USB debugging on, `adb devices` lists it):

```powershell
cd app
npx tauri android dev          # hot reload on the phone
```

Use `npx tauri …` rather than `npm run tauri -- …` in PowerShell: its npm shim drops the
`--` and npm then eats flags like `--apk`.

**Release APK** (to sideload; Kaori isn't published):

```powershell
npx tauri android build --apk --target aarch64
```

It lands in
`app/src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`.
Install it with `adb install -r <apk>`, or copy it to the phone and open it (allow installs
from that app when Android asks).

Android only installs signed APKs, and an update must be signed with the same key as the
installed app. Release builds are signed with this machine's Android debug key
(`~/.android/debug.keystore`, created by the SDK, no password to manage) — the same key
`tauri android dev` uses, so a release APK installs over a dev build and keeps its data. If
that key is lost (new PC, SDK reinstalled), the next APK can't update the installed app:
uninstall and import again. To publish, sign with an own keystore instead: create one with
`keytool`, and name it in `app/src-tauri/gen/android/keystore.properties` (gitignored;
`storeFile=…`, `keyAlias=…`, password in it or in `KAORI_KEYSTORE_PASSWORD`).

`tauri android dev` from PowerShell: if the phone can't reach the dev server over Wi‑Fi (a
firewall, a VPN on the phone), run it over the USB cable instead —
`adb reverse tcp:1420 tcp:1420`, `adb reverse tcp:1421 tcp:1421`, then
`npx tauri android dev --host 127.0.0.1`. With an offline emulator also listed, name the
phone by its device name (Settings → About phone), not its serial.

The app id is `com.kaori.journal`, so it installs next to the previous Kaori app
(`com.kaori.app`) rather than replacing it.

On the phone: long-press a bullet (or a collection, or a habit) for its menu; the back button
closes the open menu or composer, then leaves a collection or settings, then goes to Daily,
then closes the app. Reminders ask for the notification permission the first time one is set
(Android 13+); if it was refused, Settings says so.

## Data

The journal is one SQLite file, `journal.db`, in the OS's app-data folder for
`com.kaori.journal`. Rows are never hard-deleted (tombstones) and carry UUIDv7 ids and
`updated_at`, ready for sync later.
