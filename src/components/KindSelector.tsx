import { KIND_COLORS, NOTE_KINDS, type EntryKind } from 'kaori-core';
import { KindSymbol } from './KindSymbol';

type Props = {
  selected: EntryKind;
  onSelect: (kind: EntryKind) => void;
  /** Offer "action" too. It is a Task, so choosing it takes more than storing a kind. */
  withAction?: boolean;
};

export function KindSelector({ selected, onSelect, withAction = false }: Props) {
  const kinds: EntryKind[] = withAction ? ['action', ...NOTE_KINDS] : NOTE_KINDS;
  return (
    <div className="flex flex-wrap gap-1.5">
      {kinds.map((kind) => {
        const active = kind === selected;
        const color = KIND_COLORS[kind];
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(kind)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] active:opacity-70 ${
              active ? '' : 'border-line2 text-ink2 hover:text-ink'
            }`}
            style={active ? { color, borderColor: `${color}55`, backgroundColor: `${color}1f` } : undefined}
          >
            <KindSymbol kind={kind} size={12} />
            {kind}
          </button>
        );
      })}
    </div>
  );
}
