import { useState } from 'react';
import { api, type Entry } from '../api';
import { BULLET_CHIPS, keyLines } from '../composer';
import { fromKey, today } from '../dates';
import type { Run } from '../journal';
import { useSignifiers } from '../signifiers';
import { glyph } from './Bullet';
import { Menu, MenuDivider, MenuField, MenuItem, fieldClass, type Anchor } from './Menu';

// What a day is planned with: something to do, or something to be at.
const CHIPS = BULLET_CHIPS.filter((c) => c.id === 'task' || c.id === 'event');

/**
 * A day of the monthly calendar: type the one thing planned for it, move one of the month's
 * open actions onto it, or pick which of its bullets is the one the calendar shows. The core
 * keeps the choice (crates/core/src/plans.rs).
 */
export function DaySheet({
  date,
  at,
  plan,
  bullets,
  movable,
  run,
  openDay,
  onClose,
}: {
  date: string;
  at: Anchor;
  /** What the calendar shows for this day now. */
  plan?: Entry;
  /** The day's own bullets. */
  bullets: Entry[];
  /** Open actions of the month that could be moved here. */
  movable: Entry[];
  run: Run;
  openDay: () => void;
  onClose: () => void;
}) {
  const { signifiers } = useSignifiers();
  const [chip, setChip] = useState(CHIPS[0].id);
  const [text, setText] = useState('');
  // The bullet whose ✕ was tapped once: a second tap takes it off the day.
  const [removing, setRemoving] = useState<string | null>(null);
  const closeIf = (ok: boolean) => ok && onClose();
  // Struck and carried bullets can't be the plan.
  const pickable = bullets.filter((e) => e.state === 'open' || e.state === 'done');

  return (
    <Menu
      at={at}
      title={fromKey(date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          const line = keyLines(text.trim(), chip, signifiers.map((s) => s.symbol));
          void run(() => api.planDay(date, line)).then(closeIf);
        }}
      >
        <div className="flex gap-1 px-4">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setChip(c.id)}
              className={`rounded-full px-2.5 py-1 text-[12px] pointer-coarse:py-1.5 ${
                chip === c.id ? 'bg-field text-ink' : 'text-ink4 hover:text-ink3'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <MenuField>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Plan for this day"
            // On a phone the keyboard would cover what can be moved here: wait for a tap.
            autoFocus={!window.matchMedia('(pointer: coarse)').matches}
            className={fieldClass}
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="shrink-0 rounded-lg px-2 py-1.5 text-[13px] text-accent disabled:text-ink4"
          >
            Add
          </button>
        </MenuField>
      </form>

      {pickable.length > 0 && (
        <>
          <MenuDivider />
          <Heading>On this day</Heading>
          {pickable.map((e) => (
            <div key={e.id} className="flex items-center">
              <div className="min-w-0 flex-1">
                <MenuItem
                  on={e.id === plan?.id}
                  hint={e.id === plan?.id ? 'shown' : undefined}
                  onClick={() =>
                    e.id === plan?.id ? onClose() : void run(() => api.setDayPlan(e.id)).then(closeIf)
                  }
                >
                  <Line entry={e} />
                </MenuItem>
              </div>
              <button
                type="button"
                aria-label={`Remove ${e.text} from this day`}
                onClick={() =>
                  removing === e.id ? void run(() => api.takeOffDay(e.id)) : setRemoving(e.id)
                }
                className={`shrink-0 px-4 py-2 text-[13px] pointer-coarse:py-3 ${
                  removing === e.id ? 'text-danger' : 'text-ink4 hover:text-ink2'
                }`}
              >
                {removing === e.id ? 'Remove?' : '✕'}
              </button>
            </div>
          ))}
        </>
      )}

      {movable.length > 0 && (
        <>
          <MenuDivider />
          <Heading>Move here</Heading>
          {movable.map((e) => (
            <MenuItem
              key={e.id}
              onClick={() => void run(() => api.moveToDay(e.id, date, today())).then(closeIf)}
            >
              <Line entry={e} />
            </MenuItem>
          ))}
        </>
      )}

      <MenuDivider />
      <MenuItem
        onClick={() => {
          onClose();
          openDay();
        }}
      >
        Open the day ›
      </MenuItem>
    </Menu>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <p className="px-4 pb-1 pt-1 text-[12px] text-ink4">{children}</p>;
}

function Line({ entry }: { entry: Entry }) {
  return (
    <>
      <span className="mr-2 inline-block w-3 text-center text-ink3">{glyph(entry)}</span>
      {entry.text}
    </>
  );
}
