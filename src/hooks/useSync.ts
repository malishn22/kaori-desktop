import { useCallback, useEffect, useRef, useState } from 'react';
import type { Patch, StorageAdapter, SyncClient, SyncData, SyncStatus, SyncType } from 'kaori-core';
import { createSyncClient, patchItems } from 'kaori-core';
import { sqliteFolderAdapter } from '../storage/sqliteFolderAdapter';
import { sqliteNoteAdapter } from '../storage/sqliteNoteAdapter';
import { sqliteProfileAdapter } from '../storage/sqliteProfileAdapter';
import { sqliteRoutineAdapter } from '../storage/sqliteRoutineAdapter';
import { sqliteSyncAdapter } from '../storage/sqliteSyncAdapter';
import { sqliteTaskAdapter } from '../storage/sqliteTaskAdapter';

let client: SyncClient | null = null;

/** Sync waits while `editing`, so what comes in can't change an entry under an open draft. */
export function useHoldSync(editing: boolean) {
  useEffect(() => {
    if (editing) return client?.holdForEditing();
  }, [editing]);
}

async function storeItems<T extends { id: string; createdAt: string }>(
  type: Exclude<SyncType, 'profile'>,
  adapter: StorageAdapter<T>,
  patches: Patch[],
) {
  const mine = patches.filter((p) => p.type === type);
  if (mine.length === 0) return;
  const items = new Map(patchItems(type, await adapter.list(), mine).map((item) => [item.id, item]));
  for (const { id } of mine) {
    const item = items.get(id);
    if (item) await adapter.create(item); // replaces the one that is there
    else await adapter.remove(id);
  }
}

async function storePatches(patches: Patch[]) {
  await storeItems('folder', sqliteFolderAdapter, patches);
  await storeItems('note', sqliteNoteAdapter, patches);
  await storeItems('task', sqliteTaskAdapter, patches);
  await storeItems('routine', sqliteRoutineAdapter, patches);
  for (const patch of patches) {
    if (patch.type === 'profile' && !patch.deleted) await sqliteProfileAdapter.update(patch.fields);
  }
}

type Connection = { url: string; connected: boolean };

/** Syncs when the app starts, when its window is returned to, and shortly after a change. */
export function useSync(loaded: boolean, data: SyncData, refreshAll: () => Promise<unknown>) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [attempt, setAttempt] = useState(0); // raised to start over with the stored settings

  const dataRef = useRef(data);
  dataRef.current = data;
  const refreshRef = useRef(refreshAll);
  refreshRef.current = refreshAll;

  useEffect(() => {
    if (!loaded) return;
    let stopped = false;
    const onFocus = () => client?.sync();
    const onBlur = () => client?.flush();

    sqliteSyncAdapter.get().then(({ url, token, state, lastSyncedAt }) => {
      if (stopped) return;
      setConnection({ url, connected: token !== '' });
      setStatus(null);
      if (!token) return;
      client = createSyncClient({
        url,
        token,
        state,
        lastSyncedAt,
        data: dataRef.current,
        saveState: sqliteSyncAdapter.saveState,
        applyPatches: async (patches) => {
          await storePatches(patches);
          await refreshRef.current();
        },
        onStatus: setStatus,
      });
      client.sync();
      window.addEventListener('focus', onFocus);
      window.addEventListener('blur', onBlur);
    });

    return () => {
      stopped = true;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      client?.stop();
      client = null;
    };
  }, [loaded, attempt]);

  const { notes, tasks, routines, folders, profile } = data;
  useEffect(() => {
    client?.dataChanged({ notes, tasks, routines, folders, profile });
  }, [notes, tasks, routines, folders, profile]);

  const connect = useCallback(async (url: string, token: string) => {
    await sqliteSyncAdapter.connect(url, token);
    setAttempt((n) => n + 1);
  }, []);

  const disconnect = useCallback(async () => {
    await sqliteSyncAdapter.disconnect();
    setAttempt((n) => n + 1);
  }, []);

  const syncNow = useCallback(() => client?.sync(), []);

  return { connection, status, connect, disconnect, syncNow };
}
