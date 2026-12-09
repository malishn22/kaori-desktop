import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addMonths, calendarDay, daysOfMonth, monthLabel, monthStart, today } from '../dates';
import { useLogPage } from '../journal';
import { EntryList } from '../components/EntryList';
import { RapidLog } from '../components/RapidLog';
import {
  BackTo,
  Carried,
  Empty,
  ErrorLine,
  PageHeader,
  SectionTitle,
} from '../components/Chrome';

// The monthly log, as in a paper Bullet Journal: a calendar of the month's days with the
// events logged on each, and the month's task list. On the current month, open tasks left on
// earlier months' lists wait at the top for the monthly migration.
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

  const eventsByDay = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of events) map.set(e.logDate, [...(map.get(e.logDate) ?? []), e]);
    return map;
  }, [events]);

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={monthLabel(month)}
        subtitle={isCurrent ? 'this month' : null}
        onPrev={() => setMonth(addMonths(month, -1))}
        onNext={() => setMonth(addMonths(month, 1))}
      />
      {!isCurrent && <BackTo label="back to this month" onClick={() => setMonth(monthStart(t))} />}

      <main className="flex-1 overflow-y-auto px-3 py-3">
        <div className="grid gap-x-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <section>
            <SectionTitle>calendar</SectionTitle>
            <ol className="mb-6">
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
                      className={`flex w-full items-baseline gap-2 rounded-md px-2 py-0.5 text-left text-sm hover:bg-bg2 ${
                        day === t ? 'bg-paper' : ''
                      }`}
                    >
                      <span
                        className={`w-5 shrink-0 text-right tabular-nums ${day === t ? 'text-amber' : 'text-ink3'}`}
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
            <SectionTitle>tasks</SectionTitle>
            {isCurrent && carried.length > 0 && (
              <Carried title={`from earlier months · ${carried.length} open`}>
                <EntryList
                  entries={carried}
                  flat
                  meta={(e) => monthLabel(e.logDate, false)}
                  {...list}
                />
              </Carried>
            )}
            {tasks.length === 0 ? (
              <Empty>nothing on this month&apos;s list yet.</Empty>
            ) : (
              <EntryList entries={tasks} {...list} />
            )}
          </section>
        </div>
      </main>

      <ErrorLine error={error} onClose={() => setError(null)} />
      <div onClick={(e) => e.stopPropagation()}>
        <RapidLog
          placeholder={`${monthLabel(month, false)}'s list`}
          onLog={(text) => run(() => api.log({ scope: 'month', date: month }, text))}
        />
      </div>
    </div>
  );
}
