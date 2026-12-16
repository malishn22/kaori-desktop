import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { useHoldSync } from './useSync';

const START_DISTANCE = 5; // px of movement that make it a drag instead of a click
const SCROLL_EDGE = 48; // px from the top or bottom of the list where it starts to scroll
const SCROLL_SPEED = 10; // px per frame

type Drag = { id: string; from: number; to: number; offset: number; height: number };

/**
 * Reorder a list of equally high rows by dragging them, or with Alt+Up / Alt+Down. `ids` is the
 * order to show: it includes a drop that is still being stored.
 */
export function useDragReorder(
  storedIds: string[],
  scrollRef: RefObject<HTMLElement | null>,
  onReorder: (orderedIds: string[]) => Promise<void>,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [saving, setSaving] = useState<string[] | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const justDragged = useRef(false);
  const ids = saving ?? storedIds;

  useHoldSync(drag !== null);
  useEffect(() => () => stopRef.current?.(), []);

  async function move(from: number, to: number) {
    if (to === from || to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    setSaving(next);
    try {
      await onReorder(next);
    } finally {
      setSaving(null);
    }
  }

  function start(e: PointerEvent<HTMLElement>, id: string, from: number) {
    if (e.button !== 0 || !e.isPrimary || saving || stopRef.current) return;
    const row = e.currentTarget;
    const list = scrollRef.current;
    if (!list) return;

    const { pointerId, clientY: startY } = e;
    const startScroll = list.scrollTop;
    const height = row.getBoundingClientRect().height;
    let y = startY;
    let to = from;
    let frame = 0;

    const update = () => {
      const top = -from * height;
      const bottom = (ids.length - 1 - from) * height;
      const offset = Math.min(bottom, Math.max(top, y - startY + list.scrollTop - startScroll));
      to = from + Math.round(offset / height);
      setDrag({ id, from, to, offset, height });
    };

    const scroll = () => {
      const box = list.getBoundingClientRect();
      const before = list.scrollTop;
      if (y < box.top + SCROLL_EDGE) list.scrollTop -= SCROLL_SPEED;
      else if (y > box.bottom - SCROLL_EDGE) list.scrollTop += SCROLL_SPEED;
      if (list.scrollTop !== before) update();
      frame = requestAnimationFrame(scroll);
    };

    const onMove = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      y = event.clientY;
      if (!frame) {
        if (Math.abs(y - startY) < START_DISTANCE) return;
        row.setPointerCapture(pointerId);
        frame = requestAnimationFrame(scroll);
      }
      update();
    };

    const stop = () => {
      stopRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      if (!frame) return;
      cancelAnimationFrame(frame);
      setDrag(null);
    };

    const onUp = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const dragged = frame !== 0;
      stop();
      if (!dragged) return;
      ignoreClick();
      void move(from, to);
    };

    const onCancel = (event: globalThis.PointerEvent) => {
      if (event.pointerId === pointerId) stop();
    };

    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !frame) return;
      event.preventDefault();
      stop();
      // The button is still down; letting go of it must not open the row.
      justDragged.current = true;
      window.addEventListener('pointerup', ignoreClick, { once: true });
    };

    stopRef.current = stop;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  }

  // The browser sends a click right after the button is let go.
  function ignoreClick() {
    justDragged.current = true;
    setTimeout(() => {
      justDragged.current = false;
    });
  }

  function rowProps(id: string, index: number) {
    const dragged = drag?.id === id;
    let shift = 0;
    if (drag) {
      if (dragged) shift = drag.offset;
      else if (index > drag.from && index <= drag.to) shift = -drag.height;
      else if (index < drag.from && index >= drag.to) shift = drag.height;
    }
    return {
      style: {
        transform: shift ? `translateY(${shift}px)` : undefined,
        // Only during a drag: on drop the rows are already where they belong.
        transition: drag && !dragged ? 'transform 150ms ease' : undefined,
      },
      onPointerDown: (e: PointerEvent<HTMLElement>) => start(e, id, index),
      onClickCapture: (e: MouseEvent) => {
        if (justDragged.current) e.stopPropagation();
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        if (!saving && !drag) void move(index, index + (e.key === 'ArrowUp' ? -1 : 1));
      },
    };
  }

  return { ids, draggedId: drag?.id ?? null, rowProps };
}
