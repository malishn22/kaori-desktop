import { useState } from 'react';
import type { Entry, Kind, Place } from '../api';
import { useCollections } from '../collections';
import { addDays, addMonths, monthLabel, shortLabel, today } from '../dates';
import { Menu, MenuDivider, MenuItem, Reveal, type Anchor } from './Menu';
import { DatePicker, MonthPicker, ReminderPicker } from './Pickers';
import { EXPLORE } from './Bullet';
import { useSignifiers } from '../signifiers';

export type Actions = {
  setState: (state: Entry['state']) => void;
  setKind: (kind: Kind) => void;
  togglePriority: () => void;
  toggleInspiration: () => void;
  toggleExplore: () => void;
  toggleSign: (signifierId: string) => void;
  migrate: (target: Place) => void;
  indent: () => void;
  outdent: () => void;
  move: (up: boolean) => void;
  /** Local 'YYYY-MM-DDTHH:MM:SS', or null to clear. */
  remind: (at: string | null) => void;
  /** Thread to a collection, or null to cut the thread. */
  setThread: (collectionId: string | null) => void;
  remove: () => void;
};

const KIND_LABEL: Record<Kind, string> = {
  task: 'an action',
  event: 'an experience',
  note: 'a note',
  mood: 'a mood',
};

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
  const [picking, setPicking] = useState<'day' | 'month' | 'collection' | 'remind' | 'thread' | null>(null);
  const { collections } = useCollections();
  const { signifiers } = useSignifiers();
  // Threading: to any collection but the one the bullet is on.
  const threadedTo = entry.threadId ? collections.find((c) => c.id === entry.threadId) : undefined;
  const threadTargets = collections.filter(
    (c) => !(entry.scope === 'collection' && entry.collectionId === c.id),
  );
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
        <MenuItem onClick={run(() => actions.setState(entry.state === 'done' ? 'open' : 'done'))}>
          {entry.state === 'done' ? 'Reopen' : 'Mark done'}
        </MenuItem>
      )}
      {entry.kind === 'event' &&
        entry.state !== 'irrelevant' &&
        !(entry.scope === 'day' && entry.logDate < today()) && (
          <MenuItem onClick={run(() => actions.setState(entry.state === 'done' ? 'open' : 'done'))}>
            {entry.state === 'done' ? 'Not happened yet' : 'It happened'}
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
            <Reveal>
              <DatePicker
                min={firstDay}
                onPick={(d) => run(() => actions.migrate({ scope: 'day', date: d }))()}
              />
            </Reveal>
          )}
          <MenuItem onClick={() => setPicking(picking === 'month' ? null : 'month')}>Schedule in a month…</MenuItem>
          {picking === 'month' && (
            <Reveal>
              <MonthPicker
                min={nextMonth}
                onPick={(m) => run(() => actions.migrate({ scope: 'month', date: m }))()}
              />
            </Reveal>
          )}
          {lists.length > 0 && (
            <MenuItem onClick={() => setPicking(picking === 'collection' ? null : 'collection')}>
              Move to a collection…
            </MenuItem>
          )}
          {picking === 'collection' && (
            <Reveal className="pb-1">
              {lists.map((c) => (
                <MenuItem key={c.id} onClick={run(() => actions.migrate({ scope: 'collection', id: c.id }))}>
                  <span className="pl-3 text-ink2">{c.name}</span>
                </MenuItem>
              ))}
            </Reveal>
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
              <Reveal>
                <ReminderPicker
                  initial={defaultReminder(entry)}
                  onSet={(v) => run(() => actions.remind(v))()}
                />
              </Reveal>
            )}
          </>
        ))}
      {threadedTo ? (
        <MenuItem onClick={run(() => actions.setThread(null))} hint={`→ ${threadedTo.name}`} on>
          Cut the thread
        </MenuItem>
      ) : (
        threadTargets.length > 0 && (
          <>
            <MenuItem onClick={() => setPicking(picking === 'thread' ? null : 'thread')}>
              Thread to a collection…
            </MenuItem>
            {picking === 'thread' && (
              <Reveal className="pb-1">
                {threadTargets.map((c) => (
                  <MenuItem key={c.id} onClick={run(() => actions.setThread(c.id))}>
                    <span className="pl-3 text-ink2">{c.name}</span>
                  </MenuItem>
                ))}
              </Reveal>
            )}
          </>
        )
      )}
      <MenuItem onClick={run(actions.togglePriority)} hint={entry.priority ? 'On' : '*'} on={entry.priority}>
        Priority
      </MenuItem>
      <MenuItem onClick={run(actions.toggleInspiration)} hint={entry.inspiration ? 'On' : '!'} on={entry.inspiration}>
        Idea
      </MenuItem>
      <MenuItem onClick={run(actions.toggleExplore)} hint={entry.explore ? 'On' : EXPLORE} on={entry.explore}>
        Explore
      </MenuItem>
      {signifiers.map((s) => {
        const on = entry.signs.includes(s.id);
        return (
          <MenuItem key={s.id} onClick={run(() => actions.toggleSign(s.id))} hint={on ? 'On' : s.symbol} on={on}>
            <span className="capitalize">{s.meaning}</span>
          </MenuItem>
        );
      })}
      {!carried &&
        (['task', 'event', 'note', 'mood'] as Kind[])
          .filter((k) => k !== entry.kind)
          .map((k) => (
            <MenuItem key={k} onClick={run(() => actions.setKind(k))}>
              Make it {KIND_LABEL[k]}
            </MenuItem>
          ))}

      <MenuDivider />
      <MenuItem onClick={run(onEdit)} keys="Enter">
        Edit
      </MenuItem>
      <MenuItem onClick={run(actions.indent)} keys="Tab">
        Nest
      </MenuItem>
      <MenuItem onClick={run(actions.outdent)} keys="⇧Tab">
        Un-nest
      </MenuItem>
      <MenuItem onClick={run(() => actions.move(true))} keys="Alt ↑">
        Move up
      </MenuItem>
      <MenuItem onClick={run(() => actions.move(false))} keys="Alt ↓">
        Move down
      </MenuItem>

      <MenuDivider />
      <MenuItem danger onClick={run(actions.remove)} keys="Del">
        Delete
      </MenuItem>
    </Menu>
  );
}
