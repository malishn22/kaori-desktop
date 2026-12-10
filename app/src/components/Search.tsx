import { useEffect, useState } from 'react';
import { api, type Entry, type Place } from '../api';
import { useCollections } from '../collections';
import { monthLabel, shortLabel } from '../dates';
import { useGoTo } from '../nav';
import { glyph } from './Bullet';
import { fieldClass } from './Menu';

/** The place a bullet lives in. */
export function placeOf(e: Entry): Place {
  if (e.scope === 'collection') return { scope: 'collection', id: e.collectionId ?? '' };
  return { scope: e.scope, date: e.logDate };
}

/** A bullet shown somewhere else than its page (a search result, a thread): its glyph, its
 * text, where it lives; tapping opens that page. */
export function EntryLink({ entry: e }: { entry: Entry }) {
  const goTo = useGoTo();
  const { byId } = useCollections();
  const where =
    e.scope === 'day'
      ? shortLabel(e.logDate)
      : e.scope === 'month'
        ? monthLabel(e.logDate)
        : (byId.get(e.collectionId ?? '')?.name ?? 'collection');
  return (
    <li>
      <button
        type="button"
        onClick={() => goTo(placeOf(e))}
        className="flex w-full items-start gap-2 rounded-md px-1 py-1.5 text-left hover:bg-field/60 pointer-coarse:py-2"
      >
        <span className="w-4 shrink-0 text-center text-[14px] text-ink3">{glyph(e)}</span>
        <span
          className={`line-clamp-2 min-w-0 flex-1 whitespace-pre-wrap text-[14px] ${
            e.state === 'open' ? 'text-ink' : 'text-ink4'
          } ${e.state === 'irrelevant' ? 'line-through' : ''}`}
        >
          {e.text}
        </span>
        <span className="shrink-0 pt-px text-[12px] text-ink4">{where}</span>
      </button>
    </li>
  );
}

/**
 * The Index's search: the digital form of the paper index's "topic → pages". Every word typed
 * must appear in a bullet (the core matches, ignoring case); tapping a result opens the page
 * it lives on.
 */
export function Search() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Entry[] | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults(null);
      return;
    }
    // Wait for a pause in typing; drop answers to queries already replaced.
    let live = true;
    const t = setTimeout(() => {
      void api.search(query).then((r) => live && setResults(r));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <div className="mb-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search everything"
        aria-label="search"
        className={`${fieldClass} w-full`}
      />
      {results && (
        <div className="mt-2">
          {results.length === 0 ? (
            <p className="px-1 py-2 text-[13px] text-ink4">Nothing found.</p>
          ) : (
            <ul>
              {results.map((e) => (
                <EntryLink key={e.id} entry={e} />
              ))}
            </ul>
          )}
          {results.length > 0 && <div className="mt-2 h-px bg-line" />}
        </div>
      )}
    </div>
  );
}
