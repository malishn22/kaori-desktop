import type { ReactNode } from 'react';

type Props = {
  onClick: () => void;
  icon: ReactNode;
  disabled?: boolean;
  label: string;
};

// The one primary action button (save on detail screens, "+ new" on list screens),
// always the sole or right-aligned item in the same bottom bar row
// (`flex items-center justify-end/between border-t border-line px-6 py-4`) — a real
// in-flow row, not a floating overlay, so this button lands in the exact same on-screen
// position everywhere regardless of what screen it's on. Extracted once so its
// size/shape/style can't drift between call sites.
export function BarButton({ onClick, icon, disabled, label }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex size-12 items-center justify-center rounded-2xl bg-amber text-bg transition-transform hover:opacity-90 active:scale-95 disabled:opacity-40"
    >
      {icon}
    </button>
  );
}
