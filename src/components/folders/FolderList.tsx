import type { Folder, Note, Task } from 'kaori-core';
import { ChevronIcon, PlusIcon, BookmarkIcon } from '../../assets/icons';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { CARD_TILTS } from '../../constants/cardTilts';

type Props = {
  folders: Folder[];
  notes: Note[];
  tasks: Task[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onReorder: (orderedIds: string[]) => void;
  onPin: (id: string, pinned: boolean) => void;
};

// Sorted by `order`, live-computed note/task counts (mirrors kaori-app's
// app/(tabs)/projects.tsx — folder.count/updated aren't relied on for display there
// either). Up/down buttons instead of drag-and-drop: no new dependency, works over the
// existing reorderFolders(orderedIds) action unchanged, keyboard-accessible for free.
export function FolderList({ folders, notes, tasks, onSelect, onNew, onReorder, onPin }: Props) {
  const sorted = [...folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  function counts(folderId: string): { notes: number; tasks: number } {
    return {
      notes: notes.filter((n) => n.folder === folderId && !n.archived).length,
      tasks: tasks.filter((t) => t.folder === folderId && !t.archived && !t.done).length,
    };
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= sorted.length) return;
    const next = [...sorted];
    [next[index], next[target]] = [next[target], next[index]];
    onReorder(next.map((f) => f.id));
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <p className="text-xs text-ink4">your folders</p>
        <h1 className="text-lg font-kalam font-bold">folders</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink4">no folders yet</p>
        ) : (
          <ul className="divide-y divide-line">
            {sorted.map((folder, i) => {
              const c = counts(folder.id);
              return (
                <li key={folder.id} className="flex items-center gap-2 px-6 py-3">
                  <div className="flex flex-col">
                    <button
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                      className="text-ink4 hover:text-ink disabled:opacity-20"
                      aria-label="move up"
                    >
                      <ChevronIcon size={12} className="-rotate-90" />
                    </button>
                    <button
                      disabled={i === sorted.length - 1}
                      onClick={() => move(i, 1)}
                      className="text-ink4 hover:text-ink disabled:opacity-20"
                      aria-label="move down"
                    >
                      <ChevronIcon size={12} className="rotate-90" />
                    </button>
                  </div>
                  <button
                    onClick={() => onSelect(folder.id)}
                    style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-paper"
                  >
                    <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: folder.color }} />
                    <span className="flex-1 truncate text-sm text-ink">{folder.name}</span>
                    <span className="text-xs text-ink4">
                      {c.notes} notes · {c.tasks} tasks
                    </span>
                  </button>
                  <button
                    onClick={() => onPin(folder.id, !folder.pinned)}
                    aria-label={folder.pinned ? 'unpin' : 'pin'}
                    className={`flex shrink-0 items-center pl-1 transition-colors active:opacity-70 ${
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
