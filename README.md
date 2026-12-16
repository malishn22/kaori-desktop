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

## How it is laid out

The sidebar says where you are: everything, unsorted (entries without a folder), routines, or a folder. Each
is a page with actions on the left and notes on the right, read and edited in place. There is no separate
screen for an entry, unlike on the phone.

- The line at the top of a column adds an entry there.
- A click on an entry edits it, and a click somewhere else saves it.
- Entries can be dragged onto a folder, or onto "unsorted". Folders are dragged into order.
- Ctrl+click and Shift+click select several, to move, archive, delete or drag them together.
- The lines between the panes can be dragged; a double click resets them. Widths are kept per computer.

## Shortcuts

Ctrl is Cmd on the Mac.

| Keys | What they do |
| --- | --- |
| Ctrl+N / Ctrl+Shift+N | Add a note / an action (on the routines page, Ctrl+N adds a routine) |
| Enter, Shift+Enter | In the line to add: add it, start a new line |
| Up / Down | Previous / next entry |
| Enter, Space, Delete | Edit the entry, tick it, archive it |
| Ctrl+S, Ctrl+Enter | Save |
| Esc | Close a menu, else cancel editing, else stop selecting |
| Ctrl+1, 2, 3 | Everything, unsorted, routines |
| Alt+Up / Alt+Down | Move the folder that has the focus |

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
- Editing goes through `src/hooks/useDraft.ts`. Whatever takes an editor away saves it, except closing the app.
  What is being edited or selected is in `src/hooks/useEntryState.tsx`.
- Sync: `src/hooks/useSync.ts`, with the rules in kaori-core's `src/sync/`. `useDraft` calls
  `useHoldSync`, so incoming changes can't replace a draft.
- Planned work: [../kaori-app/docs/roadmap.md](../kaori-app/docs/roadmap.md).
