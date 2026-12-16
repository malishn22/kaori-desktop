import type { Folder, Task } from 'kaori-core';
import { CheckIcon } from '../../assets/icons';
import { useContextMenu } from '../ContextMenu';
import { useFolderDrop } from '../FolderDrop';
import { FolderTag } from '../FolderTag';
import { KindSymbol } from '../KindSymbol';
import { PinButton } from '../PinButton';
import { PreviewText } from '../PreviewText';
import { taskMenu, type EntryActions } from '../entryMenus';
import { rowStyle } from '../rowStyle';

type Props = {
  task: Task;
  folders: Folder[];
  actions: EntryActions;
  selected: boolean;
  onSelect: () => void;
  /** Left out on the folder's own page. */
  showFolder?: boolean;
};

export function TaskRow({ task, folders, actions, selected, onSelect, showFolder = true }: Props) {
  const openMenu = useContextMenu();
  const drop = useFolderDrop();
  const folder = showFolder ? folders.find((f) => f.id === task.folder) : undefined;

  return (
    <li
      onPointerDown={(e) =>
        drop.start(e, {
          kind: 'action',
          text: task.title,
          folder: task.folder,
          onDrop: (folder) => actions.updateTask(task.id, { folder }),
        })
      }
      onContextMenu={(e) => openMenu(e, taskMenu(task, folders, actions))}
      className={`flex items-center ${rowStyle(selected)}`}
    >
      <button
        data-entry
        aria-current={selected}
        onClick={onSelect}
        className="flex min-w-0 flex-1 gap-3 py-3 pl-6 pr-2 text-left outline-none focus-visible:bg-paper2"
      >
        <span className="mt-[3px]">
          <KindSymbol kind="action" />
        </span>
        <div className="min-w-0 flex-1">
          {task.title.trim() ? (
            <PreviewText text={task.title} links={task.links} className="text-sm text-ink" />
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
        type="button"
        onClick={() => actions.toggleTask(task)}
        aria-label="mark done"
        title="mark done"
        className="group flex shrink-0 items-center self-stretch px-1.5"
      >
        <span className="flex size-[18px] items-center justify-center rounded-full border-[1.5px] border-line2 text-transparent transition-colors group-hover:border-amber group-hover:text-amber">
          <CheckIcon size={10} className="stroke-[2.5]" />
        </span>
      </button>
      <PinButton pinned={task.pinned} onPin={(pinned) => actions.pinTask(task.id, pinned)} />
    </li>
  );
}
