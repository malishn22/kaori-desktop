import { useState } from 'react';
import type { Entry, Kind, Place } from '../api';
import { addDays, addMonths, monthLabel, monthStart, shortLabel, today } from '../dates';
import { useCollections } from '../collections';

export type Actions = {
  setState: (state: Entry['state']) => void;
  setKind: (kind: Kind) => void;
  togglePriority: () => void;
  toggleInspiration: () => void;
  migrate: (target: Place) => void;
  indent: () => void;
  outdent: () => void;
  move: (up: boolean) => void;
  /** Local 'YYYY-MM-DDTHH:MM:SS', or null to clear. */
  remind: (at: string | null) => void;
  remove: () => void;
};

const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'task', label: '• task' },
  { kind: 'event', label: '○ event' },
  { kind: 'note', label: '– note' },
];

function Btn({
  children,
  onClick,
  active,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`rounded-md px-2.5 py-1.5 text-xs transition-colors ${
        active
          ? 'bg-amber/15 text-amber'
          : danger
            ? 'text-ink3 hover:bg-red-400/10 hover:text-red-300'
            : 'text-ink2 hover:bg-paper2 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-4 w-px bg-line2" />;
}

/** Where a task can be carried to from where it is: always somewhere later. A collection's
 * bullets were never dated, so from a collection any day works. */
function migrationTargets(entry: Entry) {
  const t = today();
  if (entry.scope === 'collection') {
    return { t, firstDay: undefined, quickDay: t, nextMonth: addMonths(t, 1) };
  }
  const firstDay = entry.scope === 'day' ? addDays(entry.logDate, 1) : entry.logDate;
  const quickDay = firstDay < t || entry.logDate < t ? t : firstDay;
  return { t, firstDay, quickDay, nextMonth: addMonths(entry.logDate, 1) };
}

/** A sensible first suggestion: 9:00 on the bullet's day, or in an hour for today/undated. */
function defaultReminder(entry: Entry): string {
  const now = new Date();
  const t = today();
  if (entry.scope === 'day' && entry.logDate > t) return `${entry.logDate}T09:00`;
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t}T${pad(now.getHours())}:00`;
}

// What can be done to the selected bullet. Shown inline under it — works the same with a
// mouse and a finger, with no hover-only controls.
export function ActionBar({
  entry,
  actions,
  onEdit,
}: {
  entry: Entry;
  actions: Actions;
  onEdit: () => void;
}) {
  const [picking, setPicking] = useState<'day' | 'month' | 'collection' | null>(null);
  const [reminding, setReminding] = useState(false);
  const { collections } = useCollections();
  const targets = collections.filter(
    (c) => c.kind === 'list' && !(entry.scope === 'collection' && entry.collectionId === c.id),
  );
  const carried = entry.state === 'migrated' || entry.state === 'scheduled';
  const openTask = entry.kind === 'task' && entry.state === 'open';
  const { t, firstDay, quickDay, nextMonth } = migrationTargets(entry);

  return (
    <div
      className="mb-2 ml-8 mt-1 flex flex-wrap items-center gap-1 rounded-lg border border-line2 bg-bg2 p-1"
      onClick={(e) => e.stopPropagation()}
    >
      {entry.kind === 'task' && !carried && entry.state !== 'irrelevant' && (
        <Btn onClick={() => actions.setState(entry.state === 'done' ? 'open' : 'done')}>
          {entry.state === 'done' ? 'reopen' : '× done'}
        </Btn>
      )}
      {!carried && (
        <Btn
          active={entry.state === 'irrelevant'}
          onClick={() => actions.setState(entry.state === 'irrelevant' ? 'open' : 'irrelevant')}
        >
          {entry.state === 'irrelevant' ? 'unstrike' : 'strike'}
        </Btn>
      )}
      {openTask && (
        <>
          <Divider />
          <Btn onClick={() => actions.migrate({ scope: 'day', date: quickDay })}>
            {'>'} {quickDay === t ? 'today' : shortLabel(quickDay)}
          </Btn>
          <Btn onClick={() => actions.migrate({ scope: 'month', date: nextMonth })}>
            {'>'} {monthLabel(nextMonth, false)} list
          </Btn>
          {picking === 'day' ? (
            <input
              type="date"
              min={firstDay}
              autoFocus
              onChange={(e) => e.target.value && actions.migrate({ scope: 'day', date: e.target.value })}
              onBlur={() => setPicking(null)}
              className="rounded-md bg-paper2 px-2 py-1 text-xs text-ink outline-none"
            />
          ) : picking === 'month' ? (
            <input
              type="month"
              min={nextMonth.slice(0, 7)}
              autoFocus
              onChange={(e) =>
                e.target.value &&
                actions.migrate({ scope: 'month', date: monthStart(`${e.target.value}-01`) })
              }
              onBlur={() => setPicking(null)}
              className="rounded-md bg-paper2 px-2 py-1 text-xs text-ink outline-none"
            />
          ) : picking === 'collection' ? (
            <select
              autoFocus
              defaultValue=""
              onChange={(e) =>
                e.target.value && actions.migrate({ scope: 'collection', id: e.target.value })
              }
              onBlur={() => setPicking(null)}
              className="rounded-md bg-paper2 px-2 py-1 text-xs text-ink outline-none"
            >
              <option value="" disabled>
                to which collection?
              </option>
              {targets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <>
              <Btn onClick={() => setPicking('day')}>{'<'} on a day…</Btn>
              <Btn onClick={() => setPicking('month')}>{'<'} in a month…</Btn>
              {targets.length > 0 && (
                <Btn onClick={() => setPicking('collection')}>{'>'} collection…</Btn>
              )}
            </>
          )}
        </>
      )}
      {entry.state === 'open' &&
        (reminding ? (
          <input
            type="datetime-local"
            autoFocus
            defaultValue={entry.remindAt?.slice(0, 16) ?? defaultReminder(entry)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.currentTarget.value) {
                actions.remind(`${e.currentTarget.value}:00`);
                setReminding(false);
              }
            }}
            onBlur={(e) => {
              if (e.target.value && `${e.target.value}:00` !== entry.remindAt) {
                actions.remind(`${e.target.value}:00`);
              }
              setReminding(false);
            }}
            className="rounded-md bg-paper2 px-2 py-1 text-xs text-ink outline-none"
          />
        ) : entry.remindAt ? (
          <Btn active onClick={() => actions.remind(null)}>
            ⏰ clear
          </Btn>
        ) : (
          <Btn onClick={() => setReminding(true)}>⏰ remind…</Btn>
        ))}
      <Divider />
      <Btn active={entry.priority} onClick={actions.togglePriority}>
        * priority
      </Btn>
      <Btn active={entry.inspiration} onClick={actions.toggleInspiration}>
        ! idea
      </Btn>
      {!carried &&
        KINDS.filter((k) => k.kind !== entry.kind).map((k) => (
          <Btn key={k.kind} onClick={() => actions.setKind(k.kind)}>
            {k.label}
          </Btn>
        ))}
      <Divider />
      <Btn onClick={actions.outdent}>⇤</Btn>
      <Btn onClick={actions.indent}>⇥</Btn>
      <Btn onClick={() => actions.move(true)}>↑</Btn>
      <Btn onClick={() => actions.move(false)}>↓</Btn>
      <Btn onClick={onEdit}>edit</Btn>
      <Btn danger onClick={actions.remove}>
        delete
      </Btn>
    </div>
  );
}
