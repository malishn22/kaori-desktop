import type { Entry } from '../api';

// The Bullet Journal glyph for an entry's kind and state.
export function glyph(e: Pick<Entry, 'kind' | 'state'>): string {
  if (e.kind === 'event') return '○';
  if (e.kind === 'note') return '–';
  switch (e.state) {
    case 'done':
      return '×';
    case 'migrated':
      return '›';
    case 'scheduled':
      return '‹';
    default:
      return '•';
  }
}

/** Tapping an open/done task's bullet ticks it — the quickest way through a list. */
export function Bullet({ entry, onToggle }: { entry: Entry; onToggle?: () => void }) {
  const toggleable =
    entry.kind === 'task' && (entry.state === 'open' || entry.state === 'done') && onToggle;
  const tone =
    entry.state === 'open' ? (entry.kind === 'task' ? 'text-ink' : 'text-ink3') : 'text-ink4';
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={!toggleable}
      onClick={(ev) => {
        ev.stopPropagation();
        onToggle?.();
      }}
      aria-label={toggleable ? (entry.state === 'done' ? 'reopen task' : 'complete task') : undefined}
      className={`flex h-[22px] w-4 shrink-0 items-center justify-center text-[14px] ${tone} ${
        toggleable ? 'cursor-pointer hover:text-accent' : 'cursor-default'
      }`}
    >
      {glyph(entry)}
    </button>
  );
}
