import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type Anchor = { x: number; y: number };

const WIDTH = 256;
const MARGIN = 8;

// A menu that appears only when asked for (long-press, right-click, a ⋯ button): a sheet from
// the bottom on a phone-width window, a small panel next to the pointer on a wide one.
export function Menu({
  at,
  title,
  onClose,
  children,
}: {
  at: Anchor;
  title?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const narrow = window.innerWidth < 640;
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: at.x, top: at.y });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
        onClick={(e) => e.stopPropagation()}
        className={
          narrow
            ? 'absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-edge bg-bar pb-[max(env(safe-area-inset-bottom),12px)] pt-2'
            : 'absolute max-h-[80vh] overflow-y-auto rounded-xl border border-edge bg-bar py-1.5'
        }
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
  danger,
  on,
}: {
  children: React.ReactNode;
  onClick: () => void;
  /** Small text on the right (a date, a shortcut, a state). */
  hint?: string;
  danger?: boolean;
  /** A toggle that is currently on: its hint shows in the accent. */
  on?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-[14px] hover:bg-field ${
        danger ? 'text-danger' : 'text-ink'
      }`}
    >
      <span className="truncate">{children}</span>
      {hint && <span className={`shrink-0 text-[12px] ${on ? 'text-accent' : 'text-ink4'}`}>{hint}</span>}
    </button>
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
  'min-w-0 flex-1 rounded-lg bg-field px-3 py-1.5 text-[14px] text-ink outline-none placeholder:text-ink4';
