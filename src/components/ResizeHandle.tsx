import { useRef, useState, type PointerEvent } from 'react';
import type { PaneWidth } from '../hooks/usePaneWidth';

const KEY_STEP = 16; // px per press of Left / Right

// The line at the right edge of a pane, to drag it wider or narrower. The pane must be the
// parent element and `relative`. A double click goes back to the initial width.
export function ResizeHandle({ pane, label, className = '' }: { pane: PaneWidth; label: string; className?: string }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // What is on screen: a small window can show the pane narrower than its stored width.
  const shown = (handle: HTMLElement) => handle.parentElement?.getBoundingClientRect().width ?? pane.min;

  function stop() {
    start.current = null;
    setDragging(false);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={pane.width ?? undefined}
      aria-valuemin={pane.min}
      aria-valuemax={pane.max}
      tabIndex={0}
      title="drag to resize, double-click to reset"
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width: shown(e.currentTarget) };
        setDragging(true);
      }}
      onPointerMove={(e) => {
        if (start.current) pane.resize(start.current.width + e.clientX - start.current.x);
      }}
      onPointerUp={stop}
      onLostPointerCapture={stop}
      onDoubleClick={pane.reset}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        pane.resize(shown(e.currentTarget) + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
      }}
      className={`group/handle absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none select-none outline-none ${className}`}
    >
      <div
        className={`mx-auto h-full w-0.5 transition-colors group-hover/handle:bg-amber/50 group-focus-visible/handle:bg-amber/50 ${
          dragging ? 'bg-amber/50' : ''
        }`}
      />
    </div>
  );
}
