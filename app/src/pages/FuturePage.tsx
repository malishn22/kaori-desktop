import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addMonths, calendarDay, monthLabel, monthStart, today } from '../dates';
import { useLogPage } from '../journal';
import { EntryList } from '../components/EntryList';
import { RapidLog } from '../components/RapidLog';
import { ErrorLine, PageHeader } from '../components/Chrome';

/** How many months ahead are always shown, even when empty, so there is somewhere to write. */
const SHOWN_MONTHS = 6;

// The future log: the months after this one, each with what is planned for it — things for
// the month in general, and things already pinned to a day (shown with their date). Bullets
// scheduled with `<` from a daily or monthly log land here.
export function FuturePage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const first = addMonths(monthStart(today()), 1);
  const [target, setTarget] = useState(first);

  const reload = useCallback(async () => {
    setEntries(await api.future(addMonths(monthStart(today()), 1)));
  }, []);

  const { run, error, setError, sel, actionsFor } = useLogPage(reload, entries);
  const list = { sel, run, actionsFor };

  // Every month that has something, plus the next SHOWN_MONTHS, in order.
  const months = useMemo(() => {
    const keys = new Set<string>();
    for (let i = 0; i < SHOWN_MONTHS; i++) keys.add(addMonths(first, i));
    for (const e of entries) keys.add(monthStart(e.logDate));
    return [...keys].sort();
  }, [entries, first]);

  const byMonth = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of entries) {
      const m = monthStart(e.logDate);
      map.set(m, [...(map.get(m) ?? []), e]);
    }
    return map;
  }, [entries]);

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader title="future log" subtitle="what's ahead" />

      <main className="flex-1 overflow-y-auto px-3 py-3">
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          {months.map((m) => {
            const items = byMonth.get(m) ?? [];
            return (
              <section key={m} className="rounded-xl border border-line px-1 pb-2 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTarget(m);
                  }}
                  className={`w-full px-2 pt-1 text-left font-kalam text-lg font-bold ${
                    target === m ? 'text-amber' : 'text-ink2'
                  }`}
                  title="log into this month"
                >
                  {monthLabel(m, m.slice(0, 4) !== today().slice(0, 4))}
                </button>
                {items.length === 0 ? (
                  <p className="px-2 py-1 text-xs text-ink4">nothing yet</p>
                ) : (
                  <EntryList
                    entries={items}
                    meta={(e) => (e.scope === 'day' && e.depth === 0 ? dayMeta(e.logDate) : undefined)}
                    {...list}
                  />
                )}
              </section>
            );
          })}
        </div>
      </main>

      <ErrorLine error={error} onClose={() => setError(null)} />
      <div onClick={(e) => e.stopPropagation()}>
        <RapidLog
          placeholder={monthLabel(target, false)}
          extra={
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-label="month to log into"
              className="h-10 shrink-0 rounded-full border border-line2 bg-paper px-3 text-sm text-ink2 outline-none"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m, false)}
                </option>
              ))}
            </select>
          }
          onLog={(text) => run(() => api.log({ scope: 'month', date: target }, text))}
        />
      </div>
    </div>
  );
}

function dayMeta(key: string): string {
  const { num, weekday } = calendarDay(key);
  return `${num} ${weekday}`;
}
