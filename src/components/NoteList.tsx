import type { Note } from 'kaori-core';
import { PreviewText } from './PreviewText';
import { Underline } from './Underline';
import { BarButton } from './BarButton';
import { EmptyState } from './EmptyState';
import { PlusIcon, BookmarkIcon } from '../assets/icons';
import { CARD_TILTS } from '../constants/cardTilts';

type Props = {
  notes: Note[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onPin: (id: string, pinned: boolean) => void;
};

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function NoteList({ notes, onSelect, onNew, onPin }: Props) {
  // sqliteNoteAdapter.list() now returns archived notes too (needed by the archived-
  // items browser in settings) — filter them out of the normal list view here, same
  // pattern TaskList.tsx/RoutineList.tsx already use.
  const visible = notes.filter((n) => !n.archived);
  const pinned = visible.filter((n) => n.pinned);
  const unpinned = visible.filter((n) => !n.pinned);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <p className="text-xs text-ink4">{DAY_NAMES[new Date().getDay()]}</p>
        <h1 className="text-lg font-kalam font-bold">notes</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState variant="notes" />
        ) : (
          <>
            {pinned.length > 0 && (
              <NoteSection title="pinned" notes={pinned} onSelect={onSelect} onPin={onPin} />
            )}
            {unpinned.length > 0 && (
              <NoteSection
                title={pinned.length > 0 ? 'notes' : undefined}
                notes={unpinned}
                onSelect={onSelect}
                onPin={onPin}
              />
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new note" />
      </div>
    </div>
  );
}

function NoteSection({
  title,
  notes,
  onSelect,
  onPin,
}: {
  title?: string;
  notes: Note[];
  onSelect: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
}) {
  return (
    <div>
      {title && <p className="px-6 pb-1 pt-4 text-xs uppercase tracking-wide text-ink4">{title}</p>}
      <ul className="divide-y divide-line">
        {notes.map((note, i) => (
          <li key={note.id} className="flex items-stretch">
            <button
              onClick={() => onSelect(note.id)}
              style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
              className="min-w-0 flex-1 px-6 py-4 text-left hover:bg-paper"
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
            <button
              onClick={() => onPin(note.id, !note.pinned)}
              aria-label={note.pinned ? 'unpin' : 'pin'}
              className={`flex shrink-0 items-center pl-1 pr-6 transition-colors active:opacity-70 ${
                note.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
              }`}
            >
              <BookmarkIcon size={15} filled={note.pinned} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
