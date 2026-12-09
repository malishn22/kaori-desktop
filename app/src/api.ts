// Typed wrappers over the Tauri commands in src-tauri/src/lib.rs. Each mirrors one
// kaori-core Journal method; the shapes match kaori-core's model.rs (camelCase on the wire).
import { invoke } from '@tauri-apps/api/core';

export type Kind = 'task' | 'event' | 'note';
export type State = 'open' | 'done' | 'migrated' | 'scheduled' | 'irrelevant';

export type Entry = {
  id: string;
  kind: Kind;
  text: string;
  state: State;
  priority: boolean;
  inspiration: boolean;
  logDate: string; // YYYY-MM-DD
  parentId: string | null;
  position: number;
  depth: number;
  links: Record<string, string>;
  collectionId: string | null;
  originId: string | null;
  source: string | null;
  createdAt: string;
  updatedAt: string;
};

export const api = {
  day: (date: string) => invoke<Entry[]>('day', { date }),
  openTasksBefore: (date: string) => invoke<Entry[]>('open_tasks_before', { date }),
  log: (date: string, text: string, parentId: string | null = null) =>
    invoke<Entry[]>('log', { date, text, parentId }),
  editText: (id: string, text: string) => invoke<Entry>('edit_text', { id, text }),
  setKind: (id: string, kind: Kind) => invoke<Entry>('set_kind', { id, kind }),
  setState: (id: string, state: State) => invoke<Entry>('set_state', { id, state }),
  setPriority: (id: string, on: boolean) => invoke<Entry>('set_priority', { id, on }),
  setInspiration: (id: string, on: boolean) => invoke<Entry>('set_inspiration', { id, on }),
  indent: (id: string) => invoke<Entry>('indent', { id }),
  outdent: (id: string) => invoke<Entry>('outdent', { id }),
  reorder: (id: string, up: boolean) => invoke<Entry>('reorder', { id, up }),
  migrate: (id: string, target: string, today: string) =>
    invoke<Entry>('migrate', { id, target, today }),
  remove: (id: string) => invoke<void>('delete', { id }),
};
