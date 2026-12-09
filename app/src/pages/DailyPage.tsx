import { useCallback, useMemo, useState } from 'react';
import { api, type Entry } from '../api';
import { addDays, longLabel, relativeLabel, shortLabel, today } from '../dates';
import { useLogPage } from '../journal';
import { EntryList } from '../components/EntryList';
import { RapidLog } from '../components/RapidLog';
import { BackTo, Carried, Empty, ErrorLine, PageHeader } from '../components/Chrome';

// The daily log: one day's bullets, and — on today — the open tasks left behind on earlier
// days, ready to be carried forward or let go.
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

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={longLabel(date)}
        subtitle={relativeLabel(date)}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
      />
      {!isToday && <BackTo label="back to today" onClick={() => setDate(today())} />}

      <main className="flex-1 overflow-y-auto px-3 py-3">
        {isToday && carried.length > 0 && (
          <Carried title={`from earlier · ${carried.length} open`}>
            <EntryList entries={carried} flat meta={(e) => shortLabel(e.logDate)} {...list} />
          </Carried>
        )}
        {entries.length === 0 ? (
          <Empty>{isToday ? 'a blank page. log the first thing.' : 'nothing logged this day.'}</Empty>
        ) : (
          <EntryList entries={entries} {...list} />
        )}
      </main>

      <ErrorLine error={error} onClose={() => setError(null)} />
      <div onClick={(e) => e.stopPropagation()}>
        <RapidLog
          placeholder={isToday ? undefined : shortLabel(date)}
          onLog={(text) => run(() => api.log({ scope: 'day', date }, text))}
        />
      </div>
    </div>
  );
}
