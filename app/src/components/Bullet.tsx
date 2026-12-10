import type { Entry } from '../api';
import { today } from '../dates';

/** How the explore signifier (typed `? `) shows: the method draws an eye. */
export const EXPLORE = '◉';

type Shown = Pick<Entry, 'kind' | 'state' | 'scope' | 'logDate'>;

/** An experience that has happened: marked so, or logged on a day already gone (the method
 * logs experiences after they happen). */
export function happened(e: Shown): boolean {
  return e.kind === 'event' && (e.state === 'done' || (e.scope === 'day' && e.logDate < today()));
}

// The Bullet Journal glyph for an entry's kind and state: • action, ○ experience (● once it
// happened), – note, = mood.
export function glyph(e: Shown): string {
  if (e.kind === 'event') return happened(e) ? '●' : '○';
  if (e.kind === 'note') return '–';
  if (e.kind === 'mood') return '=';
  switch (e.state) {
    case 'done':
      return '✓';
    case 'migrated':
      return '›';
    case 'scheduled':
      return '‹';
    default:
      return '•';
  }
}

/** Tapping an action's bullet ticks it, an experience's marks it as happened — the quickest
 * way through a list. */
export function Bullet({ entry, onToggle }: { entry: Entry; onToggle?: () => void }) {
  // An experience on a day already gone has happened either way: nothing to toggle.
  const pastDay = entry.scope === 'day' && entry.logDate < today();
  const toggleable =
    (entry.kind === 'task' || (entry.kind === 'event' && !pastDay)) &&
    (entry.state === 'open' || entry.state === 'done') &&
    onToggle;
  const tone =
    entry.state === 'open' ? (entry.kind === 'task' ? 'text-ink' : 'text-ink3') : 'text-ink4';
  const label =
    entry.kind === 'event'
      ? entry.state === 'done'
        ? 'mark as not happened yet'
        : 'mark as happened'
      : entry.state === 'done'
        ? 'reopen action'
        : 'complete action';
  return (
    <button
      type="button"
      tabIndex={-1}
      disabled={!toggleable}
      onClick={(ev) => {
        ev.stopPropagation();
        onToggle?.();
      }}
      aria-label={toggleable ? label : undefined}
      className={`flex h-[22px] w-4 shrink-0 items-center justify-center text-[14px] ${tone} ${
        toggleable ? 'cursor-pointer hover:text-accent' : 'cursor-default'
      }`}
    >
      {glyph(entry)}
    </button>
  );
}
