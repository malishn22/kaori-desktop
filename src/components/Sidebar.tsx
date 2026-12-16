import type { ComponentType } from 'react';
import type { Folder } from 'kaori-core';
import { CircleIcon, TaskIcon, RoutineIcon, FolderIcon, SettingsIcon } from '../assets/icons';
import { shortcutLabel } from '../hooks/useShortcuts';
import { usePaneWidth } from '../hooks/usePaneWidth';
import { useContextMenu } from './ContextMenu';
import { useFolderDrop } from './FolderDrop';
import { ResizeHandle } from './ResizeHandle';
import { folderMenu, type EntryActions } from './entryMenus';

export type Section = 'notes' | 'tasks' | 'routines' | 'folders' | 'settings';

type Props = {
  current: Section;
  /** The folder whose page is open. */
  folderId: string | null;
  folders: Folder[];
  actions: EntryActions;
  onSelect: (section: Section, folderId?: string) => void;
};

const ITEMS: { key: Section; label: string; Icon: ComponentType<{ size?: number; className?: string }> }[] = [
  { key: 'notes', label: 'notes', Icon: CircleIcon },
  { key: 'tasks', label: 'actions', Icon: TaskIcon },
  { key: 'routines', label: 'routines', Icon: RoutineIcon },
  { key: 'folders', label: 'folders', Icon: FolderIcon },
];

/** In the order of Ctrl+1 to Ctrl+4. */
export const SECTIONS = ITEMS.map((item) => item.key);

// The sections, then the folders, and settings at the bottom. Only the folders scroll.
export function Sidebar({ current, folderId, folders, actions, onSelect }: Props) {
  const openMenu = useContextMenu();
  const drop = useFolderDrop();
  const pane = usePaneWidth('sidebar', { initial: 192, min: 144, max: 320 });
  const color = (active: boolean) => (active ? 'text-amber' : 'text-ink3 hover:text-ink');

  return (
    <nav
      style={{ width: pane.width }}
      className="relative flex h-screen max-w-[40vw] shrink-0 flex-col border-r border-line bg-paper"
    >
      <ul className="pb-2 pt-4">
        {ITEMS.map(({ key, label, Icon }, i) => (
          <li key={key}>
            <button
              onClick={() => onSelect(key)}
              title={shortcutLabel(String(i + 1))}
              className={`flex w-full items-center gap-3 px-5 py-2.5 text-sm ${color(key === current && !folderId)}`}
            >
              <Icon size={18} />
              {label}
            </button>
          </li>
        ))}
      </ul>
      <ul data-folder-list className="min-h-0 flex-1 overflow-y-auto border-t border-line py-2">
        {folders.map((folder) => (
          <li key={folder.id}>
            <button
              onClick={() => onSelect('folders', folder.id)}
              onContextMenu={(e) => openMenu(e, folderMenu(folder, actions))}
              title={drop.dragging ? undefined : folder.name}
              data-folder-drop={folder.id}
              className={`flex w-full items-center gap-3 px-5 py-1.5 text-left text-[13px] ${
                drop.overId === folder.id ? 'bg-amber/15 text-ink' : color(folder.id === folderId)
              }`}
            >
              <span className="flex w-[18px] shrink-0 justify-center" style={{ color: folder.color }}>
                <FolderIcon size={14} className="stroke-2" />
              </span>
              <span className="truncate">{folder.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        onClick={() => onSelect('settings')}
        className={`flex items-center gap-3 border-t border-line px-5 py-4 text-sm ${color(current === 'settings')}`}
      >
        <SettingsIcon size={18} />
        settings
      </button>
      <ResizeHandle pane={pane} label="width of the sidebar" />
    </nav>
  );
}
