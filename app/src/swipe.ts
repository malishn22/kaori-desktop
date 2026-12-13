import { useRef } from 'react';
import { DELAY, SLOP } from './longPress';

const DISTANCE = 60; // px a finger must have travelled sideways, on release, to count

type Touch = {
  id: number;
  x: number;
  y: number;
  at: number;
  /** Past the slop and mostly sideways: the content is following the finger. */
  swiping: boolean;
};

/**
 * Swipe left or right with one finger. Spread `props` on the scrolling area (which needs
 * `touch-action: pan-y`, so the browser keeps vertical scrolling and leaves sideways movement
 * to us) and put `content` on the element inside it that should follow the finger.
 *
 * A finger held still for a long-press opens a menu instead (src/longPress.ts).
 */
export function useSwipe({ onLeft, onRight }: { onLeft: () => void; onRight: () => void }) {
  const content = useRef<HTMLDivElement>(null);
  const touch = useRef<Touch | null>(null);

  const follow = (dx: number) => {
    if (content.current) content.current.style.transform = dx ? `translateX(${dx}px)` : '';
  };
  const abandon = () => {
    touch.current = null;
    follow(0);
  };

  const props = {
    onPointerDown(e: React.PointerEvent) {
      abandon();
      const target = e.target as Element;
      // A second finger is not a swipe. Menus and sheets are portals: React sends us their
      // events although they are not inside the page.
      if (e.pointerType !== 'touch' || !e.isPrimary || !e.currentTarget.contains(target)) return;
      if (target.closest('input, textarea')) return;
      touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, swiping: false };
    },
    onPointerMove(e: React.PointerEvent) {
      const t = touch.current;
      if (!t || e.pointerId !== t.id) return;
      const dx = e.clientX - t.x;
      const dy = e.clientY - t.y;
      if (!t.swiping) {
        if (e.timeStamp - t.at >= DELAY) return abandon();
        if (Math.hypot(dx, dy) <= SLOP) return;
        if (Math.abs(dx) <= Math.abs(dy)) return abandon();
        t.swiping = true;
      }
      follow(dx);
    },
    onPointerUp(e: React.PointerEvent) {
      const t = touch.current;
      if (!t || e.pointerId !== t.id) return;
      const dx = e.clientX - t.x;
      abandon();
      if (!t.swiping || Math.abs(dx) < DISTANCE) return;
      if (dx < 0) onLeft();
      else onRight();
    },
    onPointerCancel: abandon,
  };

  return { props, content };
}
