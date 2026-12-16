import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreIcon } from '../assets/icons';

type MenuItem = {
  label: string;
  onClick?: () => void;
  // Shown under the row when it is clicked, instead of firing onClick. `close` shuts the menu.
  expand?: (close: () => void) => ReactNode;
  // Rows without this fire immediately. Rows with it require a second click: the first
  // click swaps the row's own label to this string and turns it destructive-colored
  // (mirrors kaori-app's MenuRow "tap again to confirm" pattern instead of a native
  // confirm() dialog); the second click actually fires onClick. Resets if the menu
  // closes before the second click.
  confirmLabel?: string;
};

type Props = {
  items: MenuItem[];
};

// Overflow "more" menu for detail-screen headers (Note/Task/Routine/Folder) — replaces
// what used to be a row of plain text buttons ("delete", "pin", "archive", "pause") with
// a single three-dot trigger + dropdown, matching kaori-app's PageHeader moreButton +
// PopupMenu + MenuRow. Same click-outside-to-close popover mechanics as
// OptionPicker.tsx, anchored top-right below the trigger.
export function DetailMenu({ items }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmingIndex, setConfirmingIndex] = useState<number | null>(null);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setConfirmingIndex(null);
    setExpandedIndex(null);
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  function handleItemClick(item: MenuItem, index: number) {
    if (item.expand) {
      setExpandedIndex(expandedIndex === index ? null : index);
      return;
    }
    if (item.confirmLabel && confirmingIndex !== index) {
      setConfirmingIndex(index);
      return;
    }
    item.onClick?.();
    close();
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-label="more options"
        className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
      >
        <MoreIcon size={20} />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-10 mt-2 w-64 divide-y divide-line overflow-hidden rounded-2xl border border-line2 bg-paper shadow-popup">
          {items.map((item, i) => {
            const confirming = confirmingIndex === i;
            return (
              <div key={item.label}>
                <button
                  type="button"
                  onClick={() => handleItemClick(item, i)}
                  className="block w-full px-4 py-3 text-left text-sm transition-colors hover:bg-paper2 active:opacity-70"
                  style={confirming ? { color: '#c97060' } : undefined}
                >
                  <span className={confirming ? '' : 'text-ink2'}>
                    {confirming ? item.confirmLabel : item.label}
                  </span>
                </button>
                {item.expand && expandedIndex === i && <div className="px-4 pb-3">{item.expand(close)}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
