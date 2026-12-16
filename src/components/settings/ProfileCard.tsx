import { useRef, useState } from 'react';
import { GrainOverlay } from '../GrainOverlay';
import { CARD_TILTS } from '../../constants/cardTilts';

type Stats = {
  notes: number;
  tasks: number;
  routines: number;
  folders: number;
  daysActive: number;
};

type Props = {
  profile: { name: string; initial: string };
  updateName: (name: string) => unknown;
  stats: Stats;
};

// Desktop equivalent of kaori-app's ProfileCard.tsx + profile.tsx's inline-edit name
// field. Mobile uses a dedicated useInlineEdit hook for this; no such hook exists here,
// so this follows NoteDetail.tsx's plain view/edit mode-toggle convention instead —
// same amount of machinery, no new shared abstraction needed for one field.
export function ProfileCard({ profile, updateName, stats }: Props) {
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [draft, setDraft] = useState(profile.name);
  const inputRef = useRef<HTMLInputElement>(null);

  function startEdit() {
    setDraft(profile.name);
    setMode('edit');
  }

  function commit() {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== profile.name) updateName(trimmed);
    setMode('view');
  }

  return (
    <div
      className="relative mb-8 overflow-hidden rounded-hero border border-line bg-paper p-4 shadow-card"
      style={{ transform: `rotate(${CARD_TILTS[0]}deg)` }}
    >
      <GrainOverlay />
      <div className="relative flex items-center gap-3.5">
        <div
          className="flex size-12 items-center justify-center rounded-hero text-lg font-kalam font-bold text-bg"
          style={{ background: 'linear-gradient(135deg, var(--color-amber) 0%, var(--color-ink3) 100%)' }}
        >
          {profile.initial}
        </div>
        <div className="flex-1">
          {mode === 'edit' ? (
            <input
              ref={inputRef}
              autoFocus
              value={draft}
              maxLength={30}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') setMode('view');
              }}
              className="w-full rounded-lg border border-line2 bg-transparent px-2 py-1 text-base text-ink outline-none"
            />
          ) : (
            <button type="button" onClick={startEdit} className="text-left">
              <p className="text-base text-ink">{profile.name}</p>
              <p className="text-xs text-ink4">tap your name to rename</p>
            </button>
          )}
        </div>
      </div>

      <div className="relative mt-4 grid grid-cols-5 gap-2 text-center">
        <StatTile label="notes" value={stats.notes} />
        <StatTile label="actions" value={stats.tasks} />
        <StatTile label="routines" value={stats.routines} />
        <StatTile label="folders" value={stats.folders} />
        <StatTile label="days active" value={stats.daysActive} />
      </div>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line py-2.5">
      <p className="text-sm text-cream">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-ink4">{label}</p>
    </div>
  );
}
