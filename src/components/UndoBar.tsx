import { useEffect } from 'react';

const SHOW_TIME = 5000;

type Props = { onUndo: () => void; onGone: () => void };

// Shown after an action is finished, which takes it out of the list. Needs a `key` per action,
// to start its time over.
export function UndoBar({ onUndo, onGone }: Props) {
  useEffect(() => {
    const timer = setTimeout(onGone, SHOW_TIME);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the time runs once
  }, []);

  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-line2 bg-paper2 py-1.5 pl-4 pr-1.5 text-sm text-ink2 shadow-popup"
    >
      done
      <button type="button" onClick={onUndo} className="rounded-xl px-3 py-1.5 text-amber hover:bg-amber/10">
        undo
      </button>
    </div>
  );
}
