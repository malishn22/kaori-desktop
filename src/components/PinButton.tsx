import type { PointerEvent } from 'react';
import { BookmarkIcon } from '../assets/icons';

type Props = {
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onPointerDown?: (e: PointerEvent) => void;
};

// The pin at the end of a row.
export function PinButton({ pinned, onPin, onPointerDown }: Props) {
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onClick={() => onPin(!pinned)}
      aria-label={pinned ? 'unpin' : 'pin'}
      title={pinned ? 'unpin' : 'pin'}
      className={`flex shrink-0 items-center self-stretch pl-2 pr-6 transition-colors active:opacity-70 ${
        pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
      }`}
    >
      <BookmarkIcon size={15} filled={pinned} />
    </button>
  );
}
