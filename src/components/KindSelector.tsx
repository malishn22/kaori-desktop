import { KIND_COLORS, NOTE_KINDS, type NoteKind } from 'kaori-core';
import { KindSymbol } from './KindSymbol';

type Props = {
  selected: NoteKind;
  onSelect: (kind: NoteKind) => void;
};

export function KindSelector({ selected, onSelect }: Props) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {NOTE_KINDS.map((kind) => {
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
