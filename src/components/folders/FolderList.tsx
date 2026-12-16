import { useRef } from 'react';
import type { Folder, Note, Task } from 'kaori-core';
import { FolderIcon, GripIcon, PlusIcon, BookmarkIcon } from '../../assets/icons';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { EmptyState } from '../EmptyState';
import { useDragReorder } from '../../hooks/useDragReorder';

type Props = {
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
  onPin: (id: string, pinned: boolean) => void;
};

// Sorted by `order`, live-computed note/task counts (mirrors kaori-app's
// app/(tabs)/projects.tsx — folder.count/updated aren't relied on for display there
// either). Archived folders are in settings → archived.
export function FolderList({ folders, notes, tasks, onSelect, onNew, onReorder, onPin }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const active = folders.filter((f) => !f.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const { ids, draggedId, rowProps } = useDragReorder(
    active.map((f) => f.id),
    scrollRef,
    onReorder,
  );
  const sorted = ids.flatMap((id) => active.find((f) => f.id === id) ?? []);

  function counts(folderId: string): { notes: number; tasks: number } {
    return {
      notes: notes.filter((n) => n.folder === folderId && !n.archived).length,
      tasks: tasks.filter((t) => t.folder === folderId && !t.archived && !t.done).length,
    };
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="text-lg font-kalam font-bold">folders</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <EmptyState variant="folders" />
        ) : (
          <ul className="divide-y divide-line">
            {sorted.map((folder, i) => {
              const c = counts(folder.id);
              return (
                <li
                  key={folder.id}
                  {...rowProps(folder.id, i)}
                  className={`flex select-none items-center ${
                    folder.id === draggedId ? 'relative z-10 cursor-grabbing bg-paper2 shadow-card' : 'hover:bg-paper'
                  }`}
                >
                  <button
                    onClick={() => onSelect(folder.id)}
                    aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    className="flex min-w-0 flex-1 items-center gap-3 py-5 pl-6 pr-2 text-left"
                  >
                    {/* Touch scrolls the list, except from the grip. */}
                    <span className="shrink-0 cursor-grab touch-none text-ink4">
                      <GripIcon size={16} />
                    </span>
                    <span className="shrink-0" style={{ color: folder.color }}>
                      <FolderIcon size={18} className="stroke-2" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-ink">{folder.name}</span>
                    <span className="shrink-0 text-xs text-ink4">
                      {c.notes} notes · {c.tasks} actions
                    </span>
                  </button>
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onPin(folder.id, !folder.pinned)}
                    aria-label={folder.pinned ? 'unpin' : 'pin'}
                    className={`flex shrink-0 items-center self-stretch pl-2 pr-6 transition-colors active:opacity-70 ${
                      folder.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
                    }`}
                  >
                    <BookmarkIcon size={15} filled={folder.pinned} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new folder" />
      </div>
    </div>
  );
}
