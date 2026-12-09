import { useEffect, useRef, useState } from 'react';
import type { Entry } from '../api';
import type { Anchor } from './Menu';
import { Bullet } from './Bullet';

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
// a long-press or right-click opens. (Android's WebView reports a long-press as a context menu
// event too, so one handler serves both.)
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

  const faded = entry.state !== 'open';
  const textTone = faded ? 'text-ink4' : entry.kind === 'task' ? 'text-ink' : 'text-ink2';

  return (
    <li>
      <div
        data-entry={entry.id}
        tabIndex={0}
        onFocus={onSelect}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect();
          onMenu({ x: e.clientX, y: e.clientY });
        }}
        className={`no-callout flex items-start gap-2 rounded-md py-1.5 pr-2 outline-none ${
          selected && !editing ? 'bg-field/60' : ''
        }`}
        style={{ paddingLeft: 2 + entry.depth * 18 }}
      >
        <span className="w-2.5 shrink-0 pt-px text-right text-[12px] text-accent" aria-hidden>
          {entry.priority ? '*' : entry.inspiration ? '!' : ''}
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
            {entry.text}
          </span>
        )}
        {meta && !editing && (
          <span className="shrink-0 pt-px text-[12px] leading-[22px] text-ink4">{meta}</span>
        )}
      </div>
    </li>
  );
}
