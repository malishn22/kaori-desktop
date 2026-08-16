import { useEffect, useRef, useState } from 'react';
import { ChevronIcon } from '../../assets/icons';

type Option<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  // Hex color for a swatch dot next to each option's label — used for the accent
  // picker, omitted for the tone picker (tones aren't a single representative color).
  renderDot?: (value: T) => string;
};

// Generic popover reused for both the tone and accent pickers — same click-outside
// pattern as DueDatePicker.tsx/ReminderTimePicker.tsx, but opens top-full (downward)
// rather than bottom-full: those two live in a bottom edit toolbar near the window's
// bottom edge, whereas these rows sit near the top of a scrollable settings page.
export function OptionPicker<T extends string>({ value, options, onChange, renderDot }: Props<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border border-line2 px-3 py-1.5 text-sm text-ink hover:bg-paper"
      >
        {renderDot && (
          <span className="size-2.5 rounded-full" style={{ backgroundColor: renderDot(value) }} />
        )}
        {current?.label ?? value}
        <ChevronIcon size={12} className="rotate-90 text-ink4" />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-10 mt-2 w-44 rounded-2xl border border-line2 bg-paper p-1.5 shadow-popup">
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                  active ? 'bg-amber/20 text-amber' : 'text-ink2 hover:bg-paper2 hover:text-ink'
                }`}
              >
                {renderDot && (
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: renderDot(option.value) }} />
                )}
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
