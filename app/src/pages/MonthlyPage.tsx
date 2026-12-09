import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addMonths, calendarDay, daysOfMonth, monthLabel, monthStart, today } from '../dates';
import { useLogPage } from '../journal';
import { useComposer } from '../composer';
import { EntryList } from '../components/EntryList';
import { Earlier, Empty, ErrorLine, PageHeader, SectionTitle } from '../components/Chrome';

// The monthly log: a calendar of the month's days with the events logged on each, and the
// month's task list. On the current month, open tasks from earlier months' lists are folded
// into one line for the monthly migration.
export function MonthlyPage({
  month,
  setMonth,
  openDay,
}: {
  month: string;
  setMonth: (m: string) => void;
  openDay: (date: string) => void;
}) {
  const [tasks, setTasks] = useState<Entry[]>([]);
  const [events, setEvents] = useState<Entry[]>([]);
  const [carried, setCarried] = useState<Entry[]>([]);
  const t = today();
  const isCurrent = month === monthStart(t);

  const reload = useCallback(async () => {
    const [list, cal, old] = await Promise.all([
      api.monthTasks(month),
      api.calendar(month),
      month === monthStart(today()) ? api.openMonthTasksBefore(month) : Promise.resolve([]),
    ]);
    setTasks(list);
    setEvents(cal);
    setCarried(old);
  }, [month]);

  const visible = useMemo(() => [...carried, ...tasks], [carried, tasks]);
  const { run, error, setError, sel, actionsFor } = useLogPage(reload, visible);
  const list = { sel, run, actionsFor };

  useComposer(
    useMemo(
      () => ({
        placeholder: `Add to ${monthLabel(month, false)}'s tasks`,
        submit: (text: string) => run(() => api.log({ scope: 'month', date: month }, text)),
      }),
      [month, run],
    ),
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of events) map.set(e.logDate, [...(map.get(e.logDate) ?? []), e]);
    return map;
  }, [events]);

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={monthLabel(month)}
        onTitle={isCurrent ? undefined : () => setMonth(monthStart(t))}
        onPrev={() => setMonth(addMonths(month, -1))}
        onNext={() => setMonth(addMonths(month, 1))}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 pb-4">
          <div className="grid gap-x-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section>
              <SectionTitle>Calendar</SectionTitle>
              <ol>
                {daysOfMonth(month).map((day) => {
                  const { num, weekday } = calendarDay(day);
                  const dayEvents = eventsByDay.get(day) ?? [];
                  return (
                    <li key={day}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDay(day);
                        }}
                        className="flex w-full items-baseline gap-2 rounded-md px-1 py-[3px] text-left text-[13px] xl:text-[14px] hover:bg-field/60"
                      >
                        <span
                          className={`w-5 shrink-0 text-right tabular-nums ${day === t ? 'text-accent' : 'text-ink3'}`}
                        >
                          {num}
                        </span>
                        <span className="w-3 shrink-0 text-ink4">{weekday}</span>
                        <span className="min-w-0 truncate text-ink2">
                          {dayEvents.map((e) => e.text).join(' · ')}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section>
              <SectionTitle>Tasks</SectionTitle>
              {isCurrent && carried.length > 0 && (
                <Earlier count={carried.length} label="from earlier months">
                  <EntryList entries={carried} flat meta={(e) => monthLabel(e.logDate, false)} {...list} />
                </Earlier>
              )}
              {tasks.length === 0 ? (
                <Empty>No tasks for this month yet.</Empty>
              ) : (
                <EntryList entries={tasks} {...list} />
              )}
            </section>
          </div>
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
    </div>
  );
}
