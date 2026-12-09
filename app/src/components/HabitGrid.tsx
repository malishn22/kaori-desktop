import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type Entry } from '../api';
import type { Run } from '../journal';
import {
  addMonths,
  calendarDay,
  daysOfMonth,
  monthLabel,
  monthStart,
  today,
} from '../dates';

// A month of a habit tracker, the paper way: habits down the side, the month's days across,
// a filled square for each day a habit was kept. Tap a square to tick or untick it.
export function HabitGrid({
  collectionId,
  habits,
  run,
}: {
  collectionId: string;
  habits: Entry[];
  run: Run;
}) {
  const t = today();
  const [month, setMonth] = useState(() => monthStart(t));
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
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
    const el = scroller.current?.querySelector<HTMLElement>('[data-today]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [month]);

  const toggle = (entryId: string, date: string) =>
    void run(() => api.toggleHabit(entryId, date)).then(loadMarks);

  const top = habits.filter((h) => h.depth === 0);
  if (top.length === 0) {
    return (
      <p className="mt-10 text-center font-kalam text-lg text-ink4">
        no habits yet. add one below.
      </p>
    );
  }

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, -1))}
          className="rounded-full px-2 text-lg text-ink3 hover:text-ink"
          aria-label="previous month"
        >
          ‹
        </button>
        <span className="min-w-36 text-center font-kalam text-lg font-bold text-ink2">
          {monthLabel(month)}
        </span>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          className="rounded-full px-2 text-lg text-ink3 hover:text-ink"
          aria-label="next month"
        >
          ›
        </button>
      </div>

      <div ref={scroller} className="overflow-x-auto pb-2">
        <table className="border-separate border-spacing-0.5">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-bg" />
              {days.map((d) => {
                const { num, weekday } = calendarDay(d);
                return (
                  <th
                    key={d}
                    data-today={d === t ? '' : undefined}
                    className={`w-7 text-center text-[10px] font-normal leading-tight ${
                      d === t ? 'text-amber' : 'text-ink4'
                    }`}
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
                <th className="sticky left-0 z-10 max-w-36 bg-bg pr-2 text-left font-normal">
                  {editing === h.id ? (
                    <HabitNameEditor
                      habit={h}
                      done={() => setEditing(null)}
                      rename={(text) => run(() => api.editText(h.id, text))}
                      remove={() => run(() => api.remove(h.id))}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditing(h.id)}
                      className="block w-full truncate py-1 text-left text-sm text-ink hover:text-amber"
                      title="rename or remove"
                    >
                      {h.text}
                    </button>
                  )}
                </th>
                {days.map((d) => {
                  const on = marks.has(`${h.id}|${d}`);
                  return (
                    <td key={d} className="p-0">
                      <button
                        type="button"
                        aria-label={`${h.text} on ${d}: ${on ? 'done' : 'not done'}`}
                        aria-pressed={on}
                        onClick={() => toggle(h.id, d)}
                        className={`block size-7 rounded-md border transition-colors ${
                          on
                            ? 'border-amber/60 bg-amber/70'
                            : d === t
                              ? 'border-amber/40 bg-paper hover:bg-paper2'
                              : d > t
                                ? 'border-line bg-transparent hover:bg-bg2'
                                : 'border-line2 bg-bg2 hover:bg-paper'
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
    </div>
  );
}

function HabitNameEditor({
  habit,
  done,
  rename,
  remove,
}: {
  habit: Entry;
  done: () => void;
  rename: (text: string) => Promise<boolean>;
  remove: () => Promise<boolean>;
}) {
  const [text, setText] = useState(habit.text);
  return (
    <div className="flex items-center gap-1">
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void rename(text).then(done);
          if (e.key === 'Escape') done();
        }}
        className="w-28 rounded bg-paper px-1.5 py-1 text-sm text-ink outline-none"
      />
      <button
        type="button"
        onClick={() => void rename(text).then(done)}
        className="text-xs text-ink3 hover:text-ink"
      >
        ok
      </button>
      <button
        type="button"
        onClick={() => void remove().then(done)}
        className="text-xs text-ink4 hover:text-red-300"
        aria-label="remove habit"
      >
        ×
      </button>
    </div>
  );
}
