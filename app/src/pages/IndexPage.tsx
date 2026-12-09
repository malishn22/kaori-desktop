import { useEffect, useState } from 'react';
import { api, type CollectionKind } from '../api';
import { useCollections } from '../collections';
import { Empty, ErrorLine, PageHeader } from '../components/Chrome';

// The index: every collection — projects, lists, habit trackers — in the order the user
// keeps them, with what's open on each. New collections are made here.
export function IndexPage({
  open,
  openSettings,
}: {
  open: (id: string) => void;
  openSettings: () => void;
}) {
  const { collections, refresh } = useCollections();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CollectionKind>('list');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
  }, [refresh]);

  async function attempt(change: () => Promise<unknown>) {
    try {
      await change();
      setError(null);
      await refresh();
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }

  async function create() {
    if (!name.trim()) return;
    let created: string | null = null;
    const ok = await attempt(async () => {
      created = (await api.createCollection(name, kind)).id;
    });
    if (ok) {
      setName('');
      if (created) open(created);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="index"
        subtitle="collections"
        action={
          <button
            type="button"
            aria-label="settings"
            onClick={openSettings}
            className="flex size-9 items-center justify-center rounded-full text-lg text-ink3 hover:bg-paper hover:text-ink"
          >
            ⚙
          </button>
        }
      />

      <main className="flex-1 overflow-y-auto px-3 py-3">
        {collections.length === 0 ? (
          <Empty>no collections yet — start one below for a project, a list, or your habits.</Empty>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {collections.map((c, i) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => open(c.id)}
                  className="flex min-w-0 flex-1 items-baseline gap-3 text-left"
                >
                  <span className="w-5 shrink-0 text-center text-amber">
                    {c.kind === 'habits' ? '▦' : '¶'}
                  </span>
                  <span className="truncate text-[15px] text-ink">{c.name}</span>
                  <span className="shrink-0 text-xs text-ink4">
                    {c.kind === 'habits'
                      ? `${c.entries} habit${c.entries === 1 ? '' : 's'}`
                      : c.openTasks > 0
                        ? `${c.openTasks} open`
                        : `${c.entries} item${c.entries === 1 ? '' : 's'}`}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="move up"
                  disabled={i === 0}
                  onClick={() => void attempt(() => api.moveCollection(c.id, true))}
                  className="rounded px-1.5 text-ink4 hover:text-ink disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="move down"
                  disabled={i === collections.length - 1}
                  onClick={() => void attempt(() => api.moveCollection(c.id, false))}
                  className="rounded px-1.5 text-ink4 hover:text-ink disabled:opacity-30"
                >
                  ↓
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      <ErrorLine error={error} onClose={() => setError(null)} />
      <form
        className="flex items-center gap-2 border-t border-line px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="flex shrink-0 rounded-full border border-line2 bg-paper p-0.5 text-xs">
          {(['list', 'habits'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-full px-3 py-1.5 ${kind === k ? 'bg-amber/15 text-amber' : 'text-ink3'}`}
            >
              {k === 'list' ? '¶ list' : '▦ habits'}
            </button>
          ))}
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={kind === 'list' ? 'new collection…' : 'new habit tracker…'}
          className="h-10 min-w-0 flex-1 rounded-2xl border border-line2 bg-paper px-4 text-[15px] text-ink outline-none placeholder:text-ink4 focus:border-amber/40"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="h-10 shrink-0 rounded-full bg-amber/15 px-4 text-sm text-amber disabled:opacity-40"
        >
          create
        </button>
      </form>
    </div>
  );
}
