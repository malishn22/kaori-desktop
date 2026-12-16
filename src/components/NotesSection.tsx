import { useState } from 'react';
import type { Folder, Note } from 'kaori-core';
import type { useNotes } from '../hooks/useNotes';
import { NoteList } from './NoteList';
import { NoteDetail } from './NoteDetail';

type View = { screen: 'list' } | { screen: 'detail'; noteId: string | null };

type Props = ReturnType<typeof useNotes> & {
  folders: Folder[];
  /** Open this note straight away, e.g. the one an action was just turned into. */
  openId: string | null;
  onConvert: (note: Note) => void | Promise<void>;
};

// Notes' hook is owned by App.tsx (not here) so useFolders' cascade actions can trigger
// this same state to refresh — see App.tsx.
export function NotesSection({
  notes,
  folders,
  openId,
  onConvert,
  addNote,
  updateNote,
  deleteNote,
  pinNote,
  archiveNote,
}: Props) {
  const [view, setView] = useState<View>(openId ? { screen: 'detail', noteId: openId } : { screen: 'list' });

  const note = view.screen === 'detail' ? (notes.find((n) => n.id === view.noteId) ?? null) : null;

  // An entry that is gone, e.g. deleted on another device, falls back to the list.
  if (view.screen === 'detail' && (note || view.noteId === null)) {
    return (
      <NoteDetail
        note={note}
        folders={folders}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (text, folderId, kind) => {
          await addNote(text, folderId, kind);
          setView({ screen: 'list' });
        }}
        onSave={async (id, patch) => {
          // Intentionally doesn't navigate — NoteDetail switches itself back to view
          // mode locally, showing the freshly-saved note read-only.
          await updateNote(id, patch);
        }}
        onDelete={async (id) => {
          await deleteNote(id);
          setView({ screen: 'list' });
        }}
        onPin={pinNote}
        onArchive={archiveNote}
        onConvert={onConvert}
      />
    );
  }

  return (
    <NoteList
      notes={notes}
      folders={folders}
      onSelect={(id) => setView({ screen: 'detail', noteId: id })}
      onNew={() => setView({ screen: 'detail', noteId: null })}
      onPin={pinNote}
    />
  );
}
