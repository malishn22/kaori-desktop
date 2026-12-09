# Kaori (Rust rewrite) — codebase guide

A Bullet Journal app: Rust core + Tauri 2 shell, one UI for Windows, macOS and Android.
The previous React desktop client is at tag `pre-rewrite`; the old mobile app is the sibling
`../kaori-app` (Expo), still in use until this one replaces it.

## Where things go

- **All journal behaviour lives in `crates/core` (crate `kaori-core`).** Rules about bullets,
  states, migration, nesting, storage and the schema are core code with unit tests. The Tauri
  commands in `app/src-tauri/src/lib.rs` are one-line wrappers; the UI never re-implements a
  rule — it calls a command and re-reads the day.
- The UI's TypeScript types in `app/src/api.ts` mirror `crates/core/src/model.rs` by hand
  (camelCase on the wire). Change both together.
- Dates are `YYYY-MM-DD` in the user's local zone. The UI decides "today" and passes it in;
  the core never reads the clock for dates (only for timestamps).

## Data rules

- Schema changes: append a step to `MIGRATIONS` in `crates/core/src/db.rs`. Never edit a step
  that has shipped — installed databases have already applied it (`PRAGMA user_version`).
- Nothing is hard-deleted: set `deleted_at`. Every write stamps `updated_at`. Ids are UUIDv7.
  These exist for future sync; keep them true.
- Only tasks move beyond open/irrelevant. Migrating/scheduling goes through
  `Journal::migrate`, which also logs the open copy on the target day.

## Checks (all must pass before calling work done)

```bash
cargo fmt --all
cargo clippy --workspace --all-targets -- -D warnings
cargo test -p kaori-core
cd app && npm run typecheck
```

## Importing from the old app

`crates/core/src/import/`: the raw export is kept verbatim in `import_records`, every imported
row carries a `kaori-app:<kind>:<old id>` source (re-imports skip what exists), and archived
items are skipped unless `include_archived`. How notes and multi-line task titles become bullets
is in `import/outline.rs`; those rules were agreed with the user from their real notes — change
them only with the user, and add a test per rule.

**The repo is public.** Never commit an export or any real journal content; `.gitignore`
blocks `*.export.json` and `exports/`. Test fixtures are invented data.

## Commits

Plain imperative, sentence case, no Conventional Commits prefixes; the body explains why.
Author `24250480+malishn22@users.noreply.github.com`.
