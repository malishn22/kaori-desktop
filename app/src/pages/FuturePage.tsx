import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addMonths, calendarDay, monthLabel, monthStart, today } from '../dates';
import { useLogPage } from '../journal';
import { useComposer } from '../composer';
import { EntryList } from '../components/EntryList';
import { ErrorLine, PageHeader, SectionTitle } from '../components/Chrome';
import { Select } from '../components/Pickers';
import { PeriodReflection } from '../components/PeriodReflection';

/** How many months ahead are always shown, even when empty, so there is somewhere to write. */
const SHOWN_MONTHS = 6;

// The future log: the months after this one, with what's planned for each — things for the
// month in general, and things already pinned to a day (shown with their date).
export function FuturePage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const first = addMonths(monthStart(today()), 1);
  const [target, setTarget] = useState(first);

  const reload = useCallback(async () => {
    setEntries(await api.future(addMonths(monthStart(today()), 1)));
  }, []);

  const { run, error, setError, sel, actionsFor } = useLogPage(reload, entries);
  // The yearly reflection: in December for the year ending, in January for the one just gone.
  const now = new Date();
  const reviewYear =
    now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : null;
  const [reflecting, setReflecting] = useState(false);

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

  const label = (m: string) => monthLabel(m, m.slice(0, 4) !== today().slice(0, 4));

  useComposer(
    useMemo(
      () => ({
        placeholder: `Add to ${label(target)}`,
        extra: (
          <Select
            label="month"
            value={target}
            onChange={setTarget}
            options={months.map((m) => ({ value: m, label: label(m) }))}
          />
        ),
        submit: (text: string) => run(() => api.log({ scope: 'month', date: target }, text)),
      }),
      [target, months, run],
    ),
  );

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader title="Future log" />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 pb-4">
          {reviewYear !== null && (
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                setReflecting(true);
              }}
              className="mb-1 mt-2 rounded-full bg-field px-3 py-1 text-[13px] text-ink2 hover:text-ink pointer-coarse:py-1.5"
            >
              Reflect on {reviewYear}
            </button>
          )}
          <div className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-3">
            {months.map((m) => {
              const items = byMonth.get(m) ?? [];
              return (
                <section key={m} className="mb-1">
                  <SectionTitle>{label(m)}</SectionTitle>
                  {items.length === 0 ? (
                    <p className="px-1 py-1 text-[13px] text-ink4">—</p>
                  ) : (
                    <EntryList
                      entries={items}
                      sel={sel}
                      run={run}
                      actionsFor={actionsFor}
                      meta={(e) => (e.scope === 'day' && e.depth === 0 ? dayMeta(e.logDate) : undefined)}
                    />
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
      {reflecting && reviewYear !== null && (
        <PeriodReflection period={{ year: reviewYear }} run={run} onClose={() => setReflecting(false)} />
      )}
    </div>
  );
}

function dayMeta(key: string): string {
  const { num, weekday } = calendarDay(key);
  return `${weekday} ${num}`;
}
