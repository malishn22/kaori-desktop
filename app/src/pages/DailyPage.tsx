import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type Entry } from '../api';
import { addDays, longLabel, relativeLabel, shortLabel, today } from '../dates';
import { useLogPage } from '../journal';
import { useComposer } from '../composer';
import { useSwipe } from '../swipe';
import { EntryList } from '../components/EntryList';
import { Earlier, Empty, ErrorLine, PageHeader } from '../components/Chrome';
import { DailyReflection, type DailyMode } from '../components/DailyReflection';

// The daily log: one day's bullets, and — on today — the open tasks left behind on earlier
// days, folded into one line until opened.
export function DailyPage({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [carried, setCarried] = useState<Entry[]>([]);
  const isToday = date === today();
  // The open reflection, if any. Morning before 15:00, evening after (both can be opened).
  const [reflecting, setReflecting] = useState<DailyMode | null>(null);
  const suggested: DailyMode = new Date().getHours() < 15 ? 'morning' : 'evening';

  // The day on screen now. Changing days quickly can leave an earlier day's load (or the reload
  // after a change to it) finishing late; its bullets must not land under the new date.
  const shown = useRef(date);
  useEffect(() => {
    shown.current = date;
  }, [date]);

  const reload = useCallback(async () => {
    const [day, old] = await Promise.all([
      api.day(date),
      date === today() ? api.openTasksBefore(date) : Promise.resolve([]),
    ]);
    if (shown.current !== date) return;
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

  const swipeTo = (days: number) => {
    // A swipe doesn't take focus the way a tap does; a bullet being edited saves on blur.
    (document.activeElement as HTMLElement | null)?.blur();
    sel.clear();
    setDate(addDays(date, days));
  };
  const swipe = useSwipe({ onLeft: () => swipeTo(1), onRight: () => swipeTo(-1) });

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={longLabel(date)}
        // Days without a label keep the empty line, so the bar doesn't resize between days.
        subtitle={relativeLabel(date) ?? '\u00a0'}
        subtitleAccent={isToday}
        onTitle={isToday ? undefined : () => setDate(today())}
        onPrev={() => setDate(addDays(date, -1))}
        onNext={() => setDate(addDays(date, 1))}
      />
      <main className="flex-1 touch-pan-y overflow-x-hidden overflow-y-auto" {...swipe.props}>
        <div ref={swipe.content} className="column px-3 py-2">
          {isToday && (
            <div className="mb-2 flex gap-2 text-[13px]">
              {(['morning', 'evening'] as DailyMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setReflecting(m);
                  }}
                  className={`rounded-full px-3 py-1 pointer-coarse:py-1.5 ${
                    m === suggested ? 'bg-field text-ink2' : 'text-ink4 hover:text-ink3'
                  }`}
                >
                  {m === 'morning' ? '☀ Morning reflection' : '☾ Evening reflection'}
                </button>
              ))}
            </div>
          )}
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
      {reflecting && (
        <DailyReflection
          mode={reflecting}
          date={date}
          earlier={carried}
          today={entries}
          run={run}
          onClose={() => setReflecting(null)}
        />
      )}
    </div>
  );
}
