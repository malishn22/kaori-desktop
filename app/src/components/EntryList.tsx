import { api, type Entry } from '../api';
import type { Run, Selection } from '../journal';
import { useCollections } from '../collections';
import { shortLabel } from '../dates';
import { ActionBar, type Actions } from './ActionBar';
import { EntryRow } from './EntryRow';

type Props = {
  entries: Entry[];
  sel: Selection;
  run: Run;
  actionsFor: (e: Entry) => Actions;
  /** Optional small label after a bullet's text (e.g. the day it was logged). */
  meta?: (e: Entry) => string | undefined;
  /** Render every bullet at top level (for lists gathered from several places). */
  flat?: boolean;
};

/** '⏰ 14:30', with the date when it isn't the bullet's own day. */
function reminder(e: Entry): string | undefined {
  if (!e.remindAt || e.state !== 'open') return undefined;
  const [date, time] = e.remindAt.split('T');
  const hm = time.slice(0, 5);
  return date === e.logDate && e.scope === 'day' ? `⏰ ${hm}` : `⏰ ${shortLabel(date)} ${hm}`;
}

export function EntryList({ entries, sel, run, actionsFor, meta, flat }: Props) {
  const { byId } = useCollections();
  // A dated bullet that belongs to a collection shows the collection's name.
  const label = (e: Entry) =>
    e.scope !== 'collection' && e.collectionId ? byId.get(e.collectionId)?.name : undefined;
  return (
    <ul>
      {entries.map((e) => {
        const entry = flat ? { ...e, depth: 0 } : e;
        return (
          <EntryRow
            key={e.id}
            entry={entry}
            meta={[meta?.(e), label(e), reminder(e)].filter(Boolean).join(' · ') || undefined}
            selected={sel.selected === e.id}
            editing={sel.editing === e.id}
            onSelect={() => sel.select(e.id)}
            onStartEdit={() => sel.edit(e.id)}
            onStopEdit={() => sel.edit(null)}
            onToggle={() => void run(() => api.setState(e.id, e.state === 'done' ? 'open' : 'done'))}
            onEdit={(text) => void run(() => api.editText(e.id, text))}
            actions={
              <ActionBar entry={e} actions={actionsFor(e)} onEdit={() => sel.edit(e.id)} />
            }
          />
        );
      })}
    </ul>
  );
}
