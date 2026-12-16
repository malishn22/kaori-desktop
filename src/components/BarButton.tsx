import type { ReactNode } from 'react';

type Props = {
  onClick: () => void;
  icon: ReactNode;
  disabled?: boolean;
  label: string;
  title?: string;
};

// The save button at the right of the bar under an editor.
export function BarButton({ onClick, icon, disabled, label, title }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={title ?? label}
      className="flex size-12 items-center justify-center rounded-2xl bg-amber text-bg transition-transform hover:opacity-90 active:scale-95 disabled:opacity-40"
    >
      {icon}
    </button>
  );
}
