import { useCallback, useEffect, useState } from 'react';
import type { Folder } from 'kaori-core';
import { createFolderActions } from 'kaori-core';
import { sqliteFolderAdapter } from '../storage/sqliteFolderAdapter';
import { sqliteNoteAdapter } from '../storage/sqliteNoteAdapter';
import { sqliteTaskAdapter } from '../storage/sqliteTaskAdapter';

const folderActions = createFolderActions(sqliteFolderAdapter, sqliteNoteAdapter, sqliteTaskAdapter);

// Takes refreshNotes/refreshTasks so cascade actions (deleteFolder/archiveFolder, which
// mutate Notes/Tasks storage directly) can also refresh those hooks' own React state —
// this hook alone can't reach into useNotes'/useTasks' state.
export function useFolders(refreshNotes: () => Promise<void>, refreshTasks: () => Promise<void>) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const list = await sqliteFolderAdapter.list();
    setFolders(list);
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const addFolder = useCallback(
    async (name: string, color: string, note: string) => {
      const folder = await folderActions.addFolder(name, color, note);
      await refresh();
      return folder;
    },
    [refresh],
  );

  const pinFolder = useCallback(
    async (id: string, pinned: boolean) => {
      await folderActions.pinFolder(id, pinned);
      await refresh();
    },
    [refresh],
  );

  const updateFolderColor = useCallback(
    async (id: string, color: string) => {
      await folderActions.updateFolderColor(id, color);
      await refresh();
    },
    [refresh],
  );

  const renameFolder = useCallback(
    async (id: string, name: string) => {
      await folderActions.renameFolder(id, name);
      await refresh();
    },
    [refresh],
  );

  const deleteFolder = useCallback(
    async (id: string) => {
      await folderActions.deleteFolder(id);
      await Promise.all([refresh(), refreshNotes(), refreshTasks()]);
    },
    [refresh, refreshNotes, refreshTasks],
  );

  const archiveFolder = useCallback(
    async (id: string, archived: boolean) => {
      await folderActions.archiveFolder(id, archived);
      await Promise.all([refresh(), refreshNotes(), refreshTasks()]);
    },
    [refresh, refreshNotes, refreshTasks],
  );

  const reorderFolders = useCallback(
    async (orderedIds: string[]) => {
      await folderActions.reorderFolders(orderedIds);
      await refresh();
    },
    [refresh],
  );

  return {
    folders,
    loaded,
    addFolder,
    pinFolder,
    updateFolderColor,
    renameFolder,
    deleteFolder,
    archiveFolder,
    reorderFolders,
    refresh,
  };
}
