import { useRef, useState } from 'react';
import { MoreIcon } from '../assets/icons';
import { useDismiss } from '../hooks/useDismiss';
import { MenuItems, type MenuItem } from './MenuItems';

// The three-dot "more" menu in the header of an entry or a folder.
export function DetailMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, containerRef, close);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="more options"
        title="more"
        className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
      >
        <MoreIcon size={20} />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-20 mt-2 max-h-[70vh] w-64 overflow-y-auto rounded-2xl border border-line2 bg-paper shadow-popup">
          <MenuItems items={items} close={close} />
        </div>
      )}
    </div>
  );
}
