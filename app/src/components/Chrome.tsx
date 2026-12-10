import { useState } from 'react';

// Layout pieces every page shares.

/** `‹ Title ›` with one small line under it. Tapping the title jumps back (to today, …). */
export function PageHeader({
  title,
  subtitle,
  subtitleAccent,
  onTitle,
  onPrev,
  onNext,
  right,
}: {
  title: React.ReactNode;
  subtitle?: string | null;
  /** Show the subtitle in the accent (used for "Today"). */
  subtitleAccent?: boolean;
  onTitle?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** Right-hand control when there is no "next" (a ⋯, settings). */
  right?: React.ReactNode;
}) {
  const nav =
    'flex size-8 items-center justify-center rounded-full text-[18px] text-ink4 hover:text-ink2';
  return (
    <header
      className="border-b border-line px-3 pb-2.5"
      style={{ paddingTop: 'max(14px, calc(var(--safe-top) + 6px))' }}
    >
      <div className="column flex items-center gap-2">
        {onPrev ? (
          <button type="button" aria-label="previous" onClick={onPrev} className={nav}>
            ‹
          </button>
        ) : (
          <span className="size-8" />
        )}
        <button
          type="button"
          onClick={onTitle}
          disabled={!onTitle}
          className="min-w-0 flex-1 text-center disabled:cursor-default"
        >
          <span className="block truncate text-[15px] font-medium text-ink xl:text-[16px]">{title}</span>
          {subtitle && (
            <span className={`block text-[11px] ${subtitleAccent ? 'text-accent' : 'text-ink4'}`}>
              {subtitle}
            </span>
          )}
        </button>
        {onNext ? (
          <button type="button" aria-label="next" onClick={onNext} className={nav}>
            ›
          </button>
        ) : (
          (right ?? <span className="size-8" />)
        )}
      </div>
    </header>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="px-1 pb-1 pt-3 text-[12px] text-ink3 xl:text-[13px]">{children}</h2>;
}

/** A collapsed "N from earlier ›" line that opens the list in place. */
export function Earlier({ count, label, children }: { count: number; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mb-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        className="px-1 py-1 text-[12px] text-ink3 hover:text-ink2"
      >
        {count} {label} {open ? '⌄' : '›'}
      </button>
      {open && <div className="mb-2 border-b border-line pb-1">{children}</div>}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-1 py-6 text-[13px] text-ink4">{children}</p>;
}

export function ErrorLine({ error, onClose }: { error: string | null; onClose: () => void }) {
  if (!error) return null;
  return (
    <div role="alert" onClick={onClose} className="mx-3 mb-2 rounded-lg bg-field px-3 py-2 text-[13px] text-danger">
      {error}
    </div>
  );
}

/** A small icon-like button for header right slots. */
export function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-full text-[16px] text-ink4 hover:text-ink2"
    >
      {children}
    </button>
  );
}
