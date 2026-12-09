import { useEffect, useRef, useState } from 'react';
import type { Entry } from '../api';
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
  /** Rendered under the row while it is selected. */
  actions?: React.ReactNode;
  /** Extra label shown after the text (e.g. the original date in the carried-over list). */
  meta?: string;
};

// One bullet. First tap selects it (showing its actions); tapping a selected bullet edits it.
export function EntryRow({
  entry,
  selected,
  editing,
  onSelect,
  onStartEdit,
  onStopEdit,
  onToggle,
  onEdit,
  actions,
  meta,
}: Props) {
  const [draft, setDraft] = useState(entry.text);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(entry.text);
      inputRef.current?.focus();
    }
  }, [editing, entry.text]);

  function commit() {
    onStopEdit();
    if (draft.trim() && draft.trim() !== entry.text) onEdit(draft);
  }

  const struck = entry.state === 'irrelevant';
  const faded = entry.state !== 'open';

  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation(); // the page deselects on outside clicks
          if (selected) onStartEdit();
          else onSelect();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !editing) {
            e.preventDefault();
            if (selected) onStartEdit();
            else onSelect();
          }
        }}
        className={`flex items-start gap-1 rounded-lg py-0.5 pr-2 outline-none transition-colors ${
          selected ? 'bg-paper' : 'hover:bg-bg2'
        }`}
        style={{ paddingLeft: 4 + entry.depth * 22 }}
      >
        <span className="flex w-6 shrink-0 justify-end pt-1 text-xs text-amber" aria-hidden>
          {entry.priority ? '*' : ''}
          {entry.inspiration ? '!' : ''}
        </span>
        <Bullet entry={entry} onToggle={onToggle} />
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') onStopEdit();
            }}
            className="min-w-0 flex-1 bg-transparent py-1 text-[15px] text-ink outline-none"
          />
        ) : (
          <span
            className={`min-w-0 flex-1 whitespace-pre-wrap break-words py-1 text-[15px] ${
              faded ? 'text-ink3' : 'text-ink'
            } ${struck ? 'line-through decoration-ink4' : ''}`}
          >
            {entry.text}
            {meta && <span className="ml-2 text-xs text-ink4">{meta}</span>}
          </span>
        )}
      </div>
      {selected && !editing && actions}
    </li>
  );
}
