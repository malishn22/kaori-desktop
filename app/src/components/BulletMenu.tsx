import { useState } from 'react';
import type { Entry, Kind, Place } from '../api';
import { useCollections } from '../collections';
import { addDays, addMonths, monthLabel, monthStart, shortLabel, today } from '../dates';
import { Menu, MenuDivider, MenuField, MenuItem, fieldClass, type Anchor } from './Menu';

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

const KIND_LABEL: Record<Kind, string> = { task: 'task', event: 'event', note: 'note' };

/** Where a task can be carried from where it is: always somewhere later. A collection's
 * bullets were never dated, so from a collection any day works. */
function targets(entry: Entry) {
  const t = today();
  if (entry.scope === 'collection') {
    return { t, firstDay: undefined, quickDay: t, nextMonth: addMonths(t, 1) };
  }
  const firstDay = entry.scope === 'day' ? addDays(entry.logDate, 1) : entry.logDate;
  const quickDay = firstDay < t || entry.logDate < t ? t : firstDay;
  return { t, firstDay, quickDay, nextMonth: addMonths(entry.logDate, 1) };
}

/** A sensible first suggestion: 9:00 on the bullet's future day, else the next full hour. */
function defaultReminder(entry: Entry): string {
  const t = today();
  if (entry.scope === 'day' && entry.logDate > t) return `${entry.logDate}T09:00`;
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  return `${t}T${String(now.getHours()).padStart(2, '0')}:00`;
}

function RemindField({ initial, onSet }: { initial: string; onSet: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <MenuField>
      <input
        type="datetime-local"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && value && onSet(value)}
        className={fieldClass}
      />
      <button
        type="button"
        onClick={() => value && onSet(value)}
        className="rounded-lg px-2 py-1 text-[13px] text-accent"
      >
        Set
      </button>
    </MenuField>
  );
}

// Everything that can be done to a bullet, out of sight until asked for.
export function BulletMenu({
  entry,
  at,
  actions,
  onEdit,
  onClose,
}: {
  entry: Entry;
  at: Anchor;
  actions: Actions;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [picking, setPicking] = useState<'day' | 'month' | 'collection' | 'remind' | null>(null);
  const { collections } = useCollections();
  const lists = collections.filter(
    (c) => c.kind === 'list' && !(entry.scope === 'collection' && entry.collectionId === c.id),
  );
  const carried = entry.state === 'migrated' || entry.state === 'scheduled';
  const openTask = entry.kind === 'task' && entry.state === 'open';
  const { t, firstDay, quickDay, nextMonth } = targets(entry);
  const run = (f: () => void) => () => {
    f();
    onClose();
  };

  return (
    <Menu at={at} title={entry.text} onClose={onClose}>
      {entry.kind === 'task' && !carried && entry.state !== 'irrelevant' && (
        <MenuItem onClick={run(() => actions.setState(entry.state === 'done' ? 'open' : 'done'))} hint="x">
          {entry.state === 'done' ? 'Reopen' : 'Mark done'}
        </MenuItem>
      )}
      {!carried && (
        <MenuItem
          onClick={run(() => actions.setState(entry.state === 'irrelevant' ? 'open' : 'irrelevant'))}
        >
          {entry.state === 'irrelevant' ? 'Unstrike' : 'Strike out'}
        </MenuItem>
      )}

      {openTask && (
        <>
          <MenuDivider />
          <MenuItem
            onClick={run(() => actions.migrate({ scope: 'day', date: quickDay }))}
            hint={quickDay === t ? undefined : shortLabel(quickDay)}
          >
            {quickDay === t ? 'Move to today' : 'Move to next day'}
          </MenuItem>
          <MenuItem onClick={run(() => actions.migrate({ scope: 'month', date: nextMonth }))}>
            Move to {monthLabel(nextMonth, false)}&apos;s list
          </MenuItem>
          <MenuItem onClick={() => setPicking(picking === 'day' ? null : 'day')}>Schedule on a day…</MenuItem>
          {picking === 'day' && (
            <MenuField>
              <input
                type="date"
                min={firstDay}
                autoFocus
                onChange={(e) =>
                  e.target.value && run(() => actions.migrate({ scope: 'day', date: e.target.value }))()
                }
                className={fieldClass}
              />
            </MenuField>
          )}
          <MenuItem onClick={() => setPicking(picking === 'month' ? null : 'month')}>Schedule in a month…</MenuItem>
          {picking === 'month' && (
            <MenuField>
              <input
                type="month"
                min={nextMonth.slice(0, 7)}
                autoFocus
                onChange={(e) =>
                  e.target.value &&
                  run(() => actions.migrate({ scope: 'month', date: monthStart(`${e.target.value}-01`) }))()
                }
                className={fieldClass}
              />
            </MenuField>
          )}
          {lists.length > 0 && (
            <MenuItem onClick={() => setPicking(picking === 'collection' ? null : 'collection')}>
              Move to a collection…
            </MenuItem>
          )}
          {picking === 'collection' && (
            <div className="pb-1">
              {lists.map((c) => (
                <MenuItem key={c.id} onClick={run(() => actions.migrate({ scope: 'collection', id: c.id }))}>
                  <span className="pl-3 text-ink2">{c.name}</span>
                </MenuItem>
              ))}
            </div>
          )}
        </>
      )}

      <MenuDivider />
      {entry.state === 'open' &&
        (entry.remindAt ? (
          <MenuItem onClick={run(() => actions.remind(null))} hint={entry.remindAt.slice(11, 16)} on>
            Clear reminder
          </MenuItem>
        ) : (
          <>
            <MenuItem onClick={() => setPicking(picking === 'remind' ? null : 'remind')}>Remind me…</MenuItem>
            {picking === 'remind' && (
              <RemindField
                initial={defaultReminder(entry)}
                onSet={(v) => run(() => actions.remind(`${v}:00`))()}
              />
            )}
          </>
        ))}
      <MenuItem onClick={run(actions.togglePriority)} hint={entry.priority ? 'On' : '*'} on={entry.priority}>
        Priority
      </MenuItem>
      <MenuItem onClick={run(actions.toggleInspiration)} hint={entry.inspiration ? 'On' : '!'} on={entry.inspiration}>
        Idea
      </MenuItem>
      {!carried &&
        (['task', 'event', 'note'] as Kind[])
          .filter((k) => k !== entry.kind)
          .map((k) => (
            <MenuItem key={k} onClick={run(() => actions.setKind(k))}>
              Make it a {KIND_LABEL[k]}
            </MenuItem>
          ))}

      <MenuDivider />
      <MenuItem onClick={run(onEdit)} hint="Enter">
        Edit
      </MenuItem>
      <MenuItem onClick={run(actions.indent)} hint="Tab">
        Nest
      </MenuItem>
      <MenuItem onClick={run(actions.outdent)} hint="⇧Tab">
        Un-nest
      </MenuItem>
      <MenuItem onClick={run(() => actions.move(true))} hint="Alt ↑">
        Move up
      </MenuItem>
      <MenuItem onClick={run(() => actions.move(false))} hint="Alt ↓">
        Move down
      </MenuItem>

      <MenuDivider />
      <MenuItem danger onClick={run(actions.remove)} hint="Del">
        Delete
      </MenuItem>
    </Menu>
  );
}
