import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { BookmarkIcon, MoreIcon } from '../assets/icons';
import { useEntryState } from '../hooks/useEntryState';
import { useContextMenu } from './ContextMenu';
import { useFolderDrop, type DraggedEntry } from './FolderDrop';
import type { MenuItem } from './MenuItems';

type Props = {
  id: string;
  /** In front of the text: the entry's symbol, or a check circle. */
  bullet: ReactNode;
  /** The text. */
  children: ReactNode;
  /** The small line under the text. */
  meta?: ReactNode;
  menu: MenuItem[];
  pinned?: boolean;
  onPin?: (pinned: boolean) => void;
  /** At the end of the row, always visible. */
  end?: ReactNode;
  /** Can be dragged onto a folder. */
  dragged?: DraggedEntry;
  /** Not to be edited, as in the archive. */
  readOnly?: boolean;
  dimmed?: boolean;
  onSpace?: () => void;
  onDelete?: () => void;
};

const BUTTON =
  'flex h-[22px] w-6 items-center justify-center text-ink4 transition-opacity hover:text-amber focus-visible:opacity-100';

// An entry on a page. A click edits it there; with Ctrl or Shift it selects.
export function EntryRow({
  id,
  bullet,
  children,
  meta,
  menu,
  pinned = false,
  onPin,
  end,
  dragged,
  readOnly = false,
  dimmed = false,
  onSpace,
  onDelete,
}: Props) {
  const ref = useRef<HTMLLIElement>(null);
  const { edit, takeFocus, selected, toggle, selectTo } = useEntryState();
  const openMenu = useContextMenu();
  const drop = useFolderDrop();
  const isSelected = selected.has(id);

  useEffect(() => {
    if (takeFocus(id)) ref.current?.focus();
  }, [id, takeFocus]);

  function handleClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    if (e.shiftKey) selectTo(id);
    else if (e.ctrlKey || e.metaKey) toggle(id);
    else if (!readOnly) {
      const line = target.closest<HTMLElement>('[data-line]');
      edit(id, line ? Number(line.dataset.line) : null);
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' && !readOnly) edit(id);
    else if (e.key === ' ' && onSpace) onSpace();
    else if (e.key === 'Delete' && onDelete) onDelete();
    else return;
    e.preventDefault();
  }

  return (
    <li
      ref={ref}
      data-entry={id}
      tabIndex={0}
      data-selected={isSelected}
      onPointerDown={dragged && ((e) => drop.start(e, dragged))}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => openMenu(e, menu)}
      className={`group relative flex select-none gap-3 px-6 py-3 outline-none ${readOnly ? '' : 'cursor-text'} ${
        isSelected
          ? 'bg-amber/10 shadow-[inset_2px_0_0_var(--color-amber)]'
          : 'hover:bg-paper/60 focus-visible:bg-paper'
      }`}
    >
      <div className={`flex min-w-0 flex-1 gap-3 ${dimmed ? 'opacity-50' : ''}`}>
        <span className="flex h-[22px] w-4 shrink-0 items-center justify-center">{bullet}</span>
        <div className="min-w-0 flex-1">
          {children}
          {meta && <div className="mt-0.5 flex min-w-0 items-center gap-1 text-xs leading-5 text-ink4">{meta}</div>}
        </div>
      </div>
      <div className="flex shrink-0 cursor-default items-start">
        <button
          type="button"
          aria-label="more options"
          title="more"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            openMenu({ clientX: box.left, clientY: box.bottom, preventDefault: () => {} }, menu);
          }}
          className={`${BUTTON} opacity-0 group-hover:opacity-100`}
        >
          <MoreIcon size={16} />
        </button>
        {onPin && (
          <button
            type="button"
            aria-label={pinned ? 'unpin' : 'pin'}
            title={pinned ? 'unpin' : 'pin'}
            onClick={() => onPin(!pinned)}
            className={`${BUTTON} ${pinned ? 'text-amber' : 'opacity-0 group-hover:opacity-100'}`}
          >
            <BookmarkIcon size={14} filled={pinned} />
          </button>
        )}
        {end}
      </div>
    </li>
  );
}
