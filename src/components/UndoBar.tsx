import { useEffect } from 'react';

const SHOW_TIME = 5000;

type Props = { label: string; onUndo: () => void; onGone: () => void };

// Shown after something left the page. Needs a `key` each time, to start its time over.
export function UndoBar({ label, onUndo, onGone }: Props) {
  useEffect(() => {
    const timer = setTimeout(onGone, SHOW_TIME);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the time runs once
  }, []);

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-6 z-20 mx-auto flex w-fit items-center gap-2 whitespace-nowrap rounded-2xl border border-line2 bg-paper2 py-1.5 pl-4 pr-1.5 text-sm text-ink2 shadow-popup"
    >
      {label}
      <button type="button" onClick={onUndo} className="rounded-xl px-3 py-1.5 text-amber hover:bg-amber/10">
        undo
      </button>
    </div>
  );
}
