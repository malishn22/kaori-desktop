import type { ReactNode } from 'react';
import { DAY_LABELS, WEEK_ORDER } from 'kaori-core';

type Props = {
  selected: number[];
  onToggle: (day: number) => void;
  onSetAll: (days: number[]) => void;
};

// Trivial port of kaori-app's WeekdaySelector.tsx — Mon..Sun display order chips
// (WEEK_ORDER), plus a "daily" chip that selects/clears all 7 at once.
export function WeekdaySelector({ selected, onToggle, onSetAll }: Props) {
  const isDaily = selected.length === 7;

  return (
    <div className="flex flex-wrap gap-1">
      <Chip active={isDaily} onClick={() => onSetAll(isDaily ? [] : WEEK_ORDER)}>
        daily
      </Chip>
      {WEEK_ORDER.map((day) => (
        <Chip key={day} active={selected.includes(day)} onClick={() => onToggle(day)}>
          {DAY_LABELS[day]}
        </Chip>
      ))}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2 py-1 text-xs leading-4 ${
        active ? 'border-amber/40 bg-amber/20 text-amber' : 'border-line2 text-ink2 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}
