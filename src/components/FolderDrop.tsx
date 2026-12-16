import { createContext, useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { EntryKind } from 'kaori-core';
import { useHoldSync } from '../hooks/useSync';
import { KindSymbol } from './KindSymbol';

const START_DISTANCE = 5; // px of movement that make it a drag instead of a click
const SCROLL_EDGE = 32; // px from the top or bottom of the folders where they start to scroll
const SCROLL_SPEED = 6; // px per frame

export type DraggedEntry = {
  kind: EntryKind;
  text: string;
  /** How many entries are dragged, this one included. */
  count: number;
  onDrop: (folder: string | null) => void;
};

type Drag = { entry: DraggedEntry; x: number; y: number; overId: string | null };
type Value = {
  start: (e: PointerEvent, entry: DraggedEntry) => void;
  dragging: boolean;
  /** The folder the entry would go to if it were let go now; '' takes it out of its folder. */
  overId: string | null;
};

const FolderDropContext = createContext<Value>({ start: () => {}, dragging: false, overId: null });

// Dragging an entry from a list onto a folder in the sidebar. Rows call `start` on pointer down; a
// folder is an element with `data-folder-drop`, in a scrolling one with `data-folder-list`.
export const useFolderDrop = () => useContext(FolderDropContext);

export function FolderDropProvider({ children }: { children: ReactNode }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useHoldSync(drag !== null);
  useEffect(() => () => stopRef.current?.(), []);

  function start(e: PointerEvent, entry: DraggedEntry) {
    // Touch scrolls the list. The buttons in a row are only buttons.
    if (e.button !== 0 || e.pointerType === 'touch' || stopRef.current) return;
    if ((e.target as HTMLElement).closest('button')) return;

    const { pointerId, clientX: startX, clientY: startY } = e;
    let x = startX;
    let y = startY;
    let frame = 0;

    const folderHere = () =>
      document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-folder-drop]')?.dataset.folderDrop ?? null;

    const update = () => setDrag({ entry, x, y, overId: folderHere() });

    const scroll = () => {
      const list = document.querySelector('[data-folder-list]');
      const box = list?.getBoundingClientRect();
      if (list && box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        const before = list.scrollTop;
        if (y < box.top + SCROLL_EDGE) list.scrollTop -= SCROLL_SPEED;
        else if (y > box.bottom - SCROLL_EDGE) list.scrollTop += SCROLL_SPEED;
        if (list.scrollTop !== before) update();
      }
      frame = requestAnimationFrame(scroll);
    };

    const onMove = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      x = event.clientX;
      y = event.clientY;
      if (!frame) {
        if (Math.hypot(x - startX, y - startY) < START_DISTANCE) return;
        frame = requestAnimationFrame(scroll);
      }
      update();
    };

    const stop = () => {
      stopRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
      window.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(frame);
      setDrag(null);
    };

    const onUp = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const folderId = frame ? folderHere() : null;
      if (frame) ignoreNextClick();
      stop();
      if (folderId !== null) entry.onDrop(folderId || null);
    };

    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !frame) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      stop();
      // The button is still down; letting go of it must not open the row.
      window.addEventListener('pointerup', ignoreNextClick, { once: true });
    };

    stopRef.current = stop;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    window.addEventListener('keydown', onKey, true);
  }

  return (
    <FolderDropContext.Provider value={{ start, dragging: drag !== null, overId: drag?.overId ?? null }}>
      {children}
      {drag && (
        <>
          {/* One cursor over everything while dragging. */}
          <style>{'* { cursor: grabbing !important; user-select: none !important; }'}</style>
          <div
            className="pointer-events-none fixed z-40 flex max-w-[240px] items-center gap-2 rounded-xl border border-line2 bg-paper2 px-3 py-2 text-sm text-ink shadow-popup"
            style={{ left: drag.x + 12, top: drag.y + 8 }}
          >
            <KindSymbol kind={drag.entry.kind} />
            <span className="truncate">{drag.entry.text.trim().split('\n')[0] || 'empty'}</span>
            {drag.entry.count > 1 && <span className="shrink-0 text-amber">+{drag.entry.count - 1}</span>}
          </div>
        </>
      )}
    </FolderDropContext.Provider>
  );
}

// The browser sends a click right after the button is let go.
function ignoreNextClick() {
  const ignore = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', ignore, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', ignore, true));
}
