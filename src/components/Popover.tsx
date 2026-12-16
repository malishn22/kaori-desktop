import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useDismiss } from '../hooks/useDismiss';

const GAP = 6; // px between the button and the popover
const MARGIN = 8; // px kept free to the window's edge

type Props = {
  /** The button it belongs to. A click on that doesn't close it, so the button can toggle it. */
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  children: ReactNode;
};

// Opens under its button, or over it where there is no room. Placed in the window rather than in
// the page, so a scrolling list doesn't cut it off.
export function Popover({ anchor, onClose, className = '', children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useDismiss(true, ref, onClose, anchor);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const button = anchor.current?.getBoundingClientRect();
      if (!button) return;
      const below = button.bottom + GAP;
      const above = button.top - GAP - el.offsetHeight;
      const fitsBelow = below + el.offsetHeight <= window.innerHeight - MARGIN;
      const top = fitsBelow || above < MARGIN ? below : above;
      setPosition({
        left: Math.max(MARGIN, Math.min(button.left, window.innerWidth - el.offsetWidth - MARGIN)),
        top: Math.max(MARGIN, Math.min(top, window.innerHeight - el.offsetHeight - MARGIN)),
      });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  return (
    <div
      ref={ref}
      style={position}
      className={`fixed z-30 max-h-[calc(100vh-16px)] cursor-default overflow-y-auto rounded-2xl border border-line2 bg-paper shadow-popup ${className}`}
    >
      {children}
    </div>
  );
}
