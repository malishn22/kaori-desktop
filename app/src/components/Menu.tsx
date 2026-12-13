import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBack } from '../back';

export type Anchor = { x: number; y: number };

const WIDTH = 256;
const MARGIN = 8;

// A menu that appears only when asked for (long-press, right-click, a ⋯ button): a sheet from
// the bottom on a phone-width window, a small panel next to the pointer on a wide one.
export function Menu({
  at,
  title,
  onClose,
  focusFirst,
  children,
}: {
  at: Anchor;
  title?: string;
  onClose: () => void;
  /** Focus the current option (or the first item) on open, for keyboard use. */
  focusFirst?: boolean;
  children: React.ReactNode;
}) {
  const narrow = window.innerWidth < 640;
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: at.x, top: at.y });
  useBack(true, onClose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!focusFirst) return;
    const items = panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    const on = panel.current?.querySelector<HTMLElement>('[role="menuitem"][data-on]');
    (on ?? items?.[0])?.focus();
  }, [focusFirst]);

  // ↑/↓ move between items.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    if (!items.length) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[i < 0 ? 0 : next].focus();
  };

  // Keep the panel on screen once its height is known.
  useLayoutEffect(() => {
    if (narrow || !panel.current) return;
    const h = panel.current.offsetHeight;
    setPos({
      left: Math.max(MARGIN, Math.min(at.x, window.innerWidth - WIDTH - MARGIN)),
      top: Math.max(MARGIN, Math.min(at.y, window.innerHeight - h - MARGIN)),
    });
  }, [at, narrow, children]);

  return createPortal(
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div className={`absolute inset-0 ${narrow ? 'bg-black/50' : ''}`} />
      <div
        ref={panel}
        role="menu"
        onKeyDown={onKeyDown}
        onClick={(e) => e.stopPropagation()}
        // A long-press opens this under a finger still held down; Android's own long-press
        // (select text) then lands here. No selecting or callout on the menu's text — form
        // fields in it (rename, dates) keep theirs.
        onContextMenu={(e) => {
          if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
            e.preventDefault();
          }
        }}
        className={`no-callout ${
          narrow
            ? 'absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-edge bg-bar pb-[max(var(--safe-bottom),12px)] pt-2'
            : 'absolute max-h-[80vh] overflow-y-auto rounded-xl border border-edge bg-bar py-1.5'
        }`}
        style={narrow ? undefined : { left: pos.left, top: pos.top, width: WIDTH }}
      >
        {narrow && <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-edge" />}
        {title && <p className="truncate px-4 pb-2 pt-1 text-[13px] text-ink3">{title}</p>}
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function MenuItem({
  children,
  onClick,
  hint,
  keys,
  danger,
  on,
}: {
  children: React.ReactNode;
  onClick: () => void;
  /** Small text on the right (a date, a state). */
  hint?: string;
  /** A keyboard shortcut, shown on the right only where there is a mouse (not on a phone). */
  keys?: string;
  danger?: boolean;
  /** A toggle that is currently on: its hint shows in the accent. */
  on?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      data-on={on ? '' : undefined}
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[14px] outline-none pointer-coarse:py-3 pointer-coarse:text-[15px] hover:bg-field focus-visible:bg-field ${
        danger ? 'text-danger' : 'text-ink'
      }`}
    >
      <span className="truncate">{children}</span>
      {hint && <span className={`shrink-0 text-[12px] ${on ? 'text-accent' : 'text-ink4'}`}>{hint}</span>}
      {keys && !hint && <span className="shrink-0 text-[12px] text-ink4 pointer-coarse:hidden">{keys}</span>}
    </button>
  );
}

/** A part of a menu that opens in place (a picker): scrolled into view when it appears, so on
 * a phone's sheet it doesn't open below the fold. */
export function Reveal({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Braces matter: since Chromium 150 scrollIntoView returns a Promise (the DOM types still say
  // void), and React would call whatever an effect returns as its cleanup when the menu closes.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  // The sheet runs behind the phone's navigation buttons: stop scrolling clear of them.
  return (
    <div ref={ref} className={className} style={{ scrollMarginBottom: 'max(var(--safe-bottom), 12px)' }}>
      {children}
    </div>
  );
}

export function MenuDivider() {
  return <div className="my-1.5 h-px bg-line" />;
}

/** An inline input row inside a menu (a date, a month, a name). */
export function MenuField({ children }: { children: React.ReactNode }) {
  return <div className="flex items-center gap-2 px-4 py-2">{children}</div>;
}

export const fieldClass =
  'min-w-0 flex-1 rounded-lg bg-field px-3 py-1.5 text-[14px] text-ink outline-none placeholder:text-ink4 pointer-coarse:py-2.5 pointer-coarse:text-[16px]';
