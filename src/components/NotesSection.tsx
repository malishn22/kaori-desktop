import { useState } from 'react';
import type { useNotes } from '../hooks/useNotes';
import { NoteList } from './NoteList';
import { NoteDetail } from './NoteDetail';

type View = { screen: 'list' } | { screen: 'detail'; noteId: string | null };

type Props = ReturnType<typeof useNotes>;

// Notes' hook is owned by App.tsx (not here) so useFolders' cascade actions can trigger
// this same state to refresh — see App.tsx.
export function NotesSection({ notes, addNote, updateNote, deleteNote, pinNote, archiveNote }: Props) {
  const [view, setView] = useState<View>({ screen: 'list' });

  if (view.screen === 'detail') {
    const note = view.noteId ? (notes.find((n) => n.id === view.noteId) ?? null) : null;
    return (
      <NoteDetail
        note={note}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (text) => {
          await addNote(text);
          setView({ screen: 'list' });
        }}
        onSave={async (id, text) => {
          // Intentionally doesn't navigate — NoteDetail switches itself back to view
          // mode locally, showing the freshly-saved text read-only.
          await updateNote(id, { text });
        }}
        onDelete={async (id) => {
          await deleteNote(id);
          setView({ screen: 'list' });
        }}
        onPin={pinNote}
        onArchive={archiveNote}
      />
    );
  }

  return (
    <NoteList
      notes={notes}
      onSelect={(id) => setView({ screen: 'detail', noteId: id })}
      onNew={() => setView({ screen: 'detail', noteId: null })}
      onPin={pinNote}
    />
  );
}
