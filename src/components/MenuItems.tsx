import { useState, type ReactNode } from 'react';

export type MenuItem = {
  label: string;
  onClick?: () => void;
  // Shown under the row when it is clicked, instead of firing onClick. `close` shuts the menu.
  expand?: (close: () => void) => ReactNode;
  // Rows with this need a second click: the first one turns the row into this label.
  confirmLabel?: string;
};

// The rows of a menu, the same in the "more" menu of an entry and in the right-click menu.
export function MenuItems({ items, close }: { items: MenuItem[]; close: () => void }) {
  const [confirmingIndex, setConfirmingIndex] = useState<number | null>(null);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  function handleClick(item: MenuItem, index: number) {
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
    <div className="divide-y divide-line">
      {items.map((item, i) => {
        const confirming = confirmingIndex === i;
        return (
          <div key={item.label}>
            <button
              type="button"
              onClick={() => handleClick(item, i)}
              className="block w-full px-4 py-2.5 text-left text-sm transition-colors hover:bg-paper2 active:opacity-70"
              style={confirming ? { color: '#c97060' } : undefined}
            >
              <span className={confirming ? '' : 'text-ink2'}>{confirming ? item.confirmLabel : item.label}</span>
            </button>
            {item.expand && expandedIndex === i && <div className="px-4 pb-3 pt-1">{item.expand(close)}</div>}
          </div>
        );
      })}
    </div>
  );
}
