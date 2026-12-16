import { useRef, useState } from 'react';
import { NOTE_KINDS, type Folder, type Note, type NoteKind, type Task } from 'kaori-core';
import { FolderIcon, MoreIcon } from '../assets/icons';
import { useEntryState } from '../hooks/useEntryState';
import { useShortcuts } from '../hooks/useShortcuts';
import { useContextMenu } from './ContextMenu';
import { KindSymbol } from './KindSymbol';
import { Column, Page } from './Page';
import { AddAction, AddNote } from './QuickAdd';
import { NoteItem, TaskItem } from './entries';
import { folderMenu, type EntryActions } from './entryMenus';

type Props = {
  title: string;
  /** On a folder's page. */
  folder: Folder | null;
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  actions: EntryActions;
  onMove: (ids: string[], folder: string | null) => void;
};

const pinnedFirst = <T extends { pinned: boolean }>(items: T[]) => [
  ...items.filter((i) => i.pinned),
  ...items.filter((i) => !i.pinned),
];

// Everything, the entries without a folder, or one folder: actions on the left, notes on the right.
export function EntriesPage({ title, folder, folders, notes, tasks, actions, onMove }: Props) {
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const actionInput = useRef<HTMLTextAreaElement>(null);
  const [filter, setFilter] = useState<NoteKind | null>(null);
  const [kind, setKind] = useState<NoteKind>('note');
  const { clear } = useEntryState();
  const openMenu = useContextMenu();

  useShortcuts({
    'mod+n': () => noteInput.current?.focus(),
    'mod+shift+n': () => actionInput.current?.focus(),
  });

  function changeFilter(next: NoteKind | null) {
    clear(); // what is selected may be out of sight then
    setFilter(next);
    if (next) setKind(next);
  }

  function addNote(text: string) {
    if (filter !== null && filter !== kind) setFilter(null); // or the new one would not be seen
    return actions.addNote(text, folder?.id ?? null, kind);
  }

  const shared = { folders, actions, onMove, showFolder: !folder };
  const shownNotes = filter ? notes.filter((n) => (n.kind ?? 'note') === filter) : notes;

  return (
    <Page
      title={title}
      icon={
        folder && (
          <span className="shrink-0" style={{ color: folder.color }}>
            <FolderIcon size={18} className="stroke-2" />
          </span>
        )
      }
      menu={
        folder && (
          <button
            type="button"
            aria-label="folder options"
            title="rename, color, archive…"
            onClick={(e) => openMenu(e, folderMenu(folder, actions))}
            className="flex size-8 items-center justify-center rounded-lg text-ink3 hover:bg-paper hover:text-ink"
          >
            <MoreIcon size={20} />
          </button>
        )
      }
      left={
        <Column
          title="actions"
          empty="no actions here"
          add={
            <AddAction
              inputRef={actionInput}
              onAdd={(text, dueDate) => actions.addTask(text, dueDate, folder?.id ?? null)}
            />
          }
        >
          {pinnedFirst(tasks).map((task) => (
            <TaskItem key={task.id} task={task} {...shared} />
          ))}
        </Column>
      }
      right={
        <Column
          title="notes"
          empty={filter ? `no ${filter}s here` : 'no notes here'}
          extra={<KindFilter value={filter} onChange={changeFilter} />}
          add={<AddNote inputRef={noteInput} kind={kind} onKindChange={setKind} onAdd={addNote} />}
        >
          {pinnedFirst(shownNotes).map((note) => (
            <NoteItem key={note.id} note={note} {...shared} />
          ))}
        </Column>
      }
    />
  );
}

function KindFilter({ value, onChange }: { value: NoteKind | null; onChange: (kind: NoteKind | null) => void }) {
  const style = (active: boolean) =>
    `flex h-6 items-center rounded-md px-1.5 text-xs ${
      active ? 'bg-paper2 text-ink' : 'text-ink3 hover:bg-paper hover:text-ink'
    }`;
  return (
    <div className="-mr-1.5 flex gap-0.5">
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={style(!value)}>
        all
      </button>
      {NOTE_KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-label={`only ${kind}s`}
          title={`only ${kind}s`}
          aria-pressed={value === kind}
          onClick={() => onChange(value === kind ? null : kind)}
          className={style(value === kind)}
        >
          <KindSymbol kind={kind} size={13} />
        </button>
      ))}
    </div>
  );
}
