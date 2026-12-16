import { useEffect, useRef, useState } from 'react';
import type { Folder } from 'kaori-core';
import { FolderChoice } from './FolderChoice';
import { Popover } from './Popover';

type Props = {
  count: number;
  folders: Folder[];
  /** Left out where entries can't be moved: routines and the archive. */
  onMove?: (folder: string | null) => void;
  /** Left out in the archive. */
  onArchive?: () => void;
  /** Only in the archive. */
  onRestore?: () => void;
  onDelete: () => void;
  onClear: () => void;
};

const BUTTON = 'rounded-xl px-3 py-1.5 hover:bg-paper hover:text-ink';

// What can be done with the selected entries, at the bottom of the window. Centered without a
// transform, which would move the popover in it.
export function SelectionBar({ count, folders, onMove, onArchive, onRestore, onDelete, onClear }: Props) {
  const [moving, setMoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const moveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setConfirming(false), [count]);

  return (
    <div
      role="toolbar"
      aria-label="selected entries"
      className="fixed inset-x-0 bottom-6 z-20 mx-auto flex w-fit items-center gap-1 whitespace-nowrap rounded-2xl border border-line2 bg-paper2 py-1.5 pl-4 pr-1.5 text-sm text-ink2 shadow-popup"
    >
      <span className="pr-2 text-amber">{count} selected</span>
      {onMove && (
        <button ref={moveRef} type="button" onClick={() => setMoving(!moving)} className={BUTTON}>
          move
        </button>
      )}
      {onArchive && (
        <button type="button" onClick={onArchive} className={BUTTON}>
          archive
        </button>
      )}
      {onRestore && (
        <button type="button" onClick={onRestore} className={BUTTON}>
          restore
        </button>
      )}
      <button
        type="button"
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
        className={BUTTON}
        style={confirming ? { color: '#c97060' } : undefined}
      >
        {confirming ? 'click again to confirm' : 'delete'}
      </button>
      <button type="button" onClick={onClear} aria-label="clear selection" title="Esc" className={BUTTON}>
        ×
      </button>
      {onMove && moving && (
        <Popover anchor={moveRef} onClose={() => setMoving(false)} className="w-56 p-2">
          <FolderChoice
            folders={folders}
            onChoose={(folder) => {
              setMoving(false);
              onMove(folder);
            }}
          />
        </Popover>
      )}
    </div>
  );
}
