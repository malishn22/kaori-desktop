import { useEffect, useRef } from 'react';
import type { Anchor } from './components/Menu';

export const DELAY = 500; // ms, about Android's own long-press timeout
export const SLOP = 10; // px a finger may drift before it counts as a scroll or drag

/**
 * Open a menu on right-click (desktop) and on long-press (phone). Android's WebView usually
 * reports a long-press as a `contextmenu` event, but not on every version or element, so a
 * touch also starts a timer. Whichever comes first opens the menu; the other, and the click
 * the lifted finger would send, are ignored until the next touch.
 *
 * Returns `bind(item)`: spread its props on each element that has a menu (one finger, so one
 * timer serves a whole list).
 */
export function useLongPress<T = void>(open: (at: Anchor, item: T) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<Anchor | null>(null);
  // This touch already opened the menu: swallow its contextmenu and click.
  const opened = useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  return (item: T) => ({
    onPointerDown(e: React.PointerEvent) {
      cancel();
      opened.current = false;
      if (e.pointerType !== 'touch') {
        touchStart.current = null;
        return;
      }
      const at = { x: e.clientX, y: e.clientY };
      touchStart.current = at;
      timer.current = setTimeout(() => {
        timer.current = null;
        opened.current = true;
        // Android may have started selecting text under the finger in the same instant.
        window.getSelection()?.removeAllRanges();
        open(at, item);
      }, DELAY);
    },
    onPointerMove(e: React.PointerEvent) {
      const s = touchStart.current;
      if (s && timer.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLOP) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu(e: React.MouseEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (opened.current) return;
      cancel();
      if (touchStart.current) opened.current = true;
      open({ x: e.clientX, y: e.clientY }, item);
    },
    onClickCapture(e: React.MouseEvent) {
      if (!opened.current) return;
      opened.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });
}
