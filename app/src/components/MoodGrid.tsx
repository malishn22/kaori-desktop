import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { addDays, addMonths, fromKey, monthLabel, monthStart, today } from '../dates';
import type { Run } from '../journal';
import { Menu, MenuDivider, MenuItem, type Anchor } from './Menu';

export const MOOD_LEVELS = ['Low', 'Down', 'Okay', 'Good', 'Great'];

/** A mood level's colour: the accent, stronger for a better day. */
export function moodColor(level: number): string {
  return `color-mix(in srgb, var(--color-accent) ${15 + level * 17}%, transparent)`;
}

/** Monday-first weeks, as the rest of the pickers default to. */
function weekdayIndex(key: string): number {
  return (fromKey(key).getDay() + 6) % 7;
}

/**
 * A mood tracker's month: one square per day, coloured by that day's mood (1 low – 5 great).
 * Tap a day to set or clear it.
 */
export function MoodGrid({ collectionId, run }: { collectionId: string; run: Run }) {
  const t = today();
  const [month, setMonth] = useState(() => monthStart(t));
  const [levels, setLevels] = useState<Map<string, number>>(new Map());
  const [menu, setMenu] = useState<{ date: string; at: Anchor } | null>(null);
  const last = addDays(addMonths(month, 1), -1);

  const load = useCallback(async () => {
    const marks = await api.moodMarks(collectionId, month, last);
    setLevels(new Map(marks.map((m) => [m.date, m.level])));
  }, [collectionId, month, last]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (date: string, level: number | null) =>
    void run(() => api.setMood(collectionId, date, level)).then(load);

  const days: (string | null)[] = Array.from({ length: weekdayIndex(month) }, () => null);
  for (let d = month; d <= last; d = addDays(d, 1)) days.push(d);

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 flex items-center gap-1 px-1">
        <button type="button" aria-label="previous month" onClick={() => setMonth(addMonths(month, -1))} className="px-1.5 text-[16px] text-ink4 hover:text-ink2 pointer-coarse:px-3 pointer-coarse:py-1">
          ‹
        </button>
        <span className="text-[13px] text-ink3">{monthLabel(month)}</span>
        <button type="button" aria-label="next month" onClick={() => setMonth(addMonths(month, 1))} className="px-1.5 text-[16px] text-ink4 hover:text-ink2 pointer-coarse:px-3 pointer-coarse:py-1">
          ›
        </button>
      </div>
      <div className="grid max-w-md grid-cols-7 gap-1.5">
        {days.map((d, i) => {
          if (!d) return <span key={`b${i}`} />;
          const level = levels.get(d);
          return (
            <button
              key={d}
              type="button"
              disabled={d > t}
              onClick={(e) => setMenu({ date: d, at: { x: e.clientX, y: e.clientY } })}
              aria-label={`${d}: ${level ? MOOD_LEVELS[level - 1] : 'no mood'}`}
              className={`flex aspect-square items-center justify-center rounded-lg text-[12px] tabular-nums disabled:opacity-30 ${
                d === t ? 'ring-1 ring-accent' : ''
              } ${level ? 'text-ink' : 'bg-field text-ink4'}`}
              style={level ? { backgroundColor: moodColor(level) } : undefined}
            >
              {fromKey(d).getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-3 px-1 text-[12px] text-ink4">
        {MOOD_LEVELS.map((name, i) => (
          <span key={name} className="flex items-center gap-1.5">
            <span className="inline-block size-3 rounded" style={{ backgroundColor: moodColor(i + 1) }} />
            {name}
          </span>
        ))}
      </div>
      {menu && (
        <Menu at={menu.at} title={fromKey(menu.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={() => setMenu(null)}>
          {MOOD_LEVELS.map((name, i) => (
            <MenuItem
              key={name}
              on={levels.get(menu.date) === i + 1}
              hint={levels.get(menu.date) === i + 1 ? '✓' : String(i + 1)}
              onClick={() => {
                set(menu.date, i + 1);
                setMenu(null);
              }}
            >
              {name}
            </MenuItem>
          ))}
          {levels.has(menu.date) && (
            <>
              <MenuDivider />
              <MenuItem
                danger
                onClick={() => {
                  set(menu.date, null);
                  setMenu(null);
                }}
              >
                Clear
              </MenuItem>
            </>
          )}
        </Menu>
      )}
    </div>
  );
}
