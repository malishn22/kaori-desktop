import type { ReactNode } from 'react';
import {
  CircleIcon,
  DotLineIcon,
  NumberedListIcon,
  StrikethroughIcon,
  MicIcon,
} from '../assets/icons';

type Props = {
  onCheckbox: () => void;
  onDotted: () => void;
  onNumbered: () => void;
  onStrikethrough: () => void;
  isListening: boolean;
  onMicToggle: () => void;
};

// Ported from kaori-app's FormatToolbar.tsx, now including the mic button (dictation —
// see useDictation.ts) that was originally deferred, minus its now-purposeless leading
// divider. Save lives in the bottom bar below (BarButton.tsx), not here — it's a
// top-level action, not a text-formatting tool, so it belongs with the other per-screen
// controls (due date, reminder, folder) rather than mixed into this icon row.
export function FormatToolbar({
  onCheckbox,
  onDotted,
  onNumbered,
  onStrikethrough,
  isListening,
  onMicToggle,
}: Props) {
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
      <ToolbarButton onClick={onMicToggle} label={isListening ? 'stop dictation' : 'start dictation'} active={isListening}>
        <MicIcon size={20} />
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton({
  onClick,
  label,
  active,
  children,
}: {
  onClick: () => void;
  label: string;
  active?: boolean;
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
      // Active state (currently just dictation, mid-recording) reuses the same
      // amber-tint-on-dark convention as selected states elsewhere (WeekdaySelector,
      // DueDatePicker's selected day) rather than introducing a new color.
      className={`flex size-10 items-center justify-center rounded-lg text-amber hover:bg-paper ${
        active ? 'bg-amber/20' : ''
      }`}
    >
      {children}
    </button>
  );
}
