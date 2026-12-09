import type { Entry } from '../api';

// The Bullet Journal glyph for an entry's kind and state.
export function glyph(e: Pick<Entry, 'kind' | 'state'>): string {
  if (e.kind === 'event') return '○';
  if (e.kind === 'note') return '–';
  switch (e.state) {
    case 'done':
      return '×';
    case 'migrated':
      return '>';
    case 'scheduled':
      return '<';
    default:
      return '•';
  }
}

export function Bullet({
  entry,
  onToggle,
}: {
  entry: Entry;
  /** Tapping an open/done task's bullet toggles it, the fastest way to tick things off. */
  onToggle?: () => void;
}) {
  const toggleable =
    entry.kind === 'task' && (entry.state === 'open' || entry.state === 'done') && onToggle;
  const tone =
    entry.state === 'irrelevant' || entry.state === 'migrated' || entry.state === 'scheduled'
      ? 'text-ink4'
      : entry.state === 'done'
        ? 'text-ink3'
        : 'text-amber';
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
      className={`flex h-7 w-6 shrink-0 items-center justify-center text-lg leading-none ${tone} ${
        toggleable ? 'cursor-pointer hover:opacity-70' : 'cursor-default'
      }`}
    >
      {glyph(entry)}
    </button>
  );
}
