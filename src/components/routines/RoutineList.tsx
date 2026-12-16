import { useMemo } from 'react';
import type { Routine } from 'kaori-core';
import { nextOccurrence, formatTimeOfDay, dateKey, DAY_LABELS, WEEK_ORDER } from 'kaori-core';
import { PreviewText } from '../PreviewText';
import { useContextMenu } from '../ContextMenu';
import { EmptyState } from '../EmptyState';
import { ListHeader } from '../ListHeader';
import { PinButton } from '../PinButton';
import { SectionTitle } from '../SectionTitle';
import { routineMenu, type EntryActions } from '../entryMenus';
import { rowStyle } from '../rowStyle';

type Props = {
  routines: Routine[];
  onSelect: (id: string) => void;
  onNew: () => void;
  actions: EntryActions;
  selectedId: string | null;
};

function nextFireMs(daysOfWeek: number[], reminderTime: string | null): number {
  if (daysOfWeek.length === 0 || !reminderTime) return Infinity;
  const [hour, minute] = reminderTime.split(':').map(Number);
  return Math.min(...daysOfWeek.map((d) => nextOccurrence(d, hour, minute).getTime()));
}

// Pinned / today / other sections — matches kaori-app's app/(tabs)/routines.tsx sort
// logic exactly. Filters !archived only (paused routines still show, dimmed) since
// pausing (active:false) is independent of archiving.
export function RoutineList({ routines, actions, selectedId, onSelect, onNew }: Props) {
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
      <ListHeader title="routines" newLabel="new routine" onNew={onNew} />

      <div className="flex-1 overflow-y-auto">
        {active.length === 0 ? (
          <EmptyState variant="routines" />
        ) : (
          <>
            {pinned.length > 0 && (
              <RoutineSection
                title="pinned"
                routines={pinned}
                onSelect={onSelect}
                actions={actions}
                selectedId={selectedId}
              />
            )}
            {todayRoutines.length > 0 && (
              <RoutineSection
                title="today"
                routines={todayRoutines}
                onSelect={onSelect}
                actions={actions}
                selectedId={selectedId}
              />
            )}
            {otherRoutines.length > 0 && (
              <RoutineSection
                title="routines"
                routines={otherRoutines}
                onSelect={onSelect}
                actions={actions}
                selectedId={selectedId}
              />
            )}
          </>
        )}
      </div>

    </div>
  );
}

function RoutineSection({
  title,
  routines,
  onSelect,
  actions,
  selectedId,
}: {
  title: string;
  routines: Routine[];
  onSelect: (id: string) => void;
  actions: EntryActions;
  selectedId: string | null;
}) {
  const openMenu = useContextMenu();
  const key = dateKey();
  return (
    <div>
      <SectionTitle>{title}</SectionTitle>
      <ul className="divide-y divide-line">
        {routines.map((routine) => {
          const selected = routine.id === selectedId;
          const doneToday = !!routine.completions[key];
          return (
            <li
              key={routine.id}
              onContextMenu={(e) => openMenu(e, routineMenu(routine, actions))}
              className={`flex items-center ${rowStyle(selected)} ${routine.active ? '' : 'opacity-50'}`}
            >
              <button
                onClick={() => actions.toggleRoutineDone(routine.id, routine.completions)}
                className={`ml-6 flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                  doneToday ? 'border-amber bg-amber' : 'border-line2'
                }`}
                aria-label="toggle done today"
                title="done today"
              />
              <button
                data-entry
                aria-current={selected}
                onClick={() => onSelect(routine.id)}
                className="min-w-0 flex-1 py-3 pl-3 pr-2 text-left outline-none focus-visible:bg-paper2"
              >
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
                <div className="mt-1.5 flex items-center gap-2.5">
                  <div className="flex gap-1">
                    {WEEK_ORDER.map((day) => {
                      const dayActive = routine.daysOfWeek.includes(day);
                      return (
                        <span
                          key={day}
                          className={`flex size-3.5 items-center justify-center rounded-full text-[9px] leading-none ${
                            dayActive ? 'bg-amber/15 text-amber' : 'text-ink4'
                          }`}
                        >
                          {DAY_LABELS[day]}
                        </span>
                      );
                    })}
                  </div>
                  {routine.reminderTime && (
                    <p className="text-xs text-ink4">{formatTimeOfDay(routine.reminderTime)}</p>
                  )}
                </div>
              </button>
              <PinButton pinned={routine.pinned} onPin={(pinned) => actions.pinRoutine(routine.id, pinned)} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
