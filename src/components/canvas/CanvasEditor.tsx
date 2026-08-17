import { useEffect, useRef, useState } from 'react';
import type { Canvas } from 'kaori-core';
import { CanvasSurface } from './CanvasSurface';
import type { CanvasSurfaceHandle } from './CanvasSurface';
import { CanvasToolbar } from './CanvasToolbar';
import { DetailMenu } from '../DetailMenu';
import { ChevronIcon } from '../../assets/icons';
import { useCanvasScene } from '../../hooks/useCanvasScene';

type Props = {
  canvas: Canvas;
  onBack: () => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
  onSceneSaved: (id: string) => void;
};

// Same header chrome as NoteDetail/TaskDetail (back button left, menu right, border-b),
// but no bottom save bar: the scene autosaves on a debounce, so an explicit save button
// would be a lie about when the work is safe.
export function CanvasEditor({
  canvas,
  onBack,
  onRename,
  onDelete,
  onPin,
  onArchive,
  onSceneSaved,
}: Props) {
  const { state, dispatch, loaded, saveError } = useCanvasScene(canvas.id, onSceneSaved);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [title, setTitle] = useState(canvas.title);
  // The toolbar's image button lives outside the surface but the file input lives inside
  // it, so the surface hands back the one action the toolbar needs to trigger.
  const surfaceRef = useRef<CanvasSurfaceHandle | null>(null);

  useEffect(() => setTitle(canvas.title), [canvas.id, canvas.title]);

  // The toolbar's zoom buttons need a focal point, and "fit to content" (later) needs
  // the viewport extent — neither is derivable from the scene alone.
  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function commitTitle() {
    const next = title.trim() || 'untitled';
    setTitle(next);
    if (next !== canvas.title) void onRename(canvas.id, next);
  }

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
        <button
          onClick={onBack}
          aria-label="back"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          aria-label="canvas title"
          className="min-w-0 flex-1 bg-transparent font-kalam text-base font-bold text-ink outline-none placeholder:text-ink4"
          placeholder="untitled"
        />
        <div className="flex shrink-0 items-center gap-2">
          {/* Surfaced, not logged: a dropped scene write loses the drawing itself, and
              nothing else on screen would show it happened. */}
          {saveError && <span className="text-xs text-ink3">unsaved — {saveError}</span>}
          <DetailMenu
            items={[
              { label: canvas.pinned ? 'unpin' : 'pin', onClick: () => onPin(canvas.id, !canvas.pinned) },
              {
                label: canvas.archived ? 'unarchive' : 'archive',
                onClick: () => onArchive(canvas.id, !canvas.archived),
              },
              {
                label: 'delete',
                confirmLabel: 'tap again to confirm',
                onClick: () => onDelete(canvas.id),
              },
            ]}
          />
        </div>
      </header>

      <div
        ref={containerRef}
        className="relative flex-1 overflow-hidden"
        style={{ overscrollBehavior: 'none' }}
      >
        {loaded && (
          <>
            <CanvasSurface state={state} dispatch={dispatch} handleRef={surfaceRef} />
            <CanvasToolbar
              state={state}
              dispatch={dispatch}
              size={size}
              onPickImage={() => surfaceRef.current?.pickImage()}
            />
          </>
        )}
      </div>
    </div>
  );
}
