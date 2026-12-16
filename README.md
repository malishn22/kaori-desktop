# kaori-desktop

Kaori for Windows and Mac: notes, experiences, moods, actions, routines and folders. Tauri 2 + React,
with the data in a local SQLite file. It shares its types and logic with the phone app through
[kaori-core](../kaori-core), which must sit next to this folder.

Data stays on the computer, and syncs with the other devices once a server is set in settings.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:windows` / `npm run dev:mac` | App window with live reload, plus a `kaori-core` watcher |
| `npm run bundle:windows` | Windows installer, in `src-tauri/target/release/bundle/nsis/` |
| `npm run bundle:mac` | `.app` + `.dmg`. Add `-- --universal` to also cover Intel Macs |

The watcher matters: the app loads kaori-core's built `dist/`, so without it, edits to core appear to
do nothing.

**Dev runs use your real data.** To try something on separate data, pass another identifier in a
config file: `npm run dev:windows -- --config test.json`, with `{"identifier":"com.kaori.desktop.test"}` in it.

## Windows and Mac differences

| | Mac | Windows |
| --- | --- | --- |
| Reminders | Handed to the system; fire even when Kaori is closed | The same, once installed with the installer. A dev run that was never installed only fires them while it is open |
| Dictation | Yes | No, the microphone button is hidden |
| Menu bar | Yes | None |

## Good to know

- A `Task` is called an **action** everywhere the user can see it; code and tables keep `task`.
  Experiences and moods are `Note`s with a `kind`.
- Database migrations in `src-tauri/src/lib.rs` are add-only. Never edit or remove a shipped one, or
  existing databases won't open.
- Reminders follow the data through one effect, `src/hooks/useReminders.ts`. Nothing else schedules any.
- Routines are scheduled four weeks ahead and renewed every time Kaori opens, so they stop if it stays
  closed for longer than that.
- Windows only shows scheduled notifications for an app it knows, and it knows Kaori by the app id on the
  Start menu shortcut the installer makes. It drops a reminder if the PC is off at that time and
  stays off for more than five minutes.
- Sync: `src/hooks/useSync.ts`, with the rules in kaori-core's `src/sync/`. Screens that edit an entry call
  `useHoldSync`, so incoming changes can't replace a draft.
- Planned work: [../kaori-app/docs/roadmap.md](../kaori-app/docs/roadmap.md).
