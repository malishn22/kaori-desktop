import type { Task, Folder } from 'kaori-core';
import { PreviewText } from '../PreviewText';

type Props = {
  tasks: Task[];
  folders: Folder[];
  onSelect: (id: string) => void;
  onNew: () => void;
};

// Pinned/unpinned sections, !archived && !done, array order (newest-first since
// addTask prepends) — matches kaori-app's app/(tabs)/tasks.tsx.
export function TaskList({ tasks, folders, onSelect, onNew }: Props) {
  const visible = tasks.filter((t) => !t.archived && !t.done);
  const pinned = visible.filter((t) => t.pinned);
  const unpinned = visible.filter((t) => !t.pinned);

  function folderColor(id: string | null): string | undefined {
    return id ? folders.find((f) => f.id === id)?.color : undefined;
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <h1 className="text-lg font-medium tracking-wide">tasks</h1>
        <button
          onClick={onNew}
          className="rounded-lg bg-amber px-3 py-1.5 text-sm font-medium text-bg hover:opacity-90"
        >
          + new
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink4">no tasks yet</p>
        ) : (
          <>
            {pinned.length > 0 && (
              <TaskSection title="pinned" tasks={pinned} onSelect={onSelect} folderColor={folderColor} />
            )}
            {unpinned.length > 0 && (
              <TaskSection
                title={pinned.length > 0 ? 'tasks' : undefined}
                tasks={unpinned}
                onSelect={onSelect}
                folderColor={folderColor}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TaskSection({
  title,
  tasks,
  onSelect,
  folderColor,
}: {
  title?: string;
  tasks: Task[];
  onSelect: (id: string) => void;
  folderColor: (id: string | null) => string | undefined;
}) {
  return (
    <div>
      {title && <p className="px-6 pb-1 pt-4 text-xs uppercase tracking-wide text-ink4">{title}</p>}
      <ul className="divide-y divide-line">
        {tasks.map((task) => (
          <li key={task.id}>
            <button
              onClick={() => onSelect(task.id)}
              className="flex w-full items-center gap-3 px-6 py-4 text-left hover:bg-paper"
            >
              {task.folder && (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: folderColor(task.folder) }}
                />
              )}
              <div className="min-w-0 flex-1">
                {task.title.trim() ? (
                  <PreviewText text={task.title} links={task.links} maxLines={1} className="text-sm text-ink" />
                ) : (
                  <p className="text-sm text-ink4">untitled task</p>
                )}
                {task.dueDate && (
                  <p className="mt-1 text-xs text-ink4">
                    due {new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </p>
                )}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
