// Typed wrappers over the Tauri commands in src-tauri/src/lib.rs. Each mirrors one
// kaori-core Journal method; the shapes match kaori-core's model.rs (camelCase on the wire).
import { invoke } from '@tauri-apps/api/core';

// The method's names: task = action, event = experience; plus note and mood.
export type Kind = 'task' | 'event' | 'note' | 'mood';
export type State = 'open' | 'done' | 'migrated' | 'scheduled' | 'irrelevant';
export type Scope = 'day' | 'month' | 'collection';

/** Where a bullet lives: a day ('YYYY-MM-DD'), a month (stored as its first day), or a collection. */
export type Place =
  | { scope: 'day'; date: string }
  | { scope: 'month'; date: string }
  | { scope: 'collection'; id: string };

export type CollectionKind = 'list' | 'habits' | 'mood';

export type Collection = {
  id: string;
  name: string;
  kind: CollectionKind;
  position: number;
  createdAt: string;
  updatedAt: string;
};

/** A collection as the index lists it. */
export type CollectionSummary = Collection & { entries: number; openTasks: number };

export type HabitMark = { entryId: string; date: string };

/** A day's mood on a mood tracker: 1 (low) to 5 (high). */
export type MoodMark = { date: string; level: number };

export type Entry = {
  id: string;
  kind: Kind;
  text: string;
  state: State;
  priority: boolean;
  inspiration: boolean;
  scope: Scope;
  logDate: string; // YYYY-MM-DD; a month's first day for month-scoped bullets
  parentId: string | null;
  position: number;
  depth: number;
  links: Record<string, string>;
  collectionId: string | null;
  originId: string | null;
  source: string | null;
  createdAt: string;
  updatedAt: string;
  /** Local wall-clock time 'YYYY-MM-DDTHH:MM:SS', or null. */
  remindAt: string | null;
  /** `?` signifier: something to explore. */
  explore: boolean;
  /** The user's own signifiers on it (ids). */
  signs: string[];
  /** A collection this bullet is threaded to. */
  threadId: string | null;
};

/** A signifier the user defined (crates/core/src/model.rs). */
export type Signifier = { id: string; symbol: string; meaning: string };

export type Settings = { name: string; reminders: boolean };

export type ImportReport = {
  collections: number;
  notes: number;
  tasks: number;
  bullets: number;
  habits: number;
  habitTicks: number;
  archivedSkipped: number;
  skipped: number;
  name: string | null;
  dryRun: boolean;
};

export const api = {
  settings: () => invoke<Settings>('settings'),
  updateSettings: (patch: Partial<Settings>) => invoke<Settings>('update_settings', { patch }),
  setReminder: (id: string, at: string | null) => invoke<Entry>('set_reminder', { id, at }),
  upcomingReminders: () => invoke<Entry[]>('upcoming_reminders'),
  importOldApp: (raw: string, dryRun: boolean, includeArchived: boolean) =>
    invoke<ImportReport>('import_old_app', { raw, dryRun, includeArchived }),
  platform: () => invoke<string>('platform'),
  day: (date: string) => invoke<Entry[]>('day', { date }),
  place: (place: Place) => invoke<Entry[]>('place', { place }),
  collections: () => invoke<CollectionSummary[]>('collections'),
  collection: (id: string) => invoke<Collection>('collection', { id }),
  createCollection: (name: string, kind: CollectionKind) =>
    invoke<Collection>('create_collection', { name, kind }),
  renameCollection: (id: string, name: string) =>
    invoke<Collection>('rename_collection', { id, name }),
  deleteCollection: (id: string) => invoke<void>('delete_collection', { id }),
  moveCollection: (id: string, up: boolean) => invoke<void>('move_collection', { id, up }),
  habitMarks: (collectionId: string, from: string, to: string) =>
    invoke<HabitMark[]>('habit_marks', { collectionId, from, to }),
  toggleHabit: (entryId: string, date: string) =>
    invoke<boolean>('toggle_habit', { entryId, date }),
  moodMarks: (collectionId: string, from: string, to: string) =>
    invoke<MoodMark[]>('mood_marks', { collectionId, from, to }),
  setMood: (collectionId: string, date: string, level: number | null) =>
    invoke<void>('set_mood', { collectionId, date, level }),
  monthTasks: (date: string) => invoke<Entry[]>('month_tasks', { date }),
  /** The one planned thing of each day of a month that has one. */
  monthPlans: (date: string) => invoke<Entry[]>('month_plans', { date }),
  setDayPlan: (id: string) => invoke<void>('set_day_plan', { id }),
  planDay: (date: string, text: string) => invoke<Entry>('plan_day', { date, text }),
  moveToDay: (id: string, date: string, today: string) =>
    invoke<Entry>('move_to_day', { id, date, today }),
  /** Back to where it was moved from, or deleted if it was written on the day. */
  takeOffDay: (id: string) => invoke<void>('take_off_day', { id }),
  monthDays: (date: string) => invoke<Entry[]>('month_days', { date }),
  search: (query: string) => invoke<Entry[]>('search', { query }),
  openTasksIn: (from: string, to: string) => invoke<Entry[]>('open_tasks_in', { from, to }),
  openCollectionTasks: () => invoke<Entry[]>('open_collection_tasks'),
  setThread: (id: string, collectionId: string | null) =>
    invoke<Entry>('set_thread', { id, collectionId }),
  threadsTo: (collectionId: string) => invoke<Entry[]>('threads_to', { collectionId }),
  future: (from: string) => invoke<Entry[]>('future', { from }),
  openTasksBefore: (date: string) => invoke<Entry[]>('open_tasks_before', { date }),
  openMonthTasksBefore: (date: string) => invoke<Entry[]>('open_month_tasks_before', { date }),
  log: (place: Place, text: string, parentId: string | null = null) =>
    invoke<Entry[]>('log', { place, text, parentId }),
  editText: (id: string, text: string) => invoke<Entry>('edit_text', { id, text }),
  setKind: (id: string, kind: Kind) => invoke<Entry>('set_kind', { id, kind }),
  setState: (id: string, state: State) => invoke<Entry>('set_state', { id, state }),
  setPriority: (id: string, on: boolean) => invoke<Entry>('set_priority', { id, on }),
  setInspiration: (id: string, on: boolean) => invoke<Entry>('set_inspiration', { id, on }),
  setExplore: (id: string, on: boolean) => invoke<Entry>('set_explore', { id, on }),
  toggleSign: (id: string, signifierId: string) => invoke<Entry>('toggle_sign', { id, signifierId }),
  signifiers: () => invoke<Signifier[]>('signifiers'),
  addSignifier: (symbol: string, meaning: string) =>
    invoke<Signifier>('add_signifier', { symbol, meaning }),
  editSignifier: (id: string, symbol: string, meaning: string) =>
    invoke<Signifier>('edit_signifier', { id, symbol, meaning }),
  removeSignifier: (id: string) => invoke<void>('remove_signifier', { id }),
  indent: (id: string) => invoke<Entry>('indent', { id }),
  outdent: (id: string) => invoke<Entry>('outdent', { id }),
  reorder: (id: string, up: boolean) => invoke<Entry>('reorder', { id, up }),
  migrate: (id: string, target: Place, today: string) =>
    invoke<Entry>('migrate', { id, target, today }),
  remove: (id: string) => invoke<void>('delete', { id }),
};
