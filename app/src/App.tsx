import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type Entry } from './api';
import { addDays, longLabel, relativeLabel, shortLabel, today } from './dates';
import { EntryRow } from './components/EntryRow';
import { ActionBar, type Actions } from './components/ActionBar';
import { RapidLog } from './components/RapidLog';

// The daily log: one day's bullets, an input to log more, and — on today — the open tasks
// left behind on earlier days, ready to be carried forward or let go.
export function App() {
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [carried, setCarried] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isToday = date === today();

  const load = useCallback(async () => {
    const [day, old] = await Promise.all([
      api.day(date),
      date === today() ? api.openTasksBefore(date) : Promise.resolve([]),
    ]);
    setEntries(day);
    setCarried(old);
  }, [date]);

  useEffect(() => {
    setSelected(null);
    setEditing(null);
    load().catch((e) => setError(String(e)));
  }, [load]);

  /** Run a journal change, then re-read the day. Errors from the core are shown as-is. */
  const run = useCallback(
    async (change: () => Promise<unknown>): Promise<boolean> => {
      try {
        await change();
        setError(null);
        await load();
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      }
    },
    [load],
  );

  const all = useMemo(() => [...carried, ...entries], [carried, entries]);

  const actionsFor = useCallback(
    (e: Entry): Actions => ({
      setState: (state) => void run(() => api.setState(e.id, state)),
      setKind: (kind) => void run(() => api.setKind(e.id, kind)),
      togglePriority: () => void run(() => api.setPriority(e.id, !e.priority)),
      toggleInspiration: () => void run(() => api.setInspiration(e.id, !e.inspiration)),
      migrate: (target) =>
        void run(() => api.migrate(e.id, target, today())).then(() => setSelected(null)),
      indent: () => void run(() => api.indent(e.id)),
      outdent: () => void run(() => api.outdent(e.id)),
      move: (up) => void run(() => api.reorder(e.id, up)),
      edit: () => setEditing(e.id),
      remove: () => void run(() => api.remove(e.id)).then(() => setSelected(null)),
    }),
    [run],
  );

  // Keyboard, when a bullet is selected and nothing is being typed.
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      const target = ev.target as HTMLElement;
      if (target.closest('input, textarea') || !selected) return;
      const entry = all.find((x) => x.id === selected);
      if (!entry) return;
      const a = actionsFor(entry);
      const i = all.indexOf(entry);
      const handled = (() => {
        if (ev.key === 'Tab') return ev.shiftKey ? a.outdent() : a.indent(), true;
        if (ev.altKey && ev.key === 'ArrowUp') return a.move(true), true;
        if (ev.altKey && ev.key === 'ArrowDown') return a.move(false), true;
        if (ev.key === 'ArrowUp') return setSelected(all[Math.max(0, i - 1)].id), true;
        if (ev.key === 'ArrowDown')
          return setSelected(all[Math.min(all.length - 1, i + 1)].id), true;
        if (ev.key === 'x' && entry.kind === 'task' && ['open', 'done'].includes(entry.state))
          return a.setState(entry.state === 'done' ? 'open' : 'done'), true;
        if (ev.key === 'Delete') return a.remove(), true;
        if (ev.key === 'Escape') return setSelected(null), true;
        return false;
      })();
      if (handled) ev.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [all, selected, actionsFor]);

  function row(e: Entry, meta?: string) {
    return (
      <EntryRow
        key={e.id}
        entry={e}
        meta={meta}
        selected={selected === e.id}
        editing={editing === e.id}
        onSelect={() => {
          setSelected(e.id);
          setEditing(null);
        }}
        onStartEdit={() => setEditing(e.id)}
        onStopEdit={() => setEditing(null)}
        onToggle={() =>
          void run(() => api.setState(e.id, e.state === 'done' ? 'open' : 'done'))
        }
        onEdit={(text) => void run(() => api.editText(e.id, text))}
        actions={<ActionBar entry={e} actions={actionsFor(e)} />}
      />
    );
  }

  const relative = relativeLabel(date);

  return (
    <div className="flex h-full flex-col" onClick={() => setSelected(null)}>
      <header
        className="flex items-center gap-2 border-b border-line px-5 pb-3"
        style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)' }}
      >
        <button
          type="button"
          aria-label="previous day"
          onClick={() => setDate(addDays(date, -1))}
          className="flex size-9 items-center justify-center rounded-full text-xl text-ink3 hover:bg-paper hover:text-ink"
        >
          ‹
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate font-kalam text-2xl font-bold text-cream">{longLabel(date)}</h1>
          <p className="h-4 text-xs text-ink4">{relative ?? ''}</p>
        </div>
        <button
          type="button"
          aria-label="next day"
          onClick={() => setDate(addDays(date, 1))}
          className="flex size-9 items-center justify-center rounded-full text-xl text-ink3 hover:bg-paper hover:text-ink"
        >
          ›
        </button>
      </header>

      {!isToday && (
        <button
          type="button"
          onClick={() => setDate(today())}
          className="mx-auto mt-2 rounded-full border border-line2 px-3 py-1 text-xs text-ink3 hover:text-ink"
        >
          back to today
        </button>
      )}

      <main className="flex-1 overflow-y-auto px-3 py-3">
        {isToday && carried.length > 0 && (
          <section className="mb-4">
            <h2 className="mb-1 px-2 text-xs uppercase tracking-wider text-ink4">
              from earlier · {carried.length} open
            </h2>
            <ul className="rounded-xl border border-line bg-bg2/60 py-1">
              {carried.map((e) => row({ ...e, depth: 0 }, shortLabel(e.logDate)))}
            </ul>
          </section>
        )}

        {entries.length === 0 ? (
          <p className="mt-16 text-center font-kalam text-lg text-ink4">
            {isToday ? 'a blank page. log the first thing.' : 'nothing logged this day.'}
          </p>
        ) : (
          <ul>{entries.map((e) => row(e))}</ul>
        )}
      </main>

      {error && (
        <div
          role="alert"
          onClick={() => setError(null)}
          className="mx-4 mb-2 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      <div onClick={(e) => e.stopPropagation()} style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <RapidLog onLog={(text) => run(() => api.log(date, text))} />
      </div>
    </div>
  );
}
