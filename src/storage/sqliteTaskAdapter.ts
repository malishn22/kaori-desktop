import Database from '@tauri-apps/plugin-sql';
import type { Task, StorageAdapter } from 'kaori-core';

const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

type TaskRow = {
  id: string;
  folder: string | null;
  title: string;
  due_date: string | null;
  reminder_at: string | null;
  done: number;
  created_at: string;
  pinned: number;
  links: string;
  archived: number | null;
};

function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    folder: row.folder,
    title: row.title,
    dueDate: row.due_date,
    reminderAt: row.reminder_at,
    done: !!row.done,
    createdAt: row.created_at,
    pinned: !!row.pinned,
    links: JSON.parse(row.links) as Record<string, string>,
    archived: row.archived ? !!row.archived : undefined,
  };
}

// list() intentionally returns everything unfiltered (unlike sqliteNoteAdapter, which
// filters archived at the SQL level) — toggleTask sets archived:true as a side effect
// of completion, and filtering it out of list() here would make completed tasks
// silently vanish from state with no way to add a "recently completed" view later
// without an adapter change. !archived/!done filtering happens client-side instead.
export const sqliteTaskAdapter: StorageAdapter<Task> = {
  async list() {
    const db = await getDb();
    const rows = await db.select<TaskRow[]>('SELECT * FROM tasks ORDER BY created_at DESC');
    return rows.map(rowToTask);
  },

  async create(task) {
    const db = await getDb();
    await db.execute(
      `INSERT INTO tasks (id, folder, title, due_date, reminder_at, done, created_at, pinned, links, archived)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        task.id,
        task.folder,
        task.title,
        task.dueDate,
        task.reminderAt ?? null,
        task.done ? 1 : 0,
        task.createdAt,
        task.pinned ? 1 : 0,
        JSON.stringify(task.links),
        task.archived ? 1 : 0,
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
    if (patch.dueDate !== undefined) {
      sets.push(`due_date = $${i++}`);
      values.push(patch.dueDate);
    }
    if (patch.reminderAt !== undefined) {
      sets.push(`reminder_at = $${i++}`);
      values.push(patch.reminderAt);
    }
    if (patch.folder !== undefined) {
      sets.push(`folder = $${i++}`);
      values.push(patch.folder);
    }
    if (patch.done !== undefined) {
      sets.push(`done = $${i++}`);
      values.push(patch.done ? 1 : 0);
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
    await db.execute(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${i}`, values);
  },

  async remove(id) {
    const db = await getDb();
    await db.execute('DELETE FROM tasks WHERE id = $1', [id]);
  },
};
