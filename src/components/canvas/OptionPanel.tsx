import type { ReactNode } from 'react';
import type { ColorToken } from 'kaori-core';
import { cssColor } from './colors';

// The floating-panel chrome, factored out of CanvasToolbar. Every overlay on the canvas
// wears it — the tool row, the style panel, the zoom and undo clusters — and it was
// previously duplicated three times inline. Purely presentational: nothing here knows
// about scenes, tools, or elements.
export function OptionPanel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-button border border-line bg-paper p-1 ${className}`}
      style={{ boxShadow: 'var(--shadow-popup)' }}
    >
      {children}
    </div>
  );
}

export function PanelGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-2 px-1 last:mb-0">
      <p className="mb-1 text-[10px] uppercase tracking-wide text-ink4">{label}</p>
      <div className="flex gap-1">{children}</div>
    </div>
  );
}

// One segmented row for every discrete-choice control — stroke width, dash, font size,
// alignment. They differ only in what each option draws, so the option renderer is a
// prop rather than four near-identical components.
export function PanelSegment<T>({
  options,
  value,
  onSelect,
  labelFor,
  render,
}: {
  options: readonly T[];
  value: T;
  onSelect: (value: T) => void;
  labelFor: (option: T) => string;
  render: (option: T, active: boolean) => ReactNode;
}) {
  return (
    <>
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={labelFor(option)}
            onClick={() => onSelect(option)}
            aria-label={labelFor(option)}
            title={labelFor(option)}
            aria-pressed={active}
            className={`flex h-7 min-w-8 items-center justify-center rounded px-1 transition-colors ${
              active ? 'bg-paper2 text-amber' : 'text-ink3 hover:bg-paper2 hover:text-ink'
            }`}
          >
            {render(option, active)}
          </button>
        );
      })}
    </>
  );
}

export function PanelSwatch({
  token,
  active,
  onClick,
}: {
  token: ColorToken | null;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={token ?? 'no fill'}
      title={token ?? 'no fill'}
      aria-pressed={active}
      className={`size-6 rounded border transition-colors ${
        active ? 'border-amber' : 'border-line2 hover:border-ink4'
      }`}
      style={{
        // "No fill" is drawn as a diagonal slash over the panel background — the
        // conventional transparency marker, and unmistakable beside the solid swatches.
        background:
          token === null
            ? 'linear-gradient(to top right, transparent 45%, var(--color-ink4) 45%, var(--color-ink4) 55%, transparent 55%)'
            : cssColor(token),
      }}
    />
  );
}

export function PanelButton({
  onClick,
  label,
  disabled,
  children,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      disabled={disabled}
      className="flex size-7 items-center justify-center rounded text-sm text-ink3 transition-colors hover:bg-paper2 hover:text-ink disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}
