import Database from '@tauri-apps/plugin-sql';
import type { Profile, ProfileStorage } from 'kaori-core';

const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

type ProfileRow = { name: string; initial: string };

// Structural clone of sqliteSettingsAdapter.ts, reading/writing the name/initial
// columns of the same singleton `settings` row (id = 1) rather than a separate table —
// see the v4 migration in src-tauri/src/lib.rs.
export const sqliteProfileAdapter: ProfileStorage = {
  async get() {
    const db = await getDb();
    const rows = await db.select<ProfileRow[]>('SELECT name, initial FROM settings WHERE id = 1');
    return rows[0];
  },

  async update(patch: Partial<Profile>) {
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (patch.name !== undefined) {
      sets.push(`name = $${i++}`);
      values.push(patch.name);
    }
    if (patch.initial !== undefined) {
      sets.push(`initial = $${i++}`);
      values.push(patch.initial);
    }

    if (sets.length > 0) {
      await db.execute(`UPDATE settings SET ${sets.join(', ')} WHERE id = 1`, values);
    }
    return sqliteProfileAdapter.get();
  },
};
