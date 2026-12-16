import type { ReactNode } from 'react';
import { CircleIcon, DotLineIcon, NumberedListIcon, StrikethroughIcon, MicIcon } from '../assets/icons';

type Props = {
  onCheckbox: () => void;
  onDotted: () => void;
  onNumbered: () => void;
  onStrikethrough: () => void;
  isListening: boolean;
  onMicToggle: () => void;
  isMicAvailable: boolean;
};

// Ported from kaori-app's FormatToolbar.tsx, now including the mic button (dictation —
// see useDictation.ts) that was originally deferred.
export function FormatToolbar({
  onCheckbox,
  onDotted,
  onNumbered,
  onStrikethrough,
  isListening,
  onMicToggle,
  isMicAvailable,
}: Props) {
  return (
    <div className="flex items-center">
      {/* Mic gets mobile's own distinct circular-border treatment, plus a divider,
          rather than sharing the square ToolbarButton style with the formatting
          buttons — it's a different kind of action (dictation toggle vs. text
          markup), not just one more item in the row. */}
      {isMicAvailable && (
        <>
          <button
            type="button"
            aria-label={isListening ? 'stop dictation' : 'start dictation'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onMicToggle}
            className={`flex size-7 items-center justify-center rounded-full border text-amber transition-colors ${
              isListening ? 'border-amber bg-amber/[0.13]' : 'border-line2 hover:border-amber/50'
            }`}
          >
            <MicIcon size={15} />
          </button>

          <div className="mx-2 h-5 w-px bg-line2" />
        </>
      )}

      <ToolbarButton onClick={onCheckbox} label="insert checkbox">
        <CircleIcon size={16} />
      </ToolbarButton>
      <ToolbarButton onClick={onDotted} label="insert bullet">
        <DotLineIcon size={16} />
      </ToolbarButton>
      <ToolbarButton onClick={onNumbered} label="insert numbered list">
        <NumberedListIcon size={16} />
      </ToolbarButton>
      <ToolbarButton onClick={onStrikethrough} label="strikethrough">
        <StrikethroughIcon size={14} />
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
      title={label}
      // Keep focus on the textarea when a toolbar button is clicked, so its selection
      // highlight doesn't visually collapse mid-interaction.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      // Active state (currently just dictation, mid-recording) reuses the same
      // amber-tint-on-dark convention as selected states elsewhere (WeekdaySelector,
      // DueDatePicker's selected day) rather than introducing a new color.
      className={`flex size-7 items-center justify-center rounded-lg text-ink3 hover:bg-paper2 hover:text-amber ${
        active ? 'bg-amber/20' : ''
      }`}
    >
      {children}
    </button>
  );
}
