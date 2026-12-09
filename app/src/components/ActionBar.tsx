import { useState } from 'react';
import type { Entry, Kind } from '../api';
import { addDays, today } from '../dates';

export type Actions = {
  setState: (state: Entry['state']) => void;
  setKind: (kind: Kind) => void;
  togglePriority: () => void;
  toggleInspiration: () => void;
  migrate: (target: string) => void;
  indent: () => void;
  outdent: () => void;
  move: (up: boolean) => void;
  edit: () => void;
  remove: () => void;
};

const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'task', label: '• task' },
  { kind: 'event', label: '○ event' },
  { kind: 'note', label: '– note' },
];

function Btn({
  children,
  onClick,
  active,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`rounded-md px-2.5 py-1.5 text-xs transition-colors ${
        active
          ? 'bg-amber/15 text-amber'
          : danger
            ? 'text-ink3 hover:bg-red-400/10 hover:text-red-300'
            : 'text-ink2 hover:bg-paper2 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

// What can be done to the selected bullet. Shown inline under it — works the same with a
// mouse and a finger, with no hover-only controls.
export function ActionBar({ entry, actions }: { entry: Entry; actions: Actions }) {
  const [picking, setPicking] = useState(false);
  const t = today();
  const carried = entry.state === 'migrated' || entry.state === 'scheduled';
  const openTask = entry.kind === 'task' && entry.state === 'open';
  // Carrying forward always goes to a later day than the bullet's own.
  const next = entry.logDate < t ? t : addDays(entry.logDate, 1);

  return (
    <div
      className="mb-2 ml-8 mt-1 flex flex-wrap items-center gap-1 rounded-lg border border-line2 bg-bg2 p-1"
      onClick={(e) => e.stopPropagation()}
    >
      {entry.kind === 'task' && !carried && entry.state !== 'irrelevant' && (
        <Btn onClick={() => actions.setState(entry.state === 'done' ? 'open' : 'done')}>
          {entry.state === 'done' ? 'reopen' : '× done'}
        </Btn>
      )}
      {!carried && (
        <Btn
          active={entry.state === 'irrelevant'}
          onClick={() => actions.setState(entry.state === 'irrelevant' ? 'open' : 'irrelevant')}
        >
          {entry.state === 'irrelevant' ? 'unstrike' : 'strike'}
        </Btn>
      )}
      {openTask && (
        <>
          <Btn onClick={() => actions.migrate(next)}>
            {'>'} {next === t ? 'to today' : 'tomorrow'}
          </Btn>
          {picking ? (
            <input
              type="date"
              min={addDays(entry.logDate, 1)}
              autoFocus
              onChange={(e) => e.target.value && actions.migrate(e.target.value)}
              onBlur={() => setPicking(false)}
              className="rounded-md bg-paper2 px-2 py-1 text-xs text-ink outline-none"
            />
          ) : (
            <Btn onClick={() => setPicking(true)}>{'<'} schedule…</Btn>
          )}
        </>
      )}
      <span className="mx-1 h-4 w-px bg-line2" />
      <Btn active={entry.priority} onClick={actions.togglePriority}>
        * priority
      </Btn>
      <Btn active={entry.inspiration} onClick={actions.toggleInspiration}>
        ! idea
      </Btn>
      {!carried &&
        KINDS.filter((k) => k.kind !== entry.kind).map((k) => (
          <Btn key={k.kind} onClick={() => actions.setKind(k.kind)}>
            {k.label}
          </Btn>
        ))}
      <span className="mx-1 h-4 w-px bg-line2" />
      <Btn onClick={actions.outdent}>⇤</Btn>
      <Btn onClick={actions.indent}>⇥</Btn>
      <Btn onClick={() => actions.move(true)}>↑</Btn>
      <Btn onClick={() => actions.move(false)}>↓</Btn>
      <Btn onClick={actions.edit}>edit</Btn>
      <Btn danger onClick={actions.remove}>
        delete
      </Btn>
    </div>
  );
}
