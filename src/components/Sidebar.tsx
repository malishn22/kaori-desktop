import { useRef, useState, type ReactNode } from 'react';
import type { Folder } from 'kaori-core';
import {
  ArchiveIcon,
  CircleIcon,
  DotLineIcon,
  FolderIcon,
  PlusIcon,
  RoutineIcon,
  SettingsIcon,
} from '../assets/icons';
import { FOLDER_COLORS } from '../constants/folderColors';
import { useDragReorder } from '../hooks/useDragReorder';
import { usePaneWidth } from '../hooks/usePaneWidth';
import { shortcutLabel } from '../hooks/useShortcuts';
import { useContextMenu } from './ContextMenu';
import { useFolderDrop } from './FolderDrop';
import { ResizeHandle } from './ResizeHandle';
import { folderMenu, type EntryActions } from './entryMenus';

type FixedPage = 'everything' | 'unsorted' | 'routines' | 'archive' | 'settings';
export type Place = { page: FixedPage } | { page: 'folder'; id: string };

type Props = {
  place: Place;
  onGo: (place: Place) => void;
  folders: Folder[];
  counts: { everything: number; unsorted: number; routines: number; folder: Record<string, number> };
  actions: EntryActions;
  onAddFolder: (name: string, color: string) => Promise<void>;
  onReorder: (orderedIds: string[]) => Promise<void>;
};

const color = (active: boolean) => (active ? 'text-amber' : 'text-ink3 hover:text-ink');
const OVER = 'bg-amber/15 text-ink';

// Where you are: all entries, the ones without a folder, routines, and each folder. Folders are
// added, ordered and changed here, and entries can be dropped on them.
export function Sidebar({ place, onGo, folders, counts, actions, onAddFolder, onReorder }: Props) {
  const openMenu = useContextMenu();
  const drop = useFolderDrop();
  const pane = usePaneWidth('sidebar', { initial: 208, min: 160, max: 340 });
  const listRef = useRef<HTMLUListElement>(null);
  const [adding, setAdding] = useState(false);
  const { ids, draggedId, rowProps } = useDragReorder(
    folders.map((f) => f.id),
    listRef,
    onReorder,
  );

  const item = (page: FixedPage, icon: ReactNode, count?: number, key?: string) => (
    <button
      type="button"
      onClick={() => onGo({ page })}
      title={key && shortcutLabel(key)}
      data-folder-drop={page === 'unsorted' ? '' : undefined}
      className={`flex w-full items-center gap-3 px-5 py-2 text-left text-sm ${
        page === 'unsorted' && drop.overId === '' ? OVER : color(place.page === page)
      }`}
    >
      <span className="flex w-[18px] shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{page}</span>
      <Count value={count} />
    </button>
  );

  return (
    <nav
      style={{ width: pane.width ?? undefined }}
      className="relative flex h-screen max-w-[40vw] shrink-0 select-none flex-col border-r border-line bg-paper"
    >
      <div className="pt-4">
        {item('everything', <DotLineIcon size={18} />, counts.everything, '1')}
        {item('unsorted', <CircleIcon size={17} />, counts.unsorted, '2')}
        {item('routines', <RoutineIcon size={17} />, counts.routines, '3')}
      </div>

      <div className="mt-4 flex items-center justify-between pb-1 pl-5 pr-3">
        <h2 className="font-kalam text-sm font-bold text-ink3">folders</h2>
        <button
          type="button"
          aria-label="new folder"
          title="new folder"
          onClick={() => setAdding(true)}
          className="flex size-7 items-center justify-center rounded-lg text-ink3 hover:bg-paper2 hover:text-amber"
        >
          <PlusIcon size={15} />
        </button>
      </div>
      {adding && (
        <NewFolder
          color={FOLDER_COLORS[folders.length % FOLDER_COLORS.length]}
          onAdd={onAddFolder}
          onClose={() => setAdding(false)}
        />
      )}
      <ul ref={listRef} data-folder-list className="min-h-0 flex-1 overflow-y-auto pb-2">
        {ids.map((id, i) => {
          const folder = folders.find((f) => f.id === id);
          if (!folder) return null;
          const active = place.page === 'folder' && place.id === id;
          return (
            <li
              key={id}
              {...rowProps(id, i)}
              onContextMenu={(e) => openMenu(e, folderMenu(folder, actions))}
              className={id === draggedId ? 'relative z-10 bg-paper2 shadow-card' : ''}
            >
              <button
                type="button"
                data-folder-drop={id}
                onClick={() => onGo({ page: 'folder', id })}
                title={drop.dragging || draggedId ? undefined : folder.name}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                className={`flex w-full items-center gap-3 px-5 py-1.5 text-left text-sm ${
                  drop.overId === id ? OVER : color(active)
                }`}
              >
                <span className="flex w-[18px] shrink-0 justify-center" style={{ color: folder.color }}>
                  <FolderIcon size={15} className="stroke-2" />
                </span>
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                <Count value={counts.folder[id]} />
              </button>
            </li>
          );
        })}
        {folders.length === 0 && !adding && <li className="px-5 py-1 text-xs text-ink4">none yet</li>}
      </ul>

      <div className="border-t border-line py-2">
        {item('archive', <ArchiveIcon size={17} />)}
        {item('settings', <SettingsIcon size={17} />)}
      </div>
      <ResizeHandle pane={pane} label="width of the sidebar" />
    </nav>
  );
}

function Count({ value }: { value?: number }) {
  return value ? <span className="shrink-0 text-xs text-ink4">{value}</span> : null;
}

type NewFolderProps = { color: string; onAdd: (name: string, color: string) => Promise<void>; onClose: () => void };

// Enter, or a click somewhere else, adds the folder. Its color can be changed with a right click.
function NewFolder({ color, onAdd, onClose }: NewFolderProps) {
  const [name, setName] = useState('');
  const done = useRef(false); // Enter and Escape take the field away, which can be a blur too

  function finish(add: boolean) {
    if (done.current) return;
    done.current = true;
    onClose();
    if (add && name.trim()) void onAdd(name.trim(), color);
  }

  return (
    <div className="flex items-center gap-3 px-5 py-1">
      <span className="flex w-[18px] shrink-0 justify-center" style={{ color }}>
        <FolderIcon size={15} className="stroke-2" />
      </span>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return;
          e.preventDefault();
          finish(e.key === 'Enter');
        }}
        placeholder="folder name"
        aria-label="folder name"
        className="min-w-0 flex-1 border-b border-amber/50 bg-transparent py-0.5 text-sm text-ink outline-none placeholder:text-ink4"
      />
    </div>
  );
}
