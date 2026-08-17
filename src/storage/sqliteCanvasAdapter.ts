import Database from '@tauri-apps/plugin-sql';
import type { Canvas, StorageAdapter } from 'kaori-core';

// The Rust side (src-tauri/src/lib.rs, migration 5) creates the `canvases` table this
// reads. Note the explicit column list in list()/create(): the same table also holds the
// `scene` blob, which sqliteCanvasSceneStore owns — a `SELECT *` here would drag every
// canvas's full drawing into memory just to render a list of titles.
const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

type CanvasRow = {
  id: string;
  title: string;
  folder: string | null;
  created_at: string;
  updated_at: string;
  pinned: number;
  archived: number | null;
  links: string;
};

const METADATA_COLUMNS = 'id, title, folder, created_at, updated_at, pinned, archived, links';

function rowToCanvas(row: CanvasRow): Canvas {
  return {
    id: row.id,
    title: row.title,
    folder: row.folder,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pinned: !!row.pinned,
    links: JSON.parse(row.links) as Record<string, string>,
    archived: row.archived ? !!row.archived : undefined,
  };
}

export const sqliteCanvasAdapter: StorageAdapter<Canvas> = {
  // Returns archived rows too, filtered client-side in CanvasList — same convention as
  // sqliteNoteAdapter and friends, so the archived-items browser can reach them.
  async list() {
    const db = await getDb();
    const rows = await db.select<CanvasRow[]>(
      `SELECT ${METADATA_COLUMNS} FROM canvases ORDER BY updated_at DESC`,
    );
    return rows.map(rowToCanvas);
  },

  // `scene` is left at its column default here — a new canvas has no drawing yet, and
  // the scene store writes the real blob on first save.
  async create(canvas) {
    const db = await getDb();
    await db.execute(
      `INSERT INTO canvases (id, title, folder, created_at, updated_at, pinned, archived, links)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        canvas.id,
        canvas.title,
        canvas.folder,
        canvas.createdAt,
        canvas.updatedAt,
        canvas.pinned ? 1 : 0,
        canvas.archived ? 1 : 0,
        JSON.stringify(canvas.links),
      ],
    );
  },

  async update(id, patch) {
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (patch.title !== undefined) {
      sets.push(`title = $${i++}`);
      values.push(patch.title);
    }
    if (patch.folder !== undefined) {
      sets.push(`folder = $${i++}`);
      values.push(patch.folder);
    }
    if (patch.updatedAt !== undefined) {
      sets.push(`updated_at = $${i++}`);
      values.push(patch.updatedAt);
    }
    if (patch.pinned !== undefined) {
      sets.push(`pinned = $${i++}`);
      values.push(patch.pinned ? 1 : 0);
    }
    if (patch.links !== undefined) {
      sets.push(`links = $${i++}`);
      values.push(JSON.stringify(patch.links));
    }
    if (patch.archived !== undefined) {
      sets.push(`archived = $${i++}`);
      values.push(patch.archived ? 1 : 0);
    }

    if (sets.length === 0) return;

    values.push(id);
    await db.execute(`UPDATE canvases SET ${sets.join(', ')} WHERE id = $${i}`, values);
  },

  async remove(id) {
    const db = await getDb();
    await db.execute('DELETE FROM canvases WHERE id = $1', [id]);
  },
};
