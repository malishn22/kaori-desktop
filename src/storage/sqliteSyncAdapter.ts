import type { SyncState } from 'kaori-core';
import { getDb } from './db';

export type SyncSettings = {
  url: string;
  token: string; // '' = not connected
  state: SyncState | null;
  lastSyncedAt: number | null;
};

type SyncRow = { url: string; token: string; state: string | null; last_synced_at: number | null };

// Singleton row (id = 1), seeded by the v8 migration. Kept out of `settings` on purpose: the
// token must never end up in an export, and the state is rewritten on every sync.
export const sqliteSyncAdapter = {
  async get(): Promise<SyncSettings> {
    const db = await getDb();
    const [row] = await db.select<SyncRow[]>('SELECT * FROM sync WHERE id = 1');
    return {
      url: row.url,
      token: row.token,
      state: row.state ? (JSON.parse(row.state) as SyncState) : null,
      lastSyncedAt: row.last_synced_at,
    };
  },

  async connect(url: string, token: string): Promise<void> {
    const db = await getDb();
    // What is remembered about one server means nothing to another.
    await db.execute(
      `UPDATE sync SET token = $2,
         state = CASE WHEN url = $1 THEN state END,
         last_synced_at = CASE WHEN url = $1 THEN last_synced_at END,
         url = $1
       WHERE id = 1`,
      [url, token],
    );
  },

  async disconnect(): Promise<void> {
    const db = await getDb();
    await db.execute("UPDATE sync SET token = '' WHERE id = 1");
  },

  async saveState(state: SyncState, lastSyncedAt: number | null): Promise<void> {
    const db = await getDb();
    await db.execute('UPDATE sync SET state = $1, last_synced_at = $2 WHERE id = 1', [
      JSON.stringify(state),
      lastSyncedAt,
    ]);
  },
};
