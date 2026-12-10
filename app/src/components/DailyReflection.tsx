import { useEffect, useState } from 'react';
import { api, type Entry, type Place } from '../api';
import { keyLines } from '../composer';
import { addDays } from '../dates';
import type { Run } from '../journal';
import { useSignifiers } from '../signifiers';
import { useCollections } from '../collections';
import { MOOD_LEVELS, moodColor } from './MoodGrid';
import { Bullet } from './Bullet';
import { DatePicker } from './Pickers';
import { QuickLog, ReflectionSheet, ReviewQueue, type Choice, type Step } from './Reflection';

export type DailyMode = 'morning' | 'evening';

const isOpenAction = (e: Entry) => e.kind === 'task' && e.state === 'open';

/**
 * The method's two Daily Reflections. Morning: review the days before (has anything changed,
 * become irrelevant, or a priority?), then set up today. Evening: X off what got done, curate
 * what's left (delegate, refine, or eliminate), and clear your head before sleep.
 */
export function DailyReflection({
  mode,
  date,
  earlier,
  today: todays,
  run,
  onClose,
}: {
  mode: DailyMode;
  /** Today, 'YYYY-MM-DD'. */
  date: string;
  /** Open actions left on earlier days. */
  earlier: Entry[];
  /** Today's bullets (live: they update as the reflection changes them). */
  today: Entry[];
  run: Run;
  onClose: () => void;
}) {
  const { signifiers } = useSignifiers();
  const symbols = signifiers.map((s) => s.symbol);
  const tomorrow = addDays(date, 1);
  const migrate = (e: Entry, to: Place) => run(() => api.migrate(e.id, to, date));
  const logAs = (kind: string) => (text: string) =>
    run(() => api.log({ scope: 'day', date }, keyLines(text, kind, symbols)));

  const schedule = (e: Entry, next: () => void) => (
    <SchedulePicker key={e.id} min={tomorrow} onPick={(d) => void migrate(e, { scope: 'day', date: d }).then((ok) => ok && next())} />
  );
  const done: Choice = { label: 'Done', act: (e) => run(() => api.setState(e.id, 'done')) };
  const letGo: Choice = {
    label: 'Let it go',
    danger: true,
    act: (e) => run(() => api.setState(e.id, 'irrelevant')),
  };

  const morning: Step[] = [
    {
      title: 'Review the days before',
      why: 'Has anything changed, become irrelevant, or a priority? Decide on each action still open.',
      body: (
        <ReviewQueue
          items={earlier.filter(isOpenAction)}
          empty="Nothing left open from earlier days."
          choices={[
            { label: 'Do it today', primary: true, act: (e) => migrate(e, { scope: 'day', date }) },
            done,
            letGo,
          ]}
          extra={schedule}
        />
      ),
    },
    {
      title: 'Set up today',
      why: 'Log what you mean to do and anything on your mind. Put * in front of what matters most.',
      body: <QuickLog placeholder={'call the bank\n* finish the report'} submit={logAs('task')} />,
    },
  ];

  const evening: Step[] = [
    {
      title: 'Review today',
      why: 'X off what you got done, to see your progress.',
      body: <TodayChecklist entries={todays} run={run} />,
    },
    {
      title: 'Curate',
      why: 'Fewer, more meaningful things: carry what still matters, let the rest go.',
      body: (
        <ReviewQueue
          items={todays.filter(isOpenAction)}
          empty="No open actions left today."
          choices={[
            { label: 'Tomorrow', primary: true, act: (e) => migrate(e, { scope: 'day', date: tomorrow }) },
            done,
            letGo,
          ]}
          extra={schedule}
        />
      ),
    },
    {
      title: 'Clear your head',
      why: 'Write down whatever is still on your mind, so it waits here for the morning.',
      body: (
        <>
          <QuickLog placeholder="Notes, one per line" submit={logAs('note')} />
          <p className="mb-2 text-[13px] text-ink3">How do you feel?</p>
          <MoodToday date={date} run={run} />
          <QuickLog placeholder="tired but calm" submit={logAs('mood')} />
        </>
      ),
    },
  ];

  return (
    <ReflectionSheet
      title={mode === 'morning' ? 'Morning reflection' : 'Evening reflection'}
      steps={mode === 'morning' ? morning : evening}
      onClose={onClose}
    />
  );
}

/** Today's level on the first mood tracker, if there is one. */
function MoodToday({ date, run }: { date: string; run: Run }) {
  const { collections } = useCollections();
  const tracker = collections.find((c) => c.kind === 'mood');
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (!tracker) return;
    void api.moodMarks(tracker.id, date, date).then((m) => setLevel(m[0]?.level ?? null));
  }, [tracker, date]);
  if (!tracker) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {MOOD_LEVELS.map((name, i) => (
        <button
          key={name}
          type="button"
          onClick={() =>
            void run(() => api.setMood(tracker.id, date, i + 1)).then((ok) => ok && setLevel(i + 1))
          }
          className={`rounded-xl px-3 py-2 text-[13px] ${level === i + 1 ? 'text-ink ring-1 ring-accent' : 'text-ink2'}`}
          style={{ backgroundColor: moodColor(i + 1) }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Today's actions, ticked by tapping their bullet. */
function TodayChecklist({ entries, run }: { entries: Entry[]; run: Run }) {
  const actions = entries.filter((e) => e.kind === 'task' && (e.state === 'open' || e.state === 'done'));
  if (actions.length === 0) return <p className="text-[14px] text-ink3">No actions logged today.</p>;
  return (
    <ul className="space-y-1">
      {actions.map((e) => (
        <li key={e.id} className="flex items-start gap-2 py-1">
          <Bullet entry={e} onToggle={() => void run(() => api.setState(e.id, e.state === 'done' ? 'open' : 'done'))} />
          <span className={`text-[15px] ${e.state === 'done' ? 'text-ink4' : 'text-ink'}`}>{e.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Schedule on a day…" for the current review item. */
function SchedulePicker({ min, onPick }: { min: string; onPick: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="px-1 py-1 text-[13px] text-ink3 hover:text-ink pointer-coarse:py-2"
      >
        {open ? 'Hide the calendar' : 'Schedule on a day…'}
      </button>
      {open && <DatePicker min={min} onPick={onPick} />}
    </div>
  );
}
