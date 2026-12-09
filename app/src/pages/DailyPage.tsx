import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addDays, longLabel, relativeLabel, shortLabel, today } from '../dates';
import { useLogPage } from '../journal';
import { useComposer } from '../composer';
import { EntryList } from '../components/EntryList';
import { Earlier, Empty, ErrorLine, PageHeader } from '../components/Chrome';

// The daily log: one day's bullets, and — on today — the open tasks left behind on earlier
// days, folded into one line until opened.
export function DailyPage({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [carried, setCarried] = useState<Entry[]>([]);
  const isToday = date === today();

  const reload = useCallback(async () => {
    const [day, old] = await Promise.all([
      api.day(date),
      date === today() ? api.openTasksBefore(date) : Promise.resolve([]),
    ]);
    setEntries(day);
    setCarried(old);
  }, [date]);

  const visible = useMemo(() => [...carried, ...entries], [carried, entries]);
  const { run, error, setError, sel, actionsFor } = useLogPage(reload, visible);
  const list = { sel, run, actionsFor };

  useComposer(
    useMemo(
      () => ({
        placeholder: isToday ? 'Log to today' : `Log to ${shortLabel(date)}`,
        submit: (text: string) => run(() => api.log({ scope: 'day', date }, text)),
      }),
      [date, isToday, run],
    ),
  );

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={longLabel(date)}
        subtitle={relativeLabel(date)}
        subtitleAccent={isToday}
        onTitle={isToday ? undefined : () => setDate(today())}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
      />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 py-2">
          {isToday && carried.length > 0 && (
            <Earlier count={carried.length} label="from earlier">
              <EntryList entries={carried} flat meta={(e) => shortLabel(e.logDate)} {...list} />
            </Earlier>
          )}
          {entries.length === 0 ? (
            <Empty>{isToday ? 'Nothing logged yet today.' : 'Nothing logged this day.'}</Empty>
          ) : (
            <EntryList entries={entries} {...list} />
          )}
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
    </div>
  );
}
