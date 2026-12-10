import { useEffect, useMemo, useState } from 'react';
import { api, type CollectionKind, type CollectionSummary } from '../api';
import { useCollections } from '../collections';
import { useComposer } from '../composer';
import { Empty, ErrorLine, HeaderButton, PageHeader } from '../components/Chrome';
import { Menu, MenuItem, type Anchor } from '../components/Menu';
import { useLongPress } from '../longPress';
import { Search } from '../components/Search';

/** Names that make a list a gratitude log (see CollectionPage). */
export const GRATITUDE = /gratitude|grateful|thank/i;

// The index: every collection in the order the user keeps them. New ones come from the +.
export function IndexPage({
  open,
  openSettings,
}: {
  open: (id: string) => void;
  openSettings: () => void;
}) {
  const { collections, refresh } = useCollections();
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ c: CollectionSummary; i: number; at: Anchor } | null>(null);
  const press = useLongPress<{ c: CollectionSummary; i: number }>((at, x) => setMenu({ ...x, at }));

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

  useComposer(
    useMemo(
      () => ({
        placeholder: 'Name the new collection',
        chips: [
          { id: 'list', label: 'List' },
          { id: 'habits', label: 'Habit tracker' },
          { id: 'mood', label: 'Mood tracker' },
          { id: 'gratitude', label: 'Gratitude log' },
        ],
        submit: async (name: string, kind: string) => {
          let id: string | null = null;
          // A gratitude log is a list whose name says so (its page then prompts for gratitude).
          const gratitude = kind === 'gratitude';
          const title = gratitude && !GRATITUDE.test(name) ? `Gratitude: ${name.trim()}` : name;
          const ok = await attempt(async () => {
            id = (await api.createCollection(title, gratitude ? 'list' : (kind as CollectionKind))).id;
          });
          if (ok && id) open(id);
          return ok;
        },
      }),
      // attempt only uses stable setters and refresh, so open is the one dependency.
      [open],
    ),
  );

  const count = (c: CollectionSummary) =>
    c.kind === 'mood'
      ? 'moods'
      : c.kind === 'habits'
      ? `${c.entries} habit${c.entries === 1 ? '' : 's'}`
      : c.openTasks > 0
        ? `${c.openTasks} open`
        : String(c.entries);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Index"
        right={
          <HeaderButton label="settings" onClick={openSettings}>
            ⚙
          </HeaderButton>
        }
      />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 py-2">
          <Search />
          {collections.length === 0 ? (
            <Empty>No collections yet. Use + to start one for a project, a list, or your habits.</Empty>
          ) : (
            <ul>
              {collections.map((c, i) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => open(c.id)}
                    {...press({ c, i })}
                    className="no-callout flex w-full items-baseline justify-between gap-3 rounded-md px-1 py-2 text-left hover:bg-field/60"
                  >
                    <span className="truncate text-[14px] text-ink xl:text-[15px]">{c.name}</span>
                    <span className="shrink-0 text-[12px] text-ink4">{count(c)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
      {menu && (
        <Menu at={menu.at} title={menu.c.name} onClose={() => setMenu(null)}>
          <MenuItem onClick={() => (setMenu(null), open(menu.c.id))}>Open</MenuItem>
          {menu.i > 0 && (
            <MenuItem onClick={() => (setMenu(null), void attempt(() => api.moveCollection(menu.c.id, true)))}>
              Move up
            </MenuItem>
          )}
          {menu.i < collections.length - 1 && (
            <MenuItem onClick={() => (setMenu(null), void attempt(() => api.moveCollection(menu.c.id, false)))}>
              Move down
            </MenuItem>
          )}
        </Menu>
      )}
    </div>
  );
}
