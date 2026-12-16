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
// see useDictation.ts) that was originally deferred. Save lives in the bottom bar below
// (BarButton.tsx), not here — it's a top-level action, not a text-formatting tool, so it
// belongs with the other per-screen controls (due date, reminder, folder) rather than
// mixed into this icon row.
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
    <div className="flex h-[46px] items-center gap-1 border-t border-line bg-bg px-2">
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
            className={`flex size-9 items-center justify-center rounded-full border text-amber transition-colors ${
              isListening ? 'border-amber bg-amber/[0.13]' : 'border-line2 hover:border-amber/50'
            }`}
          >
            <MicIcon size={18} />
          </button>

          <div className="mx-2 h-6 w-px bg-line2" />
        </>
      )}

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
