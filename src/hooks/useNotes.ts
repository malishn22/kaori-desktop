import { useCallback, useEffect, useState } from 'react';
import type { Note } from 'kaori-core';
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
    async (text: string) => {
      const note = await noteActions.addNote(text, null);
      await refresh();
      return note;
    },
    [refresh],
  );

  const updateNote = useCallback(
    async (id: string, patch: Partial<Pick<Note, 'text' | 'folder' | 'pinned' | 'links'>>) => {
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

  return { notes, loaded, addNote, updateNote, deleteNote, refresh };
}
