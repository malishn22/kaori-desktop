import type { Folder, Task } from 'kaori-core';
import { EmptyState } from '../EmptyState';
import { ListHeader } from '../ListHeader';
import { SectionTitle } from '../SectionTitle';
import type { EntryActions } from '../entryMenus';
import { TaskRow } from './TaskRow';

type Props = {
  tasks: Task[];
  folders: Folder[];
  actions: EntryActions;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
};

// Pinned/unpinned sections, !archived && !done, array order (newest-first since
// addTask prepends) — matches kaori-app's app/(tabs)/tasks.tsx.
export function TaskList({ tasks, folders, actions, selectedId, onSelect, onNew }: Props) {
  const visible = tasks.filter((t) => !t.archived && !t.done);
  const pinned = visible.filter((t) => t.pinned);
  const unpinned = visible.filter((t) => !t.pinned);

  const rows = (items: Task[]) => (
    <ul className="divide-y divide-line">
      {items.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          folders={folders}
          actions={actions}
          selected={task.id === selectedId}
          onSelect={() => onSelect(task.id)}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <ListHeader title="actions" newLabel="new action" onNew={onNew} />
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 && <EmptyState variant="tasks" />}
        {pinned.length > 0 && (
          <>
            <SectionTitle>pinned</SectionTitle>
            {rows(pinned)}
          </>
        )}
        {unpinned.length > 0 && (
          <>
            {pinned.length > 0 && <SectionTitle>actions</SectionTitle>}
            {rows(unpinned)}
          </>
        )}
      </div>
    </div>
  );
}
