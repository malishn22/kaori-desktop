import type { Folder, Note } from 'kaori-core';
import { computeDisplayStrings } from 'kaori-core';
import { KindSymbol } from './KindSymbol';
import { PreviewText } from './PreviewText';
import { Underline } from './Underline';
import { BarButton } from './BarButton';
import { EmptyState } from './EmptyState';
import { PlusIcon, BookmarkIcon } from '../assets/icons';
import { CARD_TILTS } from '../constants/cardTilts';

type Props = {
  notes: Note[];
  folders: Folder[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onPin: (id: string, pinned: boolean) => void;
};

export function NoteList({ notes, folders, onSelect, onNew, onPin }: Props) {
  // sqliteNoteAdapter.list() now returns archived notes too (needed by the archived-
  // items browser in settings) — filter them out of the normal list view here, same
  // pattern TaskList.tsx/RoutineList.tsx already use.
  const visible = notes.filter((n) => !n.archived);
  const pinned = visible.filter((n) => n.pinned);
  const unpinned = visible.filter((n) => !n.pinned);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="text-lg font-kalam font-bold">notes</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState variant="notes" />
        ) : (
          <>
            {pinned.length > 0 && (
              <NoteSection
                title="pinned"
                notes={pinned}
                folders={folders}
                onSelect={onSelect}
                onPin={onPin}
              />
            )}
            {unpinned.length > 0 && (
              <NoteSection
                title={pinned.length > 0 ? 'notes' : undefined}
                notes={unpinned}
                folders={folders}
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
  folders,
  onSelect,
  onPin,
}: {
  title?: string;
  notes: Note[];
  folders: Folder[];
  onSelect: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
}) {
  return (
    <div>
      {title && (
        <div className="px-6 pb-2 pt-4">
          <p className="text-sm font-kalam font-bold text-ink2">{title}</p>
          <Underline width={26} className="mt-0.5 text-amber" />
        </div>
      )}
      <ul className="divide-y divide-line">
        {notes.map((note, i) => {
          const folder = folders.find((f) => f.id === note.folder);
          // Not the stored strings: the phone writes "today" there.
          const { date, time } = computeDisplayStrings(note.createdAt);
          return (
            <li key={note.id} className="flex items-center hover:bg-paper">
              <button
                onClick={() => onSelect(note.id)}
                style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
                className="flex min-w-0 flex-1 gap-3 py-3 pl-6 pr-2 text-left"
              >
                <span className="mt-1">
                  <KindSymbol kind={note.kind ?? 'note'} />
                </span>
                <div className="min-w-0 flex-1">
                  {note.text.trim() ? (
                    <PreviewText text={note.text} links={note.links} className="text-sm text-ink" />
                  ) : (
                    <p className="text-sm text-ink4">empty note</p>
                  )}
                  <p className="mt-1 text-xs text-ink4">
                    {date} · {time}
                    {folder && (
                      <>
                        {' · '}
                        <span
                          className="mr-1 inline-block size-[7px] rounded-full"
                          style={{ backgroundColor: folder.color }}
                        />
                        {folder.name}
                      </>
                    )}
                  </p>
                </div>
              </button>
              <button
                onClick={() => onPin(note.id, !note.pinned)}
                aria-label={note.pinned ? 'unpin' : 'pin'}
                className={`flex shrink-0 items-center pl-2 pr-6 transition-colors active:opacity-70 ${
                  note.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
                }`}
              >
                <BookmarkIcon size={15} filled={note.pinned} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
