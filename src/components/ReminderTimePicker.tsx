import { useEffect, useRef, useState } from 'react';

type Props = {
  value: string | null; // 'HH:mm' 24h, or null = no reminder
  onChange: (value: string | null) => void;
};

// Replaces ReminderTimeInput.tsx (a plain <input type="time">, which had a real bug:
// WebKit's segmented time input only fires onChange once every segment is filled, so an
// incomplete entry silently left the reminder unset with no error on Save). Ports
// kaori-app's ReminderPicker.tsx scroll-wheel UX: swipe/trackpad-scroll a column and it
// snaps to the nearest item, which becomes the selection — clicking an item also jumps
// straight to it. RN's ScrollView momentum-scroll events don't exist on the web, so the
// swipe/snap feel here comes from CSS scroll-snap-type/scroll-snap-align (the browser
// handles snap-to-nearest natively for trackpad scroll), with a debounced scroll
// listener reading back the settled index. Any-minute selection (not 5-minute steps).
// Follows DueDatePicker.tsx's popover pattern: opens upward (bottom-full) since this is
// only ever used in a bottom edit toolbar — same clipping lesson DueDatePicker hit.
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1); // 1–12
const MINUTES = Array.from({ length: 60 }, (_, i) => i); // 0–59, any minute
const PERIODS = ['AM', 'PM'] as const;

const DEFAULT_HOUR = 1; // 1:00 AM — matches kaori-app's default when no time is set
const DEFAULT_MINUTE = 0;
const ITEM_HEIGHT = 44;
const VISIBLE_ROWS = 5;
const COLUMN_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;
const PAD = ((VISIBLE_ROWS - 1) / 2) * ITEM_HEIGHT; // lets the first/last item reach center

function initialIndices(value: string | null): { hourIdx: number; minuteIdx: number; periodIdx: number } {
  let h = DEFAULT_HOUR;
  let m = DEFAULT_MINUTE;
  if (value) {
    const [hh, mm] = value.split(':').map(Number);
    h = hh;
    m = mm;
  }
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return {
    hourIdx: HOURS.indexOf(h12),
    minuteIdx: m,
    periodIdx: h >= 12 ? 1 : 0,
  };
}

function formatDisplay(value: string | null): string {
  if (!value) return 'set reminder';
  const [h, m] = value.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

function Wheel({
  items,
  selectedIndex,
  onIndexChange,
}: {
  items: string[];
  selectedIndex: number;
  onIndexChange: (i: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollTimeout = useRef<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(selectedIndex);

  // Click-and-drag scroll state. Two-finger trackpad scroll already works for free
  // (native browser scrolling), but a plain overflow-y-auto div does nothing for a
  // press-and-drag gesture — that has to be implemented by hand via pointer events.
  // `dragStart` is non-null only while the pointer is actually down (cleanly reset on
  // pointerup — a previous version left it set forever after the first drag, which
  // permanently blocked the handleScroll debounce guard below). `wasDrag` is a
  // separate, short-lived flag: true only long enough for the click event that follows
  // pointerup to see it (browsers fire pointerup then click as separate events in the
  // same tick), so a drag that ends on top of a button doesn't also re-select it.
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ startY: number; startScrollTop: number } | null>(null);
  const wasDrag = useRef(false);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: selectedIndex * ITEM_HEIGHT, behavior: 'auto' });
    setActiveIdx(selectedIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reposition only when this
    // Wheel (re)mounts with a fresh selectedIndex, not on every parent re-render.
  }, []);

  function settleFromScrollTop() {
    const el = scrollRef.current;
    if (!el) return;
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
    setActiveIdx(idx);
    onIndexChange(idx);
    el.scrollTo({ top: idx * ITEM_HEIGHT, behavior: 'smooth' });
  }

  function handleScroll() {
    if (scrollTimeout.current) window.clearTimeout(scrollTimeout.current);
    // Debounced "settle" detection: fires once scrolling has paused, standing in for
    // RN's onMomentumScrollEnd/onScrollEndDrag (no equivalent event on the web). Skipped
    // mid-drag (see handlePointerMove) since we're driving scrollTop manually there.
    scrollTimeout.current = window.setTimeout(() => {
      if (dragStart.current) return;
      const el = scrollRef.current;
      if (!el) return;
      const idx = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)));
      setActiveIdx(idx);
      onIndexChange(idx);
    }, 120);
  }

  function selectIndex(i: number) {
    setActiveIdx(i);
    onIndexChange(i);
    scrollRef.current?.scrollTo({ top: i * ITEM_HEIGHT, behavior: 'smooth' });
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!el) return;
    dragStart.current = { startY: e.clientY, startScrollTop: el.scrollTop };
    wasDrag.current = false;
    // CSS scroll-snap fights a manually-assigned scrollTop — with snap active, the
    // browser kept springing back to the current snap point instead of following the
    // drag, which is why dragging appeared to "lock" after the first use. Disabling
    // snap only while a drag is in progress (via React state, not a direct style
    // mutation, so it can't be clobbered by an unrelated re-render) fixes that.
    setDragging(true);
    el.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    const el = scrollRef.current;
    if (!start || !el) return;
    const deltaY = e.clientY - start.startY;
    if (Math.abs(deltaY) > 3) wasDrag.current = true;
    el.scrollTop = start.startScrollTop - deltaY;
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!dragStart.current) return;
    el?.releasePointerCapture(e.pointerId);
    dragStart.current = null;
    setDragging(false);
    if (wasDrag.current) settleFromScrollTop();
  }

  return (
    <div className="relative flex-1 overflow-hidden rounded-lg" style={{ height: COLUMN_HEIGHT }}>
      {/* selection highlight — marks the centered row */}
      <div
        className="pointer-events-none absolute inset-x-0 z-10 border-y border-amber/40 bg-amber/10"
        style={{ top: PAD, height: ITEM_HEIGHT }}
      />
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="h-full cursor-grab overflow-y-auto active:cursor-grabbing [scrollbar-width:none]"
        style={{ scrollSnapType: dragging ? 'none' : 'y mandatory' }}
      >
        <div style={{ height: PAD }} />
        {items.map((item, i) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              // A drag that ended on top of this button isn't a tap — swallow it.
              if (wasDrag.current) {
                wasDrag.current = false;
                return;
              }
              selectIndex(i);
            }}
            className="flex w-full items-center justify-center"
            style={{ height: ITEM_HEIGHT, scrollSnapAlign: 'center' }}
          >
            <span className={`text-lg ${i === activeIdx ? 'font-medium text-amber' : 'text-ink3'}`}>{item}</span>
          </button>
        ))}
        <div style={{ height: PAD }} />
      </div>
    </div>
  );
}

export function ReminderTimePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const init = initialIndices(value);
  const [hourIdx, setHourIdx] = useState(init.hourIdx);
  const [minuteIdx, setMinuteIdx] = useState(init.minuteIdx);
  const [periodIdx, setPeriodIdx] = useState(init.periodIdx);

  // Re-derive positions on the rising edge of `open`, not every render — so mid-pick
  // state doesn't get stomped by unrelated re-renders while the popover is open.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      const i = initialIndices(value);
      setHourIdx(i.hourIdx);
      setMinuteIdx(i.minuteIdx);
      setPeriodIdx(i.periodIdx);
    }
    wasOpen.current = open;
  }, [open, value]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  function handleConfirm() {
    const hour = HOURS[hourIdx];
    const minute = MINUTES[minuteIdx];
    const isPM = periodIdx === 1;
    const hour24 = isPM ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
    onChange(`${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`);
    setOpen(false);
  }

  const hourLabels = HOURS.map((h) => String(h).padStart(2, '0'));
  const minuteLabels = MINUTES.map((m) => String(m).padStart(2, '0'));

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-line2 px-3 py-1.5 text-sm text-ink hover:bg-paper"
      >
        {formatDisplay(value)}
      </button>

      {open && (
        <div className="absolute bottom-full left-0 z-10 mb-2 w-80 rounded-2xl border border-line2 bg-paper p-5 shadow-popup">
          <p className="mb-3 text-center text-sm text-cream">pick a time</p>

          <div className="mb-4 flex items-center gap-2">
            <Wheel items={hourLabels} selectedIndex={hourIdx} onIndexChange={setHourIdx} />
            <span className="text-lg text-ink3">:</span>
            <Wheel items={minuteLabels} selectedIndex={minuteIdx} onIndexChange={setMinuteIdx} />
            <Wheel items={[...PERIODS]} selectedIndex={periodIdx} onIndexChange={setPeriodIdx} />
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="w-full rounded-xl bg-amber py-2.5 text-sm font-medium text-bg hover:opacity-90"
          >
            set reminder
          </button>

          {value && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="mt-2 w-full text-center text-xs text-ink3 hover:text-ink"
            >
              clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
