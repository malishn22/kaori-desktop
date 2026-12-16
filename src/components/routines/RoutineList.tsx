import { useMemo } from 'react';
import type { Routine } from 'kaori-core';
import { nextOccurrence, formatTimeOfDay, dateKey, DAY_LABELS, WEEK_ORDER } from 'kaori-core';
import { PreviewText } from '../PreviewText';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { EmptyState } from '../EmptyState';
import { PlusIcon, BookmarkIcon } from '../../assets/icons';
import { CARD_TILTS } from '../../constants/cardTilts';

type Props = {
  routines: Routine[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onToggleDone: (id: string, currentCompletions: Record<string, boolean>) => void;
  onPin: (id: string, pinned: boolean) => void;
};

function nextFireMs(daysOfWeek: number[], reminderTime: string | null): number {
  if (daysOfWeek.length === 0 || !reminderTime) return Infinity;
  const [hour, minute] = reminderTime.split(':').map(Number);
  return Math.min(...daysOfWeek.map((d) => nextOccurrence(d, hour, minute).getTime()));
}

// Pinned / today / other sections — matches kaori-app's app/(tabs)/routines.tsx sort
// logic exactly. Filters !archived only (paused routines still show, dimmed) since
// pausing (active:false) is independent of archiving.
export function RoutineList({ routines, onSelect, onNew, onToggleDone, onPin }: Props) {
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
          <EmptyState variant="routines" />
        ) : (
          <>
            {pinned.length > 0 && (
              <RoutineSection
                title="pinned"
                routines={pinned}
                onSelect={onSelect}
                onToggleDone={onToggleDone}
                onPin={onPin}
              />
            )}
            {todayRoutines.length > 0 && (
              <RoutineSection
                title="today"
                routines={todayRoutines}
                onSelect={onSelect}
                onToggleDone={onToggleDone}
                onPin={onPin}
              />
            )}
            {otherRoutines.length > 0 && (
              <RoutineSection
                title="routines"
                routines={otherRoutines}
                onSelect={onSelect}
                onToggleDone={onToggleDone}
                onPin={onPin}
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
  onPin,
}: {
  title: string;
  routines: Routine[];
  onSelect: (id: string) => void;
  onToggleDone: (id: string, currentCompletions: Record<string, boolean>) => void;
  onPin: (id: string, pinned: boolean) => void;
}) {
  const key = dateKey();
  return (
    <div>
      <div className="px-6 pb-2 pt-4">
        <p className="text-sm font-kalam font-bold text-ink2">{title}</p>
        <Underline width={26} className="mt-0.5 text-amber" />
      </div>
      <ul className="divide-y divide-line">
        {routines.map((routine, i) => {
          const doneToday = !!routine.completions[key];
          return (
            <li key={routine.id} className={routine.active ? '' : 'opacity-50'}>
              <div
                style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
                className="flex w-full items-center gap-3 px-6 py-3 hover:bg-paper"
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
                <button
                  onClick={() => onPin(routine.id, !routine.pinned)}
                  aria-label={routine.pinned ? 'unpin' : 'pin'}
                  className={`flex shrink-0 items-center transition-colors active:opacity-70 ${
                    routine.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
                  }`}
                >
                  <BookmarkIcon size={15} filled={routine.pinned} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
