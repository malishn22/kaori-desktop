import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Entry } from '../api';
import { useBack } from '../back';
import { shortLabel, monthLabel } from '../dates';
import { glyph } from './Bullet';

// The method's reflections (Edition 2 booklet): Morning, Evening, Monthly — and the book's
// yearly one — as a guided sheet of steps. Each step is shown with a short line of why;
// review steps walk open actions one at a time.

export type Step = { title: string; why: string; body: React.ReactNode };

/** A full-screen sheet stepping through a reflection. */
export function ReflectionSheet({
  title,
  steps,
  onClose,
}: {
  title: string;
  steps: Step[];
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  useBack(true, onClose);
  const step = steps[i];
  const last = i === steps.length - 1;
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" style={{ paddingTop: 'var(--safe-top)' }}>
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="column flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] text-ink4">
              {title} · {i + 1} of {steps.length}
            </p>
            <h2 className="text-[17px] text-ink">{step.title}</h2>
          </div>
          <button
            type="button"
            aria-label="close"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-[15px] text-ink4 hover:text-ink2 pointer-coarse:px-3 pointer-coarse:py-2"
          >
            ✕
          </button>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="column px-4 py-3">
          <p className="mb-3 text-[13px] text-ink3">{step.why}</p>
          {step.body}
        </div>
      </main>
      <footer
        className="border-t border-line bg-bar px-4 pt-3"
        style={{ paddingBottom: 'max(12px, var(--safe-bottom))' }}
      >
        <div className="column flex gap-2">
          {i > 0 && (
            <button type="button" onClick={() => setI(i - 1)} className={secondary}>
              Back
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? onClose() : setI(i + 1))}
            className="flex-1 rounded-xl bg-accent py-2.5 text-[14px] text-on-accent active:opacity-80"
          >
            {last ? 'Done' : 'Next'}
          </button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}

const secondary =
  'rounded-xl bg-field px-4 py-2.5 text-[14px] text-ink2 hover:text-ink active:opacity-80';

export type Choice = {
  label: string;
  /** Apply it; resolve false to stay on the item (e.g. a failed change). */
  act: (e: Entry) => Promise<boolean>;
  /** The main choice, drawn in the accent. */
  primary?: boolean;
  danger?: boolean;
};

/** Where an entry was logged, for the review card. */
function origin(e: Entry): string {
  if (e.scope === 'day') return shortLabel(e.logDate);
  if (e.scope === 'month') return `${monthLabel(e.logDate, false)}'s list`;
  return 'a collection';
}

/**
 * Walk `items` one at a time, each with the same `choices`. The list is taken when the step
 * opens, so acting on an item (which changes the journal) doesn't reshuffle the queue.
 * `extra` renders more controls for the current item (a picker).
 */
export function ReviewQueue({
  items,
  choices,
  empty,
  questions,
  extra,
}: {
  items: Entry[];
  choices: Choice[];
  empty: string;
  /** Prompts shown above each item (the Monthly Reflection's filter). */
  questions?: string[];
  extra?: (e: Entry, next: () => void) => React.ReactNode;
}) {
  const [queue] = useState(items);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  if (queue.length === 0) return <p className="text-[14px] text-ink3">{empty}</p>;
  if (i >= queue.length)
    return <p className="text-[14px] text-ink3">All {queue.length} reviewed.</p>;
  const e = queue[i];
  const next = () => setI(i + 1);
  return (
    <div>
      <p className="mb-2 text-[12px] text-ink4">
        {i + 1} of {queue.length} · from {origin(e)}
      </p>
      {questions && (
        <ul className="mb-3 space-y-0.5 text-[13px] text-ink3">
          {questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      )}
      <div className="mb-4 flex items-start gap-2 rounded-xl bg-field px-3 py-3">
        <span className="w-4 shrink-0 text-center text-[15px] text-ink2">{glyph(e)}</span>
        <span className="min-w-0 flex-1 whitespace-pre-wrap text-[15px] text-ink">{e.text}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void c
                .act(e)
                .then((ok) => ok && next())
                .finally(() => setBusy(false));
            }}
            className={`rounded-xl px-4 py-2.5 text-[14px] active:opacity-80 disabled:opacity-50 ${
              c.primary
                ? 'bg-accent text-on-accent'
                : c.danger
                  ? 'bg-field text-danger'
                  : 'bg-field text-ink2 hover:text-ink'
            }`}
          >
            {c.label}
          </button>
        ))}
        <button type="button" onClick={next} className="px-3 py-2.5 text-[14px] text-ink4 hover:text-ink2">
          Skip
        </button>
      </div>
      {extra?.(e, next)}
    </div>
  );
}

/** A small text box that logs what's typed (one bullet per line) and clears itself. */
export function QuickLog({
  placeholder,
  submit,
}: {
  placeholder: string;
  submit: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [logged, setLogged] = useState(0);
  return (
    <form
      className="mb-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!text.trim()) return;
        void submit(text).then((ok) => {
          if (ok) {
            setLogged(logged + text.split('\n').filter((l) => l.trim()).length);
            setText('');
          }
        });
      }}
    >
      <textarea
        value={text}
        onChange={(ev) => setText(ev.target.value)}
        placeholder={placeholder}
        rows={3}
        className="mb-2 w-full resize-none rounded-xl bg-field px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-ink4"
      />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={!text.trim()} className={`${secondary} disabled:opacity-50`}>
          Log it
        </button>
        {logged > 0 && <span className="text-[12px] text-ink4">{logged} logged</span>}
      </div>
    </form>
  );
}
