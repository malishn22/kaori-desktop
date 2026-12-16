import { useCallback, useEffect, useState } from 'react';
import type { Note, NoteKind } from 'kaori-core';
import { createNoteActions } from 'kaori-core';
import { sqliteNoteAdapter } from '../storage/sqliteNoteAdapter';

const noteActions = createNoteActions(sqliteNoteAdapter);

// Thin React binding over kaori-core's storage-agnostic note actions: reload the full
// list from SQLite after every mutation. Fine at this scale (a personal notes list);
// worth revisiting if it ever needs to scale to something large.
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const list = await sqliteNoteAdapter.list();
    setNotes(list);
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const addNote = useCallback(
    async (text: string, folderId: string | null, kind: NoteKind) => {
      const note = await noteActions.addNote(text, folderId, kind);
      await refresh();
      return note;
    },
    [refresh],
  );

  const updateNote = useCallback(
    async (id: string, patch: Partial<Pick<Note, 'text' | 'folder' | 'pinned' | 'links' | 'kind'>>) => {
      await noteActions.updateNote(id, patch);
      await refresh();
    },
    [refresh],
  );

  const deleteNote = useCallback(
    async (id: string) => {
      await noteActions.deleteNote(id);
      await refresh();
    },
    [refresh],
  );

  // Mirrors useFolders.archiveFolder's shape, minus the cross-hook cascade refresh —
  // notes don't own any other entity, so a plain refresh here is enough.
  const archiveNote = useCallback(
    async (id: string, archived: boolean) => {
      await noteActions.archiveNote(id, archived);
      await refresh();
    },
    [refresh],
  );

  const pinNote = useCallback(
    async (id: string, pinned: boolean) => {
      await noteActions.pinNote(id, pinned);
      await refresh();
    },
    [refresh],
  );

  return { notes, loaded, addNote, updateNote, deleteNote, archiveNote, pinNote, refresh };
}
