import { useCallback, useMemo, useState } from 'react';
import { api, type Collection, type Entry } from '../api';
import { useCollections } from '../collections';
import { useLogPage } from '../journal';
import { syncPhoneReminders } from '../phoneReminders';
import { useComposer } from '../composer';
import { EntryList } from '../components/EntryList';
import { Empty, ErrorLine, HeaderButton, PageHeader, SectionTitle } from '../components/Chrome';
import { EntryLink } from '../components/Search';
import { Menu, MenuDivider, MenuField, MenuItem, fieldClass, type Anchor } from '../components/Menu';
import { HabitGrid } from '../components/HabitGrid';
import { MoodGrid } from '../components/MoodGrid';
import { GRATITUDE } from './IndexPage';

// One collection's page. A list is a page of ordinary bullets; a habit tracker shows its habits
// as a month grid. Rename and delete live in the ⋯ menu.
export function CollectionPage({ id, back }: { id: string; back: () => void }) {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  // Bullets elsewhere threaded to this collection.
  const [threads, setThreads] = useState<Entry[]>([]);
  const [menu, setMenu] = useState<Anchor | null>(null);
  const { refresh } = useCollections();

  const reload = useCallback(async () => {
    const [c, list, here] = await Promise.all([
      api.collection(id),
      api.place({ scope: 'collection', id }),
      api.threadsTo(id),
    ]);
    setCollection(c);
    setEntries(list);
    setThreads(here);
    // Counts in the index change with every edit here.
    void refresh();
  }, [id, refresh]);

  const { run, error, setError, sel, actionsFor } = useLogPage(reload, entries);
  const habits = collection?.kind === 'habits';
  const mood = collection?.kind === 'mood';
  // A list named for gratitude (the Index's "Gratitude log") prompts for it.
  const gratitude = !!collection && GRATITUDE.test(collection.name);

  // Not through `run`: it re-reads this page after a change, and this page's collection is
  // gone — the re-read failed with "not found" and kept the page open.
  async function removeCollection() {
    try {
      await api.deleteCollection(id);
    } catch (e) {
      setError(String(e));
      return;
    }
    syncPhoneReminders(); // reminders on its bullets go with it
    await refresh();
    back();
  }

  useComposer(
    useMemo(
      () =>
        // A mood tracker is set day by day on its grid: no composer.
        !collection || mood
          ? null
          : {
              placeholder: habits
                ? 'Add a habit'
                : gratitude
                  ? "Something you're grateful for"
                  : `Add to ${collection.name}`,
              // A habit is a plain line: no kind to choose.
              chips: habits ? [{ id: 'habit', label: 'Habit' }] : undefined,
              submit: (text: string) =>
                run(() => api.log({ scope: 'collection', id }, habits ? `- ${text}` : text)),
            },
      [collection, habits, mood, gratitude, id, run],
    ),
  );

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={collection?.name ?? ''}
        subtitle={habits ? 'Habit tracker' : mood ? 'Mood tracker' : null}
        onPrev={back}
        right={
          <HeaderButton
            label="collection menu"
            onClick={(e) => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMenu({ x: r.right - 256, y: r.bottom + 4 });
            }}
          >
            ⋯
          </HeaderButton>
        }
      />
      <main className="flex-1 overflow-y-auto">
        <div className="column px-3 py-2">
          {mood ? (
            <MoodGrid collectionId={id} run={run} />
          ) : habits ? (
            <HabitGrid collectionId={id} habits={entries} run={run} />
          ) : entries.length === 0 ? (
            <Empty>Nothing here yet. Use + to add to this collection.</Empty>
          ) : (
            <EntryList entries={entries} sel={sel} run={run} actionsFor={actionsFor} />
          )}
          {threads.length > 0 && (
            <section>
              <SectionTitle>Threads here</SectionTitle>
              <ul>
                {threads.map((e) => (
                  <EntryLink key={e.id} entry={e} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
      <ErrorLine error={error} onClose={() => setError(null)} />
      {menu && collection && (
        <CollectionMenu
          at={menu}
          collection={collection}
          onClose={() => setMenu(null)}
          rename={(name) => run(() => api.renameCollection(id, name))}
          remove={() => void removeCollection()}
        />
      )}
    </div>
  );
}

function CollectionMenu({
  at,
  collection,
  onClose,
  rename,
  remove,
}: {
  at: Anchor;
  collection: Collection;
  onClose: () => void;
  rename: (name: string) => Promise<boolean>;
  remove: () => void;
}) {
  const [name, setName] = useState(collection.name);
  const [confirm, setConfirm] = useState(false);
  const save = () => void rename(name).then((ok) => ok && onClose());
  return (
    <Menu at={at} title={collection.name} onClose={onClose}>
      <MenuField>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          aria-label="name"
          className={fieldClass}
        />
        <button
          type="button"
          onClick={save}
          disabled={!name.trim() || name.trim() === collection.name}
          className="rounded-lg px-2 py-1 text-[13px] text-accent disabled:text-ink4"
        >
          Rename
        </button>
      </MenuField>
      <MenuDivider />
      <MenuItem danger onClick={() => (confirm ? remove() : setConfirm(true))}>
        {confirm ? 'Tap again to delete it and everything on it' : 'Delete collection'}
      </MenuItem>
    </Menu>
  );
}
