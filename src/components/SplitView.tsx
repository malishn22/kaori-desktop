import { useRef, type CSSProperties, type ReactNode } from 'react';
import { usePaneWidth } from '../hooks/usePaneWidth';
import { isTyping, shortcutLabel, useShortcuts } from '../hooks/useShortcuts';
import { ResizeHandle } from './ResizeHandle';

type Props = {
  list: ReactNode;
  /** The open entry, or null. */
  detail: ReactNode | null;
};

// The list with the open entry next to it. A window under 900px shows one of them at a time.
// The list can be resized, but always leaves the entry 340px.
// Rows take part in Up / Down through the `data-entry` attribute on their main button.
export function SplitView({ list, detail }: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const pane = usePaneWidth('list', { initial: 360, min: 240, max: 640 });

  function step(by: 1 | -1, target: EventTarget | null): void | false {
    if (isTyping(target)) return false;
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-entry]') ?? [])];
    const current = rows.findIndex((row) => row.getAttribute('aria-current') === 'true');
    const next = current === -1 ? (by === 1 ? 0 : rows.length - 1) : current + by;
    const row = rows[next];
    if (!row) return;
    row.click();
    row.focus();
    row.scrollIntoView({ block: 'nearest' });
  }

  useShortcuts({ arrowdown: (e) => step(1, e.target), arrowup: (e) => step(-1, e.target) });

  return (
    <div className="flex h-full">
      <div
        ref={listRef}
        style={{ '--list-width': `${pane.width}px` } as CSSProperties}
        className={`relative w-full shrink-0 border-line min-[900px]:block min-[900px]:w-[min(var(--list-width),calc(100%-340px))] min-[900px]:border-r ${
          detail ? 'hidden' : ''
        }`}
      >
        {list}
        <ResizeHandle pane={pane} label="width of the list" className="hidden min-[900px]:block" />
      </div>
      <div className={`min-w-0 flex-1 min-[900px]:block ${detail ? '' : 'hidden'}`}>
        {detail ?? (
          <div className="flex h-full items-center justify-center bg-bg px-6 text-center text-sm text-ink4">
            pick something from the list, or press {shortcutLabel('N')} for a new one
          </div>
        )}
      </div>
    </div>
  );
}
