# Tauri + React + Typescript

This template should help get you started developing with Tauri, React and Typescript in Vite.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Docs

kaori-desktop shares its reference docs and roadmap with kaori-app — see
[../kaori-app/docs/](../kaori-app/docs/). Most relevant here:

- [canvas.md](../kaori-app/docs/canvas.md) — the drawing canvas, now on both
  platforms. Desktop still has images, export, thumbnails and duplicate to
  itself; mobile lacks images only.
- [roadmap.md](../kaori-app/docs/roadmap.md) — planned work: cloud sync.

## Scripts

- `npm run dev:mac` — Tauri dev window plus a `kaori-core` watcher. Without the
  watcher, edits to kaori-core appear to do nothing: this package resolves core's
  `dist/`, so Vite hot-reloads stale JavaScript.
- `npm run bundle:mac` — release `.app` + `.dmg`. Add `-- --universal` to also
  cover Intel Macs.
