import { KIND_COLORS, type EntryKind } from 'kaori-core';

type Props = {
  kind: EntryKind;
  size?: number;
};

// An entry's bullet: • action, ○ experience, – note, = mood. Same shapes as kaori-app's
// KindSymbol.tsx, drawn rather than typed so they don't depend on the font.
export function KindSymbol({ kind, size = 14 }: Props) {
  const color = KIND_COLORS[kind];
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const };

  return (
    <svg width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={kind} className="shrink-0">
      {kind === 'action' && <circle cx={7} cy={7} r={3.2} fill={color} />}
      {kind === 'experience' && <circle cx={7} cy={7} r={4} fill="none" stroke={color} strokeWidth={1.8} />}
      {kind === 'note' && <path d="M2.5 7h9" {...line} />}
      {kind === 'mood' && <path d="M2.5 4.8h9M2.5 9.2h9" {...line} />}
    </svg>
  );
}
