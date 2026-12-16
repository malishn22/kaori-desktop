import { useState } from 'react';
import type { Routine } from 'kaori-core';
import { nextOccurrence } from 'kaori-core';
import { shortcutLabel, useShortcuts } from '../hooks/useShortcuts';
import { Column, Page } from './Page';
import { RoutineItem } from './entries';
import { RoutineEdit } from './entryEditors';
import type { EntryActions } from './entryMenus';

function nextFireMs({ daysOfWeek, reminderTime }: Routine): number {
  if (daysOfWeek.length === 0 || !reminderTime) return Number.MAX_SAFE_INTEGER;
  const [hour, minute] = reminderTime.split(':').map(Number);
  return Math.min(...daysOfWeek.map((d) => nextOccurrence(d, hour, minute).getTime()));
}

// Today's routines on the left, by time, and the others on the right, the next one first. Pinned
// ones come first in both. A paused routine is never one for today.
export function RoutinesPage({ routines, actions }: { routines: Routine[]; actions: EntryActions }) {
  const [adding, setAdding] = useState(false);
  useShortcuts({ 'mod+n': () => setAdding(true) });

  const weekday = new Date().getDay();
  const isToday = (r: Routine) => r.active && r.daysOfWeek.includes(weekday);
  const byPin = (a: Routine, b: Routine) => Number(b.pinned) - Number(a.pinned);
  const today = routines
    .filter(isToday)
    .sort((a, b) => byPin(a, b) || (a.reminderTime ?? '99').localeCompare(b.reminderTime ?? '99'));
  const others = routines.filter((r) => !isToday(r)).sort((a, b) => byPin(a, b) || nextFireMs(a) - nextFireMs(b));

  const rows = (items: Routine[]) => items.map((r) => <RoutineItem key={r.id} routine={r} actions={actions} />);

  return (
    <Page
      title="routines"
      left={
        <Column
          title="today"
          empty="nothing for today"
          add={
            <div className="shrink-0 border-b border-line">
              {adding ? (
                <RoutineEdit actions={actions} onClose={() => setAdding(false)} />
              ) : (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  title={shortcutLabel('N')}
                  className="flex w-full gap-3 px-6 py-3 text-left text-[15px] leading-[22px] text-ink4 hover:bg-paper/60"
                >
                  <span className="flex h-[22px] w-4 items-center justify-center">+</span>
                  add a routine
                </button>
              )}
            </div>
          }
        >
          {rows(today)}
        </Column>
      }
      right={
        <Column title="other days" empty="nothing on other days">
          {rows(others)}
        </Column>
      }
    />
  );
}
