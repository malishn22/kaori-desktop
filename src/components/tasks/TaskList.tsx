import type { Task, Folder } from 'kaori-core';
import { FolderTag } from '../FolderTag';
import { KindSymbol } from '../KindSymbol';
import { PreviewText } from '../PreviewText';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { EmptyState } from '../EmptyState';
import { PlusIcon, BookmarkIcon } from '../../assets/icons';

type Props = {
  tasks: Task[];
  folders: Folder[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onPin: (id: string, pinned: boolean) => void;
};

// Pinned/unpinned sections, !archived && !done, array order (newest-first since
// addTask prepends) — matches kaori-app's app/(tabs)/tasks.tsx.
export function TaskList({ tasks, folders, onSelect, onNew, onPin }: Props) {
  const visible = tasks.filter((t) => !t.archived && !t.done);
  const pinned = visible.filter((t) => t.pinned);
  const unpinned = visible.filter((t) => !t.pinned);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="text-lg font-kalam font-bold">actions</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState variant="tasks" />
        ) : (
          <>
            {pinned.length > 0 && (
              <TaskSection title="pinned" tasks={pinned} onSelect={onSelect} onPin={onPin} folders={folders} />
            )}
            {unpinned.length > 0 && (
              <TaskSection
                title={pinned.length > 0 ? 'actions' : undefined}
                tasks={unpinned}
                onSelect={onSelect}
                onPin={onPin}
                folders={folders}
              />
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new action" />
      </div>
    </div>
  );
}

function TaskSection({
  title,
  tasks,
  onSelect,
  onPin,
  folders,
}: {
  title?: string;
  tasks: Task[];
  onSelect: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  folders: Folder[];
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
        {tasks.map((task) => {
          const folder = folders.find((f) => f.id === task.folder);
          return (
            <li key={task.id} className="flex items-center hover:bg-paper">
              <button
                onClick={() => onSelect(task.id)}
                className="flex min-w-0 flex-1 gap-3 py-3 pl-6 pr-2 text-left"
              >
                <span className="mt-[3px]">
                  <KindSymbol kind="action" />
                </span>
                <div className="min-w-0 flex-1">
                  {task.title.trim() ? (
                    <PreviewText text={task.title} links={task.links} maxLines={1} className="text-sm text-ink" />
                  ) : (
                    <p className="text-sm text-ink4">untitled action</p>
                  )}
                  {(task.dueDate || folder) && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-ink4">
                      {task.dueDate && (
                        <span className="shrink-0">
                          due {new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                      )}
                      {task.dueDate && folder && <span>·</span>}
                      {folder && <FolderTag folder={folder} />}
                    </p>
                  )}
                </div>
              </button>
              <button
                onClick={() => onPin(task.id, !task.pinned)}
                aria-label={task.pinned ? 'unpin' : 'pin'}
                className={`flex shrink-0 items-center pl-2 pr-6 transition-colors active:opacity-70 ${
                  task.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
                }`}
              >
                <BookmarkIcon size={15} filled={task.pinned} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
