import type { Note } from 'kaori-core';
import { PreviewText } from './PreviewText';
import { Underline } from './Underline';
import { BarButton } from './BarButton';
import { PlusIcon } from '../assets/icons';
import { CARD_TILTS } from '../constants/cardTilts';

type Props = {
  notes: Note[];
  onSelect: (id: string) => void;
  onNew: () => void;
};

export function NoteList({ notes, onSelect, onNew }: Props) {
  // sqliteNoteAdapter.list() now returns archived notes too (needed by the archived-
  // items browser in settings) — filter them out of the normal list view here, same
  // pattern TaskList.tsx/RoutineList.tsx already use.
  const visible = notes.filter((n) => !n.archived);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="text-lg font-kalam font-bold">notes</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink4">no notes yet</p>
        ) : (
          <ul className="divide-y divide-line">
            {visible.map((note, i) => (
              <li key={note.id}>
                <button
                  onClick={() => onSelect(note.id)}
                  style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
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

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new note" />
      </div>
    </div>
  );
}
