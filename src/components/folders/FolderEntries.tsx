import type { Folder, Note, Task } from 'kaori-core';
import { FolderIcon } from '../../assets/icons';
import { DetailMenu } from '../DetailMenu';
import { ListHeader } from '../ListHeader';
import { NoteRow } from '../NoteRow';
import { SectionTitle } from '../SectionTitle';
import { folderMenu, type EntryActions } from '../entryMenus';
import { TaskRow } from '../tasks/TaskRow';

type Props = {
  folder: Folder;
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  actions: EntryActions;
  selectedId: string | null;
  onSelect: (type: 'note' | 'task', id: string) => void;
  onNew: () => void;
};

const pinnedFirst = <T extends { pinned: boolean }>(items: T[]) => [
  ...items.filter((i) => i.pinned),
  ...items.filter((i) => !i.pinned),
];

// A folder's page: what is in it, in the place of the list.
export function FolderEntries({ folder, folders, notes, tasks, actions, selectedId, onSelect, onNew }: Props) {
  const mine = {
    tasks: pinnedFirst(tasks.filter((t) => t.folder === folder.id && !t.archived && !t.done)),
    notes: pinnedFirst(notes.filter((n) => n.folder === folder.id && !n.archived)),
  };
  const shared = { folders, actions, showFolder: false };

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <ListHeader
        title={folder.name}
        icon={
          <span className="shrink-0" style={{ color: folder.color }}>
            <FolderIcon size={18} className="stroke-2" />
          </span>
        }
        newLabel="new in this folder"
        onNew={onNew}
      >
        <DetailMenu items={folderMenu(folder, actions)} />
      </ListHeader>
      <div className="flex-1 overflow-y-auto">
        {mine.tasks.length === 0 && mine.notes.length === 0 && (
          <p className="px-6 py-5 text-sm text-ink4">nothing in this folder yet</p>
        )}
        {mine.tasks.length > 0 && (
          <>
            <SectionTitle>actions</SectionTitle>
            <ul className="divide-y divide-line">
              {mine.tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  {...shared}
                  selected={task.id === selectedId}
                  onSelect={() => onSelect('task', task.id)}
                />
              ))}
            </ul>
          </>
        )}
        {mine.notes.length > 0 && (
          <>
            <SectionTitle>notes</SectionTitle>
            <ul className="divide-y divide-line">
              {mine.notes.map((note) => (
                <NoteRow
                  key={note.id}
                  note={note}
                  {...shared}
                  selected={note.id === selectedId}
                  onSelect={() => onSelect('note', note.id)}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
