import { useEffect, useState } from 'react';
import { api, type Entry, type Place } from '../api';
import { useCollections } from '../collections';
import { addMonths, monthLabel, monthStart, today } from '../dates';
import type { Run } from '../journal';
import { MenuItem } from './Menu';
import { MonthPicker } from './Pickers';
import { QuickLog, ReflectionSheet, ReviewQueue, type Choice } from './Reflection';

// The Monthly Reflection's filter (Edition 2 booklet), asked of each open action.
const FILTER = [
  'Is it vital? (rent, taxes…)',
  'Does it matter, to you or someone you love?',
  'Any consequences if you never did it? If none, let it go.',
];

const REVIEWS = 'Reviews';

/**
 * The monthly (or yearly) reflection: every action still open in the month (year) gone by,
 * one at a time through the filter — migrate it to this month's list, schedule it for a later
 * month, move it to a collection, or let it go — then a note on how the period went, kept in a
 * "Reviews" collection.
 */
export function PeriodReflection({
  period,
  onClose,
  run,
}: {
  /** The month ('YYYY-MM-01') or year ('YYYY') being closed. */
  period: { month: string } | { year: number };
  onClose: () => void;
  run: Run;
}) {
  const [items, setItems] = useState<Entry[] | null>(null);
  const { collections, refresh } = useCollections();
  const t = today();
  const thisMonth = monthStart(t);
  const isYear = 'year' in period;
  const label = isYear ? String(period.year) : monthLabel(period.month);

  useEffect(() => {
    const load = async () => {
      if ('year' in period) {
        const [logs, onCollections] = await Promise.all([
          api.openTasksIn(`${period.year}-01-01`, `${period.year + 1}-01-01`),
          api.openCollectionTasks(),
        ]);
        return [...logs, ...onCollections];
      }
      return api.openTasksIn(period.month, addMonths(period.month, 1));
    };
    void load().then(setItems);
    // Loaded once: the period doesn't change while the sheet is open, and the queue is a
    // snapshot anyway.
  }, []);

  const migrate = (e: Entry, to: Place) => run(() => api.migrate(e.id, to, t));
  const choices: Choice[] = [
    {
      label: `Into ${monthLabel(thisMonth, false)}`,
      primary: true,
      act: (e) => migrate(e, { scope: 'month', date: thisMonth }),
    },
    {
      label: 'Let it go',
      danger: true,
      act: (e) => run(() => api.setState(e.id, 'irrelevant')),
    },
  ];

  const logNote = async (text: string) => {
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `- ${label}: ${l}`)
      .join('\n');
    return run(async () => {
      const reviews = collections.find((c) => c.name.toLowerCase() === REVIEWS.toLowerCase());
      const id = reviews?.id ?? (await api.createCollection(REVIEWS, 'list')).id;
      await api.log({ scope: 'collection', id }, lines);
      if (!reviews) await refresh();
    });
  };

  if (!items) return null;
  return (
    <ReflectionSheet
      title={isYear ? `Yearly reflection · ${label}` : `Monthly reflection · ${label}`}
      onClose={onClose}
      steps={[
        {
          title: isYear ? 'Review the year' : 'Review the month',
          why: isYear
            ? 'Everything still open from the year and on your collections. Only what passes the filter comes with you into the new year.'
            : 'Everything still open from the month gone by. Only what passes the filter moves forward.',
          body: (
            <ReviewQueue
              items={items}
              empty={`Nothing left open from ${label}.`}
              questions={FILTER}
              choices={choices}
              extra={(e, next) => (
                <MoreMoves
                  key={e.id}
                  entry={e}
                  onMove={(to) => void migrate(e, to).then((ok) => ok && next())}
                />
              )}
            />
          ),
        },
        {
          title: isYear ? 'The year in a few lines' : 'The month in a few lines',
          why: `What went well, what didn't, what you want more or less of. Kept in your "${REVIEWS}" collection.`,
          body: <QuickLog placeholder="One thought per line" submit={logNote} />,
        },
      ]}
    />
  );
}

/** Schedule into a later month, or move onto a collection. */
function MoreMoves({ entry, onMove }: { entry: Entry; onMove: (to: Place) => void }) {
  const [open, setOpen] = useState<'month' | 'collection' | null>(null);
  const { collections } = useCollections();
  const lists = collections.filter(
    (c) => c.kind === 'list' && !(entry.scope === 'collection' && entry.collectionId === c.id),
  );
  const button = 'px-1 py-1 text-[13px] text-ink3 hover:text-ink pointer-coarse:py-2';
  return (
    <div className="mt-3">
      <div className="flex gap-4">
        <button type="button" className={button} onClick={() => setOpen(open === 'month' ? null : 'month')}>
          Schedule in a month…
        </button>
        {lists.length > 0 && (
          <button type="button" className={button} onClick={() => setOpen(open === 'collection' ? null : 'collection')}>
            To a collection…
          </button>
        )}
      </div>
      {open === 'month' && (
        <MonthPicker min={addMonths(monthStart(today()), 1)} onPick={(m) => onMove({ scope: 'month', date: m })} />
      )}
      {open === 'collection' && (
        <div className="py-1">
          {lists.map((c) => (
            <MenuItem key={c.id} onClick={() => onMove({ scope: 'collection', id: c.id })}>
              {c.name}
            </MenuItem>
          ))}
        </div>
      )}
    </div>
  );
}
