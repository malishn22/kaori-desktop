import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type Entry } from '../api';
import type { Run } from '../journal';
import { addMonths, calendarDay, daysOfMonth, monthLabel, monthStart, today } from '../dates';
import { Menu, MenuDivider, MenuField, MenuItem, fieldClass, type Anchor } from './Menu';

// A month of a habit tracker: habits down the side, the month's days across, a filled dot for
// each day a habit was kept. Tap a dot to tick it; long-press or right-click a habit to rename
// or remove it.
export function HabitGrid({ collectionId, habits, run }: { collectionId: string; habits: Entry[]; run: Run }) {
  const t = today();
  const [month, setMonth] = useState(() => monthStart(t));
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ habit: Entry; at: Anchor } | null>(null);
  const days = useMemo(() => daysOfMonth(month), [month]);
  const scroller = useRef<HTMLDivElement>(null);

  const loadMarks = useCallback(async () => {
    const list = await api.habitMarks(collectionId, days[0], days[days.length - 1]);
    setMarks(new Set(list.map((m) => `${m.entryId}|${m.date}`)));
  }, [collectionId, days]);

  useEffect(() => {
    void loadMarks();
  }, [loadMarks, habits]);

  // Bring today into view on the current month (phones show about a week at a time).
  useEffect(() => {
    scroller.current
      ?.querySelector<HTMLElement>('[data-today]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [month]);

  const toggle = (entryId: string, date: string) =>
    void run(() => api.toggleHabit(entryId, date)).then(loadMarks);

  const top = habits.filter((h) => h.depth === 0);
  if (top.length === 0) return <p className="px-1 py-6 text-[13px] text-ink4">No habits yet. Use + to add one.</p>;

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <div className="mb-1 flex items-center gap-1 px-1">
        <button type="button" aria-label="previous month" onClick={() => setMonth(addMonths(month, -1))} className="px-1.5 text-[16px] text-ink4 hover:text-ink2">
          ‹
        </button>
        <span className="text-[12px] text-ink3">{monthLabel(month)}</span>
        <button type="button" aria-label="next month" onClick={() => setMonth(addMonths(month, 1))} className="px-1.5 text-[16px] text-ink4 hover:text-ink2">
          ›
        </button>
      </div>

      <div ref={scroller} className="overflow-x-auto pb-2">
        <table className="border-separate border-spacing-x-1 border-spacing-y-1">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-bg" />
              {days.map((d) => {
                const { num, weekday } = calendarDay(d);
                return (
                  <th
                    key={d}
                    data-today={d === t ? '' : undefined}
                    className={`w-6 text-center text-[10px] font-normal leading-tight ${d === t ? 'text-accent' : 'text-ink4'}`}
                  >
                    {weekday}
                    <br />
                    {num}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {top.map((h) => (
              <tr key={h.id}>
                <th className="sticky left-0 z-10 max-w-32 bg-bg pr-2 text-left font-normal">
                  <span
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMenu({ habit: h, at: { x: e.clientX, y: e.clientY } });
                    }}
                    className="no-callout block truncate text-[13px] text-ink"
                  >
                    {h.text}
                  </span>
                </th>
                {days.map((d) => {
                  const on = marks.has(`${h.id}|${d}`);
                  return (
                    <td key={d} className="p-0 text-center">
                      <button
                        type="button"
                        aria-label={`${h.text} on ${d}: ${on ? 'done' : 'not done'}`}
                        aria-pressed={on}
                        onClick={() => toggle(h.id, d)}
                        className={`inline-block size-5 rounded-full transition-colors ${
                          on ? 'bg-accent' : d > t ? 'bg-field/40' : 'bg-field hover:bg-edge'
                        }`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {menu && (
        <HabitMenu
          at={menu.at}
          habit={menu.habit}
          onClose={() => setMenu(null)}
          rename={(text) => run(() => api.editText(menu.habit.id, text))}
          remove={() => void run(() => api.remove(menu.habit.id))}
        />
      )}
    </div>
  );
}

function HabitMenu({
  at,
  habit,
  onClose,
  rename,
  remove,
}: {
  at: Anchor;
  habit: Entry;
  onClose: () => void;
  rename: (text: string) => Promise<boolean>;
  remove: () => void;
}) {
  const [text, setText] = useState(habit.text);
  const save = () => void rename(text).then((ok) => ok && onClose());
  return (
    <Menu at={at} title={habit.text} onClose={onClose}>
      <MenuField>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          aria-label="habit name"
          className={fieldClass}
        />
        <button type="button" onClick={save} className="rounded-lg px-2 py-1 text-[13px] text-accent">
          Rename
        </button>
      </MenuField>
      <MenuDivider />
      <MenuItem
        danger
        onClick={() => {
          remove();
          onClose();
        }}
      >
        Remove habit
      </MenuItem>
    </Menu>
  );
}
