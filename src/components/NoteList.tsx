import type { Folder, Note } from 'kaori-core';
import { EmptyState } from './EmptyState';
import { ListHeader } from './ListHeader';
import { NoteRow } from './NoteRow';
import { SectionTitle } from './SectionTitle';
import type { EntryActions } from './entryMenus';

type Props = {
  notes: Note[];
  folders: Folder[];
  actions: EntryActions;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
};

export function NoteList({ notes, folders, actions, selectedId, onSelect, onNew }: Props) {
  const visible = notes.filter((n) => !n.archived);
  const pinned = visible.filter((n) => n.pinned);
  const unpinned = visible.filter((n) => !n.pinned);

  const rows = (items: Note[]) => (
    <ul className="divide-y divide-line">
      {items.map((note) => (
        <NoteRow
          key={note.id}
          note={note}
          folders={folders}
          actions={actions}
          selected={note.id === selectedId}
          onSelect={() => onSelect(note.id)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <ListHeader title="notes" newLabel="new note" onNew={onNew} />
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 && <EmptyState variant="notes" />}
        {pinned.length > 0 && (
          <>
            <SectionTitle>pinned</SectionTitle>
            {rows(pinned)}
          </>
        )}
        {unpinned.length > 0 && (
          <>
            {pinned.length > 0 && <SectionTitle>notes</SectionTitle>}
            {rows(unpinned)}
          </>
        )}
      </div>
    </div>
  );
}
