import Database from '@tauri-apps/plugin-sql';
import type { Settings, SettingsStorage } from 'kaori-core';

const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

type SettingsRow = {
  id: number;
  tone: string;
  accent: string;
  notifications_enabled: number;
};

function rowToSettings(row: SettingsRow): Settings {
  return {
    tone: row.tone as Settings['tone'],
    accent: row.accent as Settings['accent'],
    notificationsEnabled: !!row.notifications_enabled,
  };
}

// Singleton row (id = 1), seeded by the v3 migration in src-tauri/src/lib.rs — get()
// can always assume the row exists, no "does it exist yet" branch needed.
export const sqliteSettingsAdapter: SettingsStorage = {
  async get() {
    const db = await getDb();
    const rows = await db.select<SettingsRow[]>('SELECT * FROM settings WHERE id = 1');
    return rowToSettings(rows[0]);
  },

  async update(patch) {
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (patch.tone !== undefined) {
      sets.push(`tone = $${i++}`);
      values.push(patch.tone);
    }
    if (patch.accent !== undefined) {
      sets.push(`accent = $${i++}`);
      values.push(patch.accent);
    }
    if (patch.notificationsEnabled !== undefined) {
      sets.push(`notifications_enabled = $${i++}`);
      values.push(patch.notificationsEnabled ? 1 : 0);
    }

    if (sets.length > 0) {
      await db.execute(`UPDATE settings SET ${sets.join(', ')} WHERE id = 1`, values);
    }
    return sqliteSettingsAdapter.get();
  },
};
