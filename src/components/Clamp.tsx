import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const LINES = 8;
const LINE_HEIGHT = 22;
const MAX_HEIGHT = LINES * LINE_HEIGHT;

// Cuts a long text after eight lines, with a button to show the rest.
export function Clamp({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // One more line fits: a button in its place would save nothing.
    const measure = () => setLong(el.offsetHeight > MAX_HEIGHT + LINE_HEIGHT);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className="overflow-hidden" style={{ maxHeight: long && !open ? MAX_HEIGHT : undefined }}>
        <div ref={ref}>{children}</div>
      </div>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs text-ink3 hover:text-amber">
          {open ? 'show less' : 'show more'}
        </button>
      )}
    </>
  );
}
