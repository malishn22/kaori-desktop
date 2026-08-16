import { useState } from 'react';
import { useNotes } from './hooks/useNotes';
import { NoteList } from './components/NoteList';
import { NoteEditor } from './components/NoteEditor';

type View = { screen: 'list' } | { screen: 'editor'; noteId: string | null };

function App() {
  const { notes, loaded, addNote, updateNote, deleteNote } = useNotes();
  const [view, setView] = useState<View>({ screen: 'list' });

  if (!loaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg text-sm text-ink3">
        loading…
      </div>
    );
  }

  if (view.screen === 'editor') {
    const note = view.noteId ? (notes.find((n) => n.id === view.noteId) ?? null) : null;
    return (
      <NoteEditor
        note={note}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (text) => {
          await addNote(text);
          setView({ screen: 'list' });
        }}
        onSave={async (id, text) => {
          await updateNote(id, { text });
          setView({ screen: 'list' });
        }}
        onDelete={async (id) => {
          await deleteNote(id);
          setView({ screen: 'list' });
        }}
      />
    );
  }

  return (
    <NoteList
      notes={notes}
      onSelect={(id) => setView({ screen: 'editor', noteId: id })}
      onNew={() => setView({ screen: 'editor', noteId: null })}
    />
  );
}

export default App;
