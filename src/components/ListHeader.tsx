import type { ReactNode } from 'react';
import { PlusIcon } from '../assets/icons';
import { shortcutLabel } from '../hooks/useShortcuts';
import { Underline } from './Underline';

type Props = {
  title: string;
  /** In front of the title, e.g. a folder's icon. */
  icon?: ReactNode;
  newLabel: string;
  onNew: () => void;
  /** Between the title and the + button. */
  children?: ReactNode;
};

export function ListHeader({ title, icon, newLabel, onNew, children }: Props) {
  return (
    <header className="flex h-[70px] shrink-0 items-center gap-2 border-b border-line pl-6 pr-4">
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-2 text-lg font-kalam font-bold">
          {icon}
          <span className="truncate">{title}</span>
        </h1>
        <Underline width={40} className="mt-1 text-amber" />
      </div>
      {children}
      <button
        type="button"
        onClick={onNew}
        aria-label={newLabel}
        title={`${newLabel} (${shortcutLabel('N')})`}
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber text-bg transition-transform hover:opacity-90 active:scale-95"
      >
        <PlusIcon size={18} />
      </button>
    </header>
  );
}
