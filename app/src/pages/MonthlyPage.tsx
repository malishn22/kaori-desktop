import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addMonths, calendarDay, daysOfMonth, fromKey, monthLabel, monthStart, today } from '../dates';
import { useLogPage } from '../journal';
import { useComposer } from '../composer';
import { glyph } from '../components/Bullet';
import { DaySheet } from '../components/DaySheet';
import { EntryList } from '../components/EntryList';
import type { Anchor } from '../components/Menu';
import { PeriodReflection } from '../components/PeriodReflection';
import { Earlier, Empty, ErrorLine, PageHeader, SectionTitle } from '../components/Chrome';

// The monthly log: a calendar with the one thing planned for each day (tap a day to plan it),
// and the month's actions. On the current month, open ones from earlier months' lists are
// folded into one line for the monthly migration.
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
  const [plans, setPlans] = useState<Map<string, Entry>>(new Map());
  const [carried, setCarried] = useState<Entry[]>([]);
  const [logged, setLogged] = useState<Entry[]>([]);
  const t = today();
  const isCurrent = month === monthStart(t);

  const reload = useCallback(async () => {
    const [list, planned, old, days] = await Promise.all([
      api.monthTasks(month),
      api.monthPlans(month),
      month === monthStart(today()) ? api.openMonthTasksBefore(month) : Promise.resolve([]),
      api.monthDays(month),
    ]);
    setTasks(list);
    setPlans(new Map(planned.map((e) => [e.logDate, e])));
    setCarried(old);
    setLogged(days);
  }, [month]);

  const visible = useMemo(() => [...carried, ...tasks, ...logged], [carried, tasks, logged]);
  const { run, error, setError, sel, actionsFor } = useLogPage(reload, visible);
  const [reflecting, setReflecting] = useState(false);
  const [sheet, setSheet] = useState<{ day: string; at: Anchor } | null>(null);
  const lastMonth = addMonths(month, -1);
  const list = { sel, run, actionsFor };

  useComposer(
    useMemo(
      () => ({
        placeholder: `Add to ${monthLabel(month, false)}'s actions`,
        submit: (text: string) => run(() => api.log({ scope: 'month', date: month }, text)),
      }),
      [month, run],
    ),
  );

  // Everything logged on the month's days, by day, in reading order (the core sorts it).
  const loggedByDay = useMemo(() => {
    const groups: [string, Entry[]][] = [];
    for (const e of logged) {
      const last = groups[groups.length - 1];
      if (last?.[0] === e.logDate) last[1].push(e);
      else groups.push([e.logDate, [e]]);
    }
    return groups;
  }, [logged]);
  const bulletsByDay = useMemo(() => new Map(loggedByDay), [loggedByDay]);

  // What can be moved onto a day: the month's open actions, then those logged on its earlier
  // days (an action only moves forward).
  const movableTo = (day: string) => {
    const open = (e: Entry) => e.kind === 'task' && e.state === 'open';
    return [...carried, ...tasks, ...logged.filter((e) => e.logDate < day)].filter(open);
  };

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
          {isCurrent && (
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                setReflecting(true);
              }}
              className="mb-1 mt-2 rounded-full bg-field px-3 py-1 text-[13px] text-ink2 hover:text-ink pointer-coarse:py-1.5"
            >
              Reflect on {monthLabel(lastMonth, false)}
            </button>
          )}
          <div className="grid grid-cols-1 gap-x-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <section>
              <SectionTitle>Calendar</SectionTitle>
              <ol>
                {daysOfMonth(month).map((day) => {
                  const { num, weekday } = calendarDay(day);
                  const plan = plans.get(day);
                  const others = (bulletsByDay.get(day)?.length ?? 0) - (plan ? 1 : 0);
                  return (
                    <li key={day}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSheet({ day, at: { x: e.clientX, y: e.clientY } });
                        }}
                        className="flex w-full items-baseline gap-2 rounded-md px-1 py-[3px] text-left text-[13px] xl:text-[14px] hover:bg-field/60 pointer-coarse:py-2"
                      >
                        <span
                          className={`w-5 shrink-0 text-right tabular-nums ${day === t ? 'text-accent' : 'text-ink3'}`}
                        >
                          {num}
                        </span>
                        <span className="w-3 shrink-0 text-ink4">{weekday}</span>
                        <span
                          className={`min-w-0 flex-1 truncate ${plan?.state === 'done' ? 'text-ink4' : 'text-ink2'}`}
                        >
                          {plan && (
                            <>
                              <span className="mr-1.5 inline-block w-3 text-center text-ink3">{glyph(plan)}</span>
                              {plan.text}
                            </>
                          )}
                        </span>
                        {others > 0 && (
                          <span
                            className="shrink-0 text-[11px] tabular-nums text-ink4"
                            aria-label={`${others} more logged`}
                          >
                            +{others}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section>
              <SectionTitle>Actions</SectionTitle>
              {isCurrent && carried.length > 0 && (
                <Earlier count={carried.length} label="from earlier months">
                  <EntryList entries={carried} flat meta={(e) => monthLabel(e.logDate, false)} {...list} />
                </Earlier>
              )}
              {tasks.length === 0 ? (
                <Empty>No actions for this month yet.</Empty>
              ) : (
                <EntryList entries={tasks} {...list} />
              )}
            </section>
          </div>

          {/* Every day's bullets in one place, so nothing logged this month needs a day opened
              to be found. Tap a day to open it. */}
          {loggedByDay.length > 0 && (
            <section>
              <SectionTitle>Logged this month</SectionTitle>
              {loggedByDay.map(([day, entries]) => (
                <div key={day} className="mb-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDay(day);
                    }}
                    className={`rounded-md px-1 py-0.5 text-[12px] hover:bg-field/60 pointer-coarse:py-1.5 ${
                      day === t ? 'text-accent' : 'text-ink3'
                    }`}
                  >
                    {fromKey(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })} ›
                  </button>
                  <EntryList entries={entries} {...list} />
                </div>
              ))}
            </section>
          )}
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
      {sheet && (
        <DaySheet
          date={sheet.day}
          at={sheet.at}
          plan={plans.get(sheet.day)}
          bullets={bulletsByDay.get(sheet.day) ?? []}
          movable={movableTo(sheet.day)}
          run={run}
          openDay={() => openDay(sheet.day)}
          onClose={() => setSheet(null)}
        />
      )}
      {reflecting && (
        <PeriodReflection period={{ month: lastMonth }} run={run} onClose={() => setReflecting(false)} />
      )}
    </div>
  );
}
