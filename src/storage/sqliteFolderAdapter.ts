import Database from '@tauri-apps/plugin-sql';
import type { Folder, StorageAdapter } from 'kaori-core';

const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

// `order` is a SQL keyword — Folder.order maps to the sort_order column.
type FolderRow = {
  id: string;
  name: string;
  count: number;
  color: string;
  updated: string;
  note: string;
  created_at: string;
  pinned: number;
  archived: number | null;
  sort_order: number;
};

function rowToFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    name: row.name,
    count: row.count,
    color: row.color,
    updated: row.updated,
    note: row.note,
    createdAt: row.created_at,
    pinned: !!row.pinned,
    archived: row.archived ? !!row.archived : undefined,
    order: row.sort_order,
  };
}

export const sqliteFolderAdapter: StorageAdapter<Folder> = {
  async list() {
    const db = await getDb();
    const rows = await db.select<FolderRow[]>('SELECT * FROM folders ORDER BY sort_order ASC');
    return rows.map(rowToFolder);
  },

  async create(folder) {
    const db = await getDb();
    await db.execute(
      `INSERT INTO folders (id, name, count, color, updated, note, created_at, pinned, archived, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        folder.id,
        folder.name,
        folder.count,
        folder.color,
        folder.updated,
        folder.note,
        folder.createdAt,
        folder.pinned ? 1 : 0,
        folder.archived ? 1 : 0,
        folder.order ?? 0,
      ],
    );
  },

  async update(id, patch) {
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (patch.name !== undefined) {
      sets.push(`name = $${i++}`);
      values.push(patch.name);
    }
    if (patch.count !== undefined) {
      sets.push(`count = $${i++}`);
      values.push(patch.count);
    }
    if (patch.color !== undefined) {
      sets.push(`color = $${i++}`);
      values.push(patch.color);
    }
    if (patch.updated !== undefined) {
      sets.push(`updated = $${i++}`);
      values.push(patch.updated);
    }
    if (patch.note !== undefined) {
      sets.push(`note = $${i++}`);
      values.push(patch.note);
    }
    if (patch.pinned !== undefined) {
      sets.push(`pinned = $${i++}`);
      values.push(patch.pinned ? 1 : 0);
    }
    if (patch.archived !== undefined) {
      sets.push(`archived = $${i++}`);
      values.push(patch.archived ? 1 : 0);
    }
    if (patch.order !== undefined) {
      sets.push(`sort_order = $${i++}`);
      values.push(patch.order);
    }

    if (sets.length === 0) return;

    values.push(id);
    await db.execute(`UPDATE folders SET ${sets.join(', ')} WHERE id = $${i}`, values);
  },

  async remove(id) {
    const db = await getDb();
    await db.execute('DELETE FROM folders WHERE id = $1', [id]);
  },
};
