import type { Note } from 'kaori-core';
import { PreviewText } from './PreviewText';

type Props = {
  notes: Note[];
  onSelect: (id: string) => void;
  onNew: () => void;
};

export function NoteList({ notes, onSelect, onNew }: Props) {
  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <h1 className="text-lg font-medium tracking-wide">notes</h1>
        <button
          onClick={onNew}
          className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90"
        >
          + new
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        {notes.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink4">no notes yet</p>
        ) : (
          <ul className="divide-y divide-line">
            {notes.map((note) => (
              <li key={note.id}>
                <button
                  onClick={() => onSelect(note.id)}
                  className="block w-full px-6 py-4 text-left hover:bg-paper"
                >
                  {note.text.trim() ? (
                    <PreviewText text={note.text} links={note.links} className="text-sm text-ink" />
                  ) : (
                    <p className="text-sm text-ink4">empty note</p>
                  )}
                  <p className="mt-1 text-xs text-ink4">
                    {note.date} · {note.time}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
