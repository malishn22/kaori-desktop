import type { ReactNode } from 'react';
import {
  CircleIcon,
  DotLineIcon,
  NumberedListIcon,
  StrikethroughIcon,
} from '../assets/icons';

type Props = {
  onCheckbox: () => void;
  onDotted: () => void;
  onNumbered: () => void;
  onStrikethrough: () => void;
};

// Ported from kaori-app's FormatToolbar.tsx, minus the mic button (dictation is
// deferred) and its now-purposeless leading divider.
export function FormatToolbar({ onCheckbox, onDotted, onNumbered, onStrikethrough }: Props) {
  return (
    <div className="flex h-[46px] items-center gap-1 border-t border-line bg-bg px-2">
      <ToolbarButton onClick={onCheckbox} label="insert checkbox">
        <CircleIcon size={22} />
      </ToolbarButton>
      <ToolbarButton onClick={onDotted} label="insert bullet">
        <DotLineIcon size={20} />
      </ToolbarButton>
      <ToolbarButton onClick={onNumbered} label="insert numbered list">
        <NumberedListIcon size={20} />
      </ToolbarButton>
      <ToolbarButton onClick={onStrikethrough} label="strikethrough">
        <StrikethroughIcon size={16} />
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      // Keep focus on the textarea when a toolbar button is clicked, so its selection
      // highlight doesn't visually collapse mid-interaction.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-lg text-amber hover:bg-paper"
    >
      {children}
    </button>
  );
}
