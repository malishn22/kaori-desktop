import { useEffect, useRef, useState } from 'react';
import type { Entry } from '../api';
import type { Anchor } from './Menu';
import { Bullet } from './Bullet';
import { LinkedText } from './LinkedText';
import { useSignifiers } from '../signifiers';
import { useCollections } from '../collections';
import { useGoTo } from '../nav';
import { EXPLORE } from './Bullet';
import { useLongPress } from '../longPress';

type Props = {
  entry: Entry;
  selected: boolean;
  editing: boolean;
  onSelect: () => void;
  onStartEdit: () => void;
  onStopEdit: () => void;
  onToggle: () => void;
  onEdit: (text: string) => void;
  /** Long-press (touch) or right-click: open the bullet's menu at this point. */
  onMenu: (at: Anchor) => void;
  /** Small text after the bullet's text (its day, a collection, a reminder). */
  meta?: string;
};

// One bullet. The glyph ticks a task; the text edits in place; everything else is in the menu
// a long-press or right-click opens (src/longPress.ts).
export function EntryRow({
  entry,
  selected,
  editing,
  onSelect,
  onStartEdit,
  onStopEdit,
  onToggle,
  onEdit,
  onMenu,
  meta,
}: Props) {
  const [draft, setDraft] = useState(entry.text);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const press = useLongPress((at) => {
    onSelect();
    onMenu(at);
  });

  useEffect(() => {
    if (editing) {
      setDraft(entry.text);
      const el = inputRef.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing, entry.text]);

  function commit() {
    onStopEdit();
    if (draft.trim() && draft.trim() !== entry.text) onEdit(draft);
  }

  // Signifiers in front of the bullet: the method's own, then the user's.
  const { byId } = useSignifiers();
  const { byId: collectionsById } = useCollections();
  const goTo = useGoTo();
  const thread = entry.threadId ? collectionsById.get(entry.threadId) : undefined;
  const marks = [
    entry.priority && { symbol: '*', meaning: 'priority' },
    entry.inspiration && { symbol: '!', meaning: 'inspiration' },
    entry.explore && { symbol: EXPLORE, meaning: 'explore' },
    ...entry.signs.map((id) => byId.get(id)),
  ].filter((m): m is { symbol: string; meaning: string } => !!m);

  const faded = entry.state !== 'open';
  const textTone = faded ? 'text-ink4' : entry.kind === 'task' ? 'text-ink' : 'text-ink2';

  return (
    <li>
      <div
        data-entry={entry.id}
        tabIndex={0}
        onFocus={onSelect}
        onClick={(e) => e.stopPropagation()}
        {...(editing ? {} : press())}
        className={`no-callout flex items-start gap-2 rounded-md py-1.5 pr-2 outline-none ${
          selected && !editing ? 'bg-field/60' : ''
        }`}
        style={{ paddingLeft: 2 + entry.depth * 18 }}
      >
        <span
          className="min-w-2.5 shrink-0 whitespace-nowrap pt-px text-right text-[12px] text-accent"
          title={marks.map((m) => m.meaning).join(', ') || undefined}
        >
          {marks.map((m) => m.symbol).join('')}
        </span>
        <Bullet entry={entry} onToggle={onToggle} />
        {editing ? (
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                commit();
              }
              if (e.key === 'Escape') onStopEdit();
            }}
            className="min-w-0 flex-1 resize-none bg-transparent text-[14px] leading-[22px] xl:text-[15px] text-ink outline-none"
            style={{ fieldSizing: 'content' } as React.CSSProperties}
          />
        ) : (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
              onStartEdit();
            }}
            className={`min-w-0 flex-1 cursor-text whitespace-pre-wrap break-words text-[14px] leading-[22px] xl:text-[15px] ${textTone} ${
              entry.state === 'irrelevant' ? 'line-through decoration-ink4' : ''
            }`}
          >
            <LinkedText text={entry.text} links={entry.links} />
          </span>
        )}
        {thread && !editing && (
          <button
            type="button"
            onClick={(ev) => {
              ev.stopPropagation();
              goTo({ scope: 'collection', id: thread.id });
            }}
            className="max-w-[40%] shrink-0 truncate pt-px text-[12px] leading-[22px] text-accent/80 hover:text-accent"
            title={`Threaded to ${thread.name}`}
          >
            → {thread.name}
          </button>
        )}
        {meta && !editing && (
          <span className="shrink-0 pt-px text-[12px] leading-[22px] text-ink4">{meta}</span>
        )}
      </div>
    </li>
  );
}
