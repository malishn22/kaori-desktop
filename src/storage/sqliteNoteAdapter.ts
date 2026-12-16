import Database from '@tauri-apps/plugin-sql';
import type { Note, NoteKind, StorageAdapter } from 'kaori-core';

// The Rust side (src-tauri/src/lib.rs) registers a migration that creates this exact
// `notes` table against the same "sqlite:kaori.db" path on app startup.
const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

// Raw shape of a `notes` row as SQLite returns it — snake_case columns, tags/links
// JSON-serialized to TEXT, booleans as 0/1.
type NoteRow = {
  id: string;
  folder: string | null;
  text: string;
  time: string;
  date: string;
  created_at: string;
  tags: string;
  pinned: number;
  links: string;
  archived: number | null;
  kind: NoteKind | null;
};

function rowToNote(row: NoteRow): Note {
  return {
    id: row.id,
    folder: row.folder,
    text: row.text,
    time: row.time,
    date: row.date,
    createdAt: row.created_at,
    tags: JSON.parse(row.tags) as string[],
    pinned: !!row.pinned,
    links: JSON.parse(row.links) as Record<string, string>,
    archived: row.archived ? !!row.archived : undefined,
    kind: row.kind ?? undefined,
  };
}

export const sqliteNoteAdapter: StorageAdapter<Note> = {
  // Returns everything, including archived — matches sqliteTaskAdapter/
  // sqliteRoutineAdapter/sqliteFolderAdapter, all of which filter !archived
  // client-side instead of at the SQL level. Notes used to filter here too, which made
  // archived notes permanently unreachable (never entered React state at all) now that
  // there's a standalone archiveNote action and an archived-items browser that needs
  // to show them. NoteList.tsx does the !archived filtering for the normal list view.
  async list() {
    const db = await getDb();
    const rows = await db.select<NoteRow[]>('SELECT * FROM notes ORDER BY created_at DESC');
    return rows.map(rowToNote);
  },

  async create(note) {
    const db = await getDb();
    await db.execute(
      `INSERT INTO notes (id, folder, text, time, date, created_at, tags, pinned, links, archived, kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        note.id,
        note.folder,
        note.text,
        note.time,
        note.date,
        note.createdAt,
        JSON.stringify(note.tags),
        note.pinned ? 1 : 0,
        JSON.stringify(note.links),
        note.archived ? 1 : 0,
        note.kind ?? null,
      ],
    );
  },

  async update(id, patch) {
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    let i = 1;

    if (patch.text !== undefined) {
      sets.push(`text = $${i++}`);
      values.push(patch.text);
    }
    if (patch.folder !== undefined) {
      sets.push(`folder = $${i++}`);
      values.push(patch.folder);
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
    if (patch.kind !== undefined) {
      sets.push(`kind = $${i++}`);
      values.push(patch.kind);
    }

    if (sets.length === 0) return;

    values.push(id);
    await db.execute(`UPDATE notes SET ${sets.join(', ')} WHERE id = $${i}`, values);
  },

  async remove(id) {
    const db = await getDb();
    await db.execute('DELETE FROM notes WHERE id = $1', [id]);
  },
};
