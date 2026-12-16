import type { CSSProperties, ReactNode } from 'react';
import { useEntryState } from '../hooks/useEntryState';
import { usePaneWidth } from '../hooks/usePaneWidth';
import { isTyping, useShortcuts } from '../hooks/useShortcuts';
import { ResizeHandle } from './ResizeHandle';
import { Underline } from './Underline';

type Props = {
  title: string;
  /** In front of the title, e.g. a folder's icon. */
  icon?: ReactNode;
  /** At the end of the header. */
  menu?: ReactNode;
  left: ReactNode;
  right: ReactNode;
};

// A page with two columns that scroll on their own. A window under 900px stacks them instead.
// Up / Down go through the entries of both, which are the elements with `data-entry`.
export function Page({ title, icon, menu, left, right }: Props) {
  const pane = usePaneWidth('columns', { initial: null, min: 260, max: 2000 });
  const { editing, selected, clear } = useEntryState();

  function step(by: 1 | -1, e: KeyboardEvent): void | false {
    if (isTyping(e.target) || editing) return false;
    const rows = [...document.querySelectorAll<HTMLElement>('[data-entry]')];
    const current = rows.findIndex((row) => row.contains(document.activeElement));
    const next = rows[current === -1 ? (by === 1 ? 0 : rows.length - 1) : current + by];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  }

  useShortcuts({
    arrowdown: (e) => step(1, e),
    arrowup: (e) => step(-1, e),
    escape: () => (selected.size > 0 ? clear() : false),
  });

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex h-[70px] shrink-0 items-center gap-3 border-b border-line px-6">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 font-kalam text-lg font-bold">
            {icon}
            <span className="truncate">{title}</span>
          </h1>
          <Underline width={40} className="mt-1 text-amber" />
        </div>
        {menu}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto min-[900px]:flex min-[900px]:overflow-hidden">
        <div
          style={{ '--column': pane.width === null ? '50%' : `${pane.width}px` } as CSSProperties}
          className="relative border-line min-[900px]:w-[min(var(--column),calc(100%-260px))] min-[900px]:shrink-0 min-[900px]:border-r"
        >
          {left}
          <ResizeHandle pane={pane} label="width of the left column" className="hidden min-[900px]:block" />
        </div>
        <div className="min-w-0 min-[900px]:flex-1">{right}</div>
      </div>
    </div>
  );
}

type ColumnProps = {
  title: string;
  /** Next to the title, e.g. a filter. */
  extra?: ReactNode;
  /** The line to add an entry. */
  add?: ReactNode;
  empty: string;
  children: ReactNode[];
};

export function Column({ title, extra, add, empty, children }: ColumnProps) {
  return (
    <section className="flex flex-col min-[900px]:h-full">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-line px-6">
        <h2 className="font-kalam text-sm font-bold text-ink2">{title}</h2>
        {extra}
      </div>
      {add}
      <ul className="min-h-0 flex-1 divide-y divide-line pb-10 min-[900px]:overflow-y-auto min-[900px]:pb-24">
        {children.length > 0 ? children : <li className="px-6 py-4 text-sm text-ink4">{empty}</li>}
      </ul>
    </section>
  );
}
