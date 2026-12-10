// The app's own date, month, time and option pickers, so nothing shows the operating system's
// built-in controls. They render inside a Menu (sheet on a phone, panel on desktop).
import { useEffect, useRef, useState } from 'react';
import { addDays, addMonths, fromKey, monthLabel, monthStart, toKey, today } from '../dates';
import { Menu, MenuItem, type Anchor } from './Menu';

const pad = (n: number) => String(n).padStart(2, '0');

/** The locale's first day of the week (0 = Sunday … 6 = Saturday), Monday if unknown. */
function firstWeekday(): number {
  try {
    const info = (new Intl.Locale(navigator.language) as unknown as { weekInfo?: { firstDay: number } })
      .weekInfo;
    if (info) return info.firstDay % 7;
  } catch {
    // fall through
  }
  return 1;
}

function Arrow({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-full text-[16px] text-ink3 hover:bg-field hover:text-ink pointer-coarse:size-10 pointer-coarse:text-[20px]"
    >
      {children}
    </button>
  );
}

/** A month grid. Days before `min` can't be picked. */
export function DatePicker({
  value,
  min,
  onPick,
}: {
  value?: string;
  min?: string;
  onPick: (date: string) => void;
}) {
  const t = today();
  const [view, setView] = useState(() => monthStart(value ?? (min && min > t ? min : t)));
  const first = firstWeekday();
  const start = fromKey(view);
  const lead = (start.getDay() - first + 7) % 7;
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = view; d.slice(0, 7) === view.slice(0, 7); d = addDays(d, 1)) days.push(d);
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    // 2024-01-07 is a Sunday; step from it to the locale's first weekday.
    fromKey(addDays('2024-01-07', (first + i) % 7)).toLocaleDateString(undefined, { weekday: 'narrow' }),
  );

  return (
    <div className="px-3 pb-2 pt-1">
      <div className="mb-1 flex items-center justify-between">
        <Arrow label="previous month" onClick={() => setView(addMonths(view, -1))}>
          ‹
        </Arrow>
        <span className="text-[13px] text-ink2">{monthLabel(view)}</span>
        <Arrow label="next month" onClick={() => setView(addMonths(view, 1))}>
          ›
        </Arrow>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {weekdays.map((w, i) => (
          <span key={i} className="py-1 text-[11px] text-ink4">
            {w}
          </span>
        ))}
        {days.map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              disabled={!!min && d < min}
              onClick={() => onPick(d)}
              className={`mx-auto flex size-8 items-center pointer-coarse:size-10 pointer-coarse:text-[14px] justify-center rounded-full text-[13px] tabular-nums ${
                d === value
                  ? 'bg-accent text-on-accent'
                  : d === t
                    ? 'text-ink ring-1 ring-accent hover:bg-field'
                    : 'text-ink2 hover:bg-field'
              } disabled:cursor-default disabled:bg-transparent disabled:text-ink4/50 disabled:ring-0`}
            >
              {fromKey(d).getDate()}
            </button>
          ) : (
            <span key={`b${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

/** A year of months. Months before `min` (a 'YYYY-MM-01' key) can't be picked. */
export function MonthPicker({ min, onPick }: { min?: string; onPick: (month: string) => void }) {
  const [year, setYear] = useState(() => Number((min ?? today()).slice(0, 4)));
  return (
    <div className="px-3 pb-2 pt-1">
      <div className="mb-1 flex items-center justify-between">
        <Arrow label="previous year" onClick={() => setYear(year - 1)}>
          ‹
        </Arrow>
        <span className="text-[13px] tabular-nums text-ink2">{year}</span>
        <Arrow label="next year" onClick={() => setYear(year + 1)}>
          ›
        </Arrow>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, m) => {
          const key = `${year}-${pad(m + 1)}-01`;
          return (
            <button
              key={key}
              type="button"
              disabled={!!min && key < min}
              onClick={() => onPick(key)}
              className="rounded-lg py-2 text-[13px] text-ink2 hover:bg-field pointer-coarse:py-3.5 pointer-coarse:text-[14px] disabled:cursor-default disabled:bg-transparent disabled:text-ink4/50"
            >
              {fromKey(key).toLocaleDateString(undefined, { month: 'short' })}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** ‹ value › that steps through 0..max; holding an arrow keeps stepping. */
function Stepper({
  value,
  max,
  step,
  label,
  onChange,
}: {
  value: number;
  max: number;
  step: number;
  label: string;
  onChange: (v: number) => void;
}) {
  const latest = useRef(value);
  latest.current = value;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const bump = (dir: 1 | -1) => {
    const span = max + 1;
    const next = (((latest.current + dir * step) % span) + span) % span;
    latest.current = next;
    onChange(next);
  };
  const hold = (dir: 1 | -1) => {
    bump(dir);
    const repeat = (delay: number) => {
      timer.current = setTimeout(() => {
        bump(dir);
        repeat(Math.max(60, delay * 0.8));
      }, delay);
    };
    repeat(400);
  };

  const arrow = (dir: 1 | -1, glyph: string) => (
    <button
      type="button"
      aria-label={`${dir > 0 ? 'more' : 'fewer'} ${label}`}
      onPointerDown={(e) => {
        e.preventDefault();
        hold(dir);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && bump(dir)}
      className="flex size-7 items-center justify-center rounded-full text-[15px] text-ink3 hover:bg-field hover:text-ink pointer-coarse:size-11 pointer-coarse:text-[20px]"
    >
      {glyph}
    </button>
  );

  return (
    <div className="flex items-center gap-0.5" aria-label={label}>
      {arrow(-1, '‹')}
      <span className="w-7 text-center text-[15px] tabular-nums text-ink pointer-coarse:w-9 pointer-coarse:text-[18px]">{pad(value)}</span>
      {arrow(1, '›')}
    </div>
  );
}

/** Pick a reminder time: a day, an hour and minute, or a quick preset. */
export function ReminderPicker({
  initial,
  onSet,
}: {
  /** 'YYYY-MM-DDTHH:MM' */
  initial: string;
  /** Gets 'YYYY-MM-DDTHH:MM:00'. */
  onSet: (at: string) => void;
}) {
  const [date, setDate] = useState(initial.slice(0, 10));
  const [hour, setHour] = useState(Number(initial.slice(11, 13)));
  const [minute, setMinute] = useState(Math.round(Number(initial.slice(14, 16)) / 5) * 5 % 60);
  const t = today();

  const inAnHour = () => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    setDate(toKey(d));
    setHour(d.getHours());
    setMinute(Math.ceil(d.getMinutes() / 5) * 5 % 60);
  };
  const presets: [string, () => void][] = [
    ['In 1 hour', inAnHour],
    ...([9, 13, 18, 21] as const).map(
      (h) => [`${pad(h)}:00`, () => (setHour(h), setMinute(0))] as [string, () => void],
    ),
  ];

  return (
    <div>
      <DatePicker value={date} min={t} onPick={setDate} />
      <div className="flex items-center justify-center gap-1 pb-1">
        <Stepper value={hour} max={23} step={1} label="hour" onChange={setHour} />
        <span className="text-ink4">:</span>
        <Stepper value={minute} max={59} step={5} label="minute" onChange={setMinute} />
      </div>
      <div className="flex flex-wrap justify-center gap-1 px-3 pb-2">
        {presets.map(([label, f]) => (
          <button
            key={label}
            type="button"
            onClick={f}
            className="rounded-full bg-field px-2.5 py-1 text-[12px] text-ink3 hover:text-ink pointer-coarse:px-3.5 pointer-coarse:py-2 pointer-coarse:text-[13px]"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={() => onSet(`${date}T${pad(hour)}:${pad(minute)}:00`)}
          className="w-full rounded-lg bg-accent py-2 text-[13px] text-on-accent active:opacity-80 pointer-coarse:py-3 pointer-coarse:text-[14px]"
        >
          Remind me {date === t ? 'today' : fromKey(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{' '}
          at {pad(hour)}:{pad(minute)}
        </button>
      </div>
    </div>
  );
}

/** A dropdown in the app's own style: a button that opens a menu of options. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const [at, setAt] = useState<Anchor | null>(null);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left, y: r.bottom + 4 });
        }}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-2xl bg-field px-3 text-[13px] pointer-coarse:h-10 text-ink2 hover:text-ink"
      >
        {current?.label}
        <span className="text-[10px] text-ink4">⌄</span>
      </button>
      {at && (
        <Menu at={at} onClose={() => setAt(null)} focusFirst>
          {options.map((o) => (
            <MenuItem
              key={o.value}
              hint={o.value === value ? '✓' : undefined}
              on={o.value === value}
              onClick={() => {
                onChange(o.value);
                setAt(null);
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}
