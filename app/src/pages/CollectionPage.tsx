import { useCallback, useEffect, useState } from 'react';
import { api, type Collection, type Entry } from '../api';
import { useCollections } from '../collections';
import { useLogPage } from '../journal';
import { EntryList } from '../components/EntryList';
import { RapidLog } from '../components/RapidLog';
import { Empty, ErrorLine, PageHeader } from '../components/Chrome';
import { HabitGrid } from '../components/HabitGrid';

// One collection's page. A list collection is a page of ordinary bullets (logged, nested,
// completed and migrated just like a daily log); a habit tracker shows its habits as a grid.
export function CollectionPage({ id, back }: { id: string; back: () => void }) {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const { refresh } = useCollections();

  const reload = useCallback(async () => {
    const [c, list] = await Promise.all([
      api.collection(id),
      api.place({ scope: 'collection', id }),
    ]);
    setCollection(c);
    setEntries(list);
    // Counts in the index change with every edit here.
    void refresh();
  }, [id, refresh]);

  const { run, error, setError, sel, actionsFor } = useLogPage(reload, entries);

  return (
    <div className="flex h-full flex-col" onClick={sel.clear}>
      <PageHeader
        title={collection?.name ?? ''}
        subtitle={collection?.kind === 'habits' ? 'habit tracker' : 'collection'}
        onPrev={back}
      />
      {collection && (
        <CollectionTools
          collection={collection}
          rename={(name) => run(() => api.renameCollection(id, name))}
          remove={() =>
            void run(() => api.deleteCollection(id)).then((ok) => {
              if (ok) back();
            })
          }
        />
      )}

      <main className="flex-1 overflow-y-auto px-3 py-3">
        {collection?.kind === 'habits' ? (
          <HabitGrid collectionId={id} habits={entries} run={run} />
        ) : entries.length === 0 ? (
          <Empty>an empty page. log what belongs here.</Empty>
        ) : (
          <EntryList entries={entries} sel={sel} run={run} actionsFor={actionsFor} />
        )}
      </main>

      <ErrorLine error={error} onClose={() => setError(null)} />
      <div onClick={(e) => e.stopPropagation()}>
        {collection?.kind === 'habits' ? (
          <HabitInput onAdd={(text) => run(() => api.log({ scope: 'collection', id }, `- ${text}`))} />
        ) : (
          <RapidLog
            placeholder={collection?.name}
            onLog={(text) => run(() => api.log({ scope: 'collection', id }, text))}
          />
        )}
      </div>
    </div>
  );
}

// Rename and delete, tucked under the header. Delete asks twice, since it takes the page's
// bullets with it.
function CollectionTools({
  collection,
  rename,
  remove,
}: {
  collection: Collection;
  rename: (name: string) => Promise<boolean>;
  remove: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(collection.name);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => setName(collection.name), [collection.name]);

  const btn = 'rounded-md px-2.5 py-1 text-xs text-ink3 hover:bg-paper hover:text-ink';
  return (
    <div className="flex items-center justify-center gap-1 border-b border-line py-1.5" onClick={(e) => e.stopPropagation()}>
      {renaming ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void rename(name).then((ok) => ok && setRenaming(false));
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)}
            className="rounded-md bg-paper px-2 py-1 text-sm text-ink outline-none"
          />
          <button type="submit" className={btn}>
            save
          </button>
        </form>
      ) : (
        <button type="button" className={btn} onClick={() => setRenaming(true)}>
          rename
        </button>
      )}
      {confirming ? (
        <>
          <span className="text-xs text-red-300">delete this collection and everything on it?</span>
          <button type="button" className={`${btn} text-red-300`} onClick={remove}>
            yes, delete
          </button>
          <button type="button" className={btn} onClick={() => setConfirming(false)}>
            keep
          </button>
        </>
      ) : (
        <button type="button" className={btn} onClick={() => setConfirming(true)}>
          delete
        </button>
      )}
    </div>
  );
}

function HabitInput({ onAdd }: { onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  return (
    <form
      className="flex items-center gap-2 border-t border-line px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) void onAdd(text.trim()).then((ok) => ok && setText(''));
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="add a habit…"
        className="h-10 min-w-0 flex-1 rounded-2xl border border-line2 bg-paper px-4 text-[15px] text-ink outline-none placeholder:text-ink4 focus:border-amber/40"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        className="h-10 shrink-0 rounded-full bg-amber/15 px-4 text-sm text-amber disabled:opacity-40"
      >
        add
      </button>
    </form>
  );
}
