import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronIcon } from '../../assets/icons';

type Props = {
  value: Date | null;
  onChange: (date: Date | null) => void;
};

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

type Cell = { key: string; day: number | null; date: Date | null; isToday: boolean; isSelected: boolean };

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Ported from kaori-app's CalendarPicker.tsx buildGrid() — pure date-cell logic,
// unchanged. The RN Modal/Animated/Pressable-backdrop plumbing is replaced with a plain
// click-outside-to-close popover, appropriate for a mouse-driven desktop app.
function buildGrid(year: number, month: number, value: Date | null): Cell[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Cell[] = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push({ key: `e-${i}`, day: null, date: null, isToday: false, isSelected: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    cells.push({
      key: `d-${d}`,
      day: d,
      date,
      isToday: isSameDay(date, today),
      isSelected: value !== null && isSameDay(date, value),
    });
  }
  while (cells.length < 42) {
    cells.push({ key: `t-${cells.length}`, day: null, date: null, isToday: false, isSelected: false });
  }
  return cells;
}

export function DueDatePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [displayMonth, setDisplayMonth] = useState(() => {
    const d = value ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const year = displayMonth.getFullYear();
  const month = displayMonth.getMonth();

  const rows = useMemo(() => {
    const cells = buildGrid(year, month, value);
    const built: Cell[][] = [];
    for (let i = 0; i < cells.length; i += 7) built.push(cells.slice(i, i + 7));
    while (built.length > 0 && built[built.length - 1].every((c) => c.day === null)) built.pop();
    return built;
  }, [year, month, value]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-line2 px-3 py-1.5 text-sm text-ink hover:bg-paper"
      >
        {value
          ? value.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : 'set due date'}
      </button>

      {open && (
        // Opens upward (bottom-full, not top-full): this component is only ever used
        // from TaskDetail's bottom edit toolbar, near the window's bottom edge — opening
        // downward clipped the calendar grid past the window with no way to reach it.
        // max-height + overflow-y-auto is a safety net for short windows.
        <div className="absolute bottom-full left-0 z-10 mb-2 max-h-[70vh] w-64 overflow-y-auto rounded-2xl border border-line2 bg-paper p-4 shadow-popup">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDisplayMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
              className="flex size-8 items-center justify-center text-ink3 hover:text-ink"
            >
              <ChevronIcon size={14} className="rotate-180" />
            </button>
            <span className="text-sm text-cream">
              {MONTH_NAMES[month]} {year}
            </span>
            <button
              type="button"
              onClick={() => setDisplayMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
              className="flex size-8 items-center justify-center text-ink3 hover:text-ink"
            >
              <ChevronIcon size={14} />
            </button>
          </div>

          <div className="mb-2 grid grid-cols-7">
            {WEEKDAYS.map((day) => (
              <span key={day} className="text-center text-[10px] uppercase text-ink4">
                {day}
              </span>
            ))}
          </div>

          {rows.map((row, ri) => (
            <div key={ri} className="grid grid-cols-7">
              {row.map((cell) =>
                cell.day === null ? (
                  <div key={cell.key} className="aspect-square" />
                ) : (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => {
                      onChange(cell.date);
                      setOpen(false);
                    }}
                    className="flex aspect-square items-center justify-center"
                  >
                    <span
                      className={`flex size-8 items-center justify-center rounded-full text-sm ${
                        cell.isSelected
                          ? 'border border-amber/40 bg-amber/20 text-amber'
                          : cell.isToday
                            ? 'bg-ink4/10 text-ink'
                            : 'text-ink'
                      }`}
                    >
                      {cell.day}
                    </span>
                  </button>
                ),
              )}
            </div>
          ))}

          {value && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="mt-3 w-full text-center text-xs text-ink3 hover:text-ink"
            >
              clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
