import Database from '@tauri-apps/plugin-sql';

// The Rust side (src-tauri/src/lib.rs) registers the migrations for this same path.
const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

/**
 * The one connection every adapter shares. The first load creates or updates the tables; a second
 * one wouldn't wait for that, and on a new database would look for tables that aren't there yet.
 */
export function getDb(): Promise<Database> {
  dbPromise ??= Database.load(DB_PATH);
  return dbPromise;
}
