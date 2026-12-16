import { useRef } from 'react';
import type { Folder, Note, Task } from 'kaori-core';
import { FolderIcon, GripIcon } from '../../assets/icons';
import { useContextMenu } from '../ContextMenu';
import { EmptyState } from '../EmptyState';
import { ListHeader } from '../ListHeader';
import { PinButton } from '../PinButton';
import { folderMenu, type EntryActions } from '../entryMenus';
import { useDragReorder } from '../../hooks/useDragReorder';

type Props = {
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  actions: EntryActions;
  onOpen: (id: string) => void;
  onNew: () => void;
  onReorder: (orderedIds: string[]) => Promise<void>;
};

// Sorted by `order`, live-computed note/task counts (mirrors kaori-app's
// app/(tabs)/projects.tsx — folder.count/updated aren't relied on for display there
// either). Archived folders are in settings → archived.
export function FolderList({ folders, notes, tasks, actions, onOpen, onNew, onReorder }: Props) {
  const openMenu = useContextMenu();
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
      <ListHeader title="folders" newLabel="new folder" onNew={onNew} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <EmptyState variant="folders" />
        ) : (
          <ul className="max-w-[760px] divide-y divide-line">
            {sorted.map((folder, i) => {
              const c = counts(folder.id);
              return (
                <li
                  key={folder.id}
                  {...rowProps(folder.id, i)}
                  onContextMenu={(e) => openMenu(e, folderMenu(folder, actions))}
                  className={`flex select-none items-center ${
                    folder.id === draggedId ? 'relative z-10 cursor-grabbing bg-paper2 shadow-card' : 'hover:bg-paper'
                  }`}
                >
                  <button
                    onClick={() => onOpen(folder.id)}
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
                  <PinButton
                    pinned={folder.pinned}
                    onPin={(pinned) => actions.pinFolder(folder.id, pinned)}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>

    </div>
  );
}
