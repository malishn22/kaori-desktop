import { useEffect, useRef, type RefObject } from 'react';

/**
 * Close a popover on a click outside `ref`, or on Escape, which then does nothing else. The `anchor`
 * is the button that opened it, which closes it by itself.
 */
export function useDismiss(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  close: () => void,
  anchor?: RefObject<HTMLElement | null>,
) {
  const latest = useRef(close);
  latest.current = close;

  useEffect(() => {
    if (!open) return;
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (ref.current && !ref.current.contains(target) && !anchor?.current?.contains(target)) latest.current();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      latest.current();
    }
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, ref, anchor]);
}
