import { useMemo } from 'react';
import type { Routine } from 'kaori-core';
import { nextOccurrence, formatTimeOfDay, dateKey } from 'kaori-core';
import { PreviewText } from '../PreviewText';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { PlusIcon } from '../../assets/icons';
import { CARD_TILTS } from '../../constants/cardTilts';

type Props = {
  routines: Routine[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onToggleDone: (id: string, currentCompletions: Record<string, boolean>) => void;
};

function nextFireMs(daysOfWeek: number[], reminderTime: string | null): number {
  if (daysOfWeek.length === 0 || !reminderTime) return Infinity;
  const [hour, minute] = reminderTime.split(':').map(Number);
  return Math.min(...daysOfWeek.map((d) => nextOccurrence(d, hour, minute).getTime()));
}

// Pinned / today / other sections — matches kaori-app's app/(tabs)/routines.tsx sort
// logic exactly. Filters !archived only (paused routines still show, dimmed) since
// pausing (active:false) is independent of archiving.
export function RoutineList({ routines, onSelect, onNew, onToggleDone }: Props) {
  const active = useMemo(() => routines.filter((r) => !r.archived), [routines]);
  const pinned = useMemo(() => active.filter((r) => r.pinned), [active]);

  const today = new Date().getDay();
  const todayRoutines = useMemo(
    () =>
      active
        .filter((r) => !r.pinned && r.active && r.daysOfWeek.includes(today))
        .sort((a, b) => (a.reminderTime ?? '99:99').localeCompare(b.reminderTime ?? '99:99')),
    [active, today],
  );

  const otherRoutines = useMemo(
    () =>
      active
        .filter((r) => !r.pinned && !todayRoutines.includes(r))
        .sort((a, b) => nextFireMs(a.daysOfWeek, a.reminderTime) - nextFireMs(b.daysOfWeek, b.reminderTime)),
    [active, todayRoutines],
  );

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="text-lg font-kalam font-bold">routines</h1>
        <Underline width={40} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {active.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink4">no routines yet</p>
        ) : (
          <>
            {pinned.length > 0 && (
              <RoutineSection title="pinned" routines={pinned} onSelect={onSelect} onToggleDone={onToggleDone} />
            )}
            {todayRoutines.length > 0 && (
              <RoutineSection
                title="today"
                routines={todayRoutines}
                onSelect={onSelect}
                onToggleDone={onToggleDone}
              />
            )}
            {otherRoutines.length > 0 && (
              <RoutineSection
                title="routines"
                routines={otherRoutines}
                onSelect={onSelect}
                onToggleDone={onToggleDone}
              />
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new routine" />
      </div>
    </div>
  );
}

function RoutineSection({
  title,
  routines,
  onSelect,
  onToggleDone,
}: {
  title: string;
  routines: Routine[];
  onSelect: (id: string) => void;
  onToggleDone: (id: string, currentCompletions: Record<string, boolean>) => void;
}) {
  const key = dateKey();
  return (
    <div>
      <p className="px-6 pb-1 pt-4 text-xs uppercase tracking-wide text-ink4">{title}</p>
      <ul className="divide-y divide-line">
        {routines.map((routine, i) => {
          const doneToday = !!routine.completions[key];
          return (
            <li key={routine.id} className={routine.active ? '' : 'opacity-50'}>
              <div
                style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
                className="flex w-full items-center gap-3 px-6 py-4 hover:bg-paper"
              >
                <button
                  onClick={() => onToggleDone(routine.id, routine.completions)}
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                    doneToday ? 'border-amber bg-amber' : 'border-line2'
                  }`}
                  aria-label="toggle done today"
                />
                <button onClick={() => onSelect(routine.id)} className="min-w-0 flex-1 text-left">
                  {routine.title.trim() ? (
                    <PreviewText
                      text={routine.title}
                      links={routine.links}
                      maxLines={1}
                      className="text-sm text-ink"
                    />
                  ) : (
                    <p className="text-sm text-ink4">untitled routine</p>
                  )}
                  {routine.reminderTime && (
                    <p className="mt-1 text-xs text-ink4">{formatTimeOfDay(routine.reminderTime)}</p>
                  )}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
