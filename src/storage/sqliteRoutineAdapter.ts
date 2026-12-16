import Database from '@tauri-apps/plugin-sql';
import type { Routine, StorageAdapter } from 'kaori-core';

const DB_PATH = 'sqlite:kaori.db';

let dbPromise: Promise<Database> | null = null;

function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_PATH);
  }
  return dbPromise;
}

type RoutineRow = {
  id: string;
  title: string;
  days_of_week: string;
  reminder_time: string | null;
  active: number;
  created_at: string;
  pinned: number;
  archived: number | null;
  completions: string;
  links: string;
};

function rowToRoutine(row: RoutineRow): Routine {
  return {
    id: row.id,
    title: row.title,
    daysOfWeek: JSON.parse(row.days_of_week) as number[],
    reminderTime: row.reminder_time,
    active: !!row.active,
    createdAt: row.created_at,
    pinned: !!row.pinned,
    archived: row.archived ? !!row.archived : undefined,
    completions: JSON.parse(row.completions) as Record<string, boolean>,
    links: JSON.parse(row.links) as Record<string, string>,
  };
}

export const sqliteRoutineAdapter: StorageAdapter<Routine> = {
  async list() {
    const db = await getDb();
    const rows = await db.select<RoutineRow[]>('SELECT * FROM routines ORDER BY created_at DESC');
    return rows.map(rowToRoutine);
  },

  async create(routine) {
    const db = await getDb();
    await db.execute(
      `INSERT INTO routines (id, title, days_of_week, reminder_time, active, created_at, pinned, archived, completions, links)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        routine.id,
        routine.title,
        JSON.stringify(routine.daysOfWeek),
        routine.reminderTime,
        routine.active ? 1 : 0,
        routine.createdAt,
        routine.pinned ? 1 : 0,
        routine.archived ? 1 : 0,
        JSON.stringify(routine.completions),
        JSON.stringify(routine.links),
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
    if (patch.daysOfWeek !== undefined) {
      sets.push(`days_of_week = $${i++}`);
      values.push(JSON.stringify(patch.daysOfWeek));
    }
    if (patch.reminderTime !== undefined) {
      sets.push(`reminder_time = $${i++}`);
      values.push(patch.reminderTime);
    }
    if (patch.active !== undefined) {
      sets.push(`active = $${i++}`);
      values.push(patch.active ? 1 : 0);
    }
    if (patch.pinned !== undefined) {
      sets.push(`pinned = $${i++}`);
      values.push(patch.pinned ? 1 : 0);
    }
    if (patch.archived !== undefined) {
      sets.push(`archived = $${i++}`);
      values.push(patch.archived ? 1 : 0);
    }
    if (patch.completions !== undefined) {
      sets.push(`completions = $${i++}`);
      values.push(JSON.stringify(patch.completions));
    }
    if (patch.links !== undefined) {
      sets.push(`links = $${i++}`);
      values.push(JSON.stringify(patch.links));
    }

    if (sets.length === 0) return;

    values.push(id);
    await db.execute(`UPDATE routines SET ${sets.join(', ')} WHERE id = $${i}`, values);
  },

  async remove(id) {
    const db = await getDb();
    await db.execute('DELETE FROM routines WHERE id = $1', [id]);
  },
};
