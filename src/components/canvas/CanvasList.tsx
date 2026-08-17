import type { Canvas } from 'kaori-core';
import { Underline } from '../Underline';
import { BarButton } from '../BarButton';
import { EmptyState } from '../EmptyState';
import { PlusIcon, BookmarkIcon } from '../../assets/icons';
import { CARD_TILTS } from '../../constants/cardTilts';

type Props = {
  canvases: Canvas[];
  onSelect: (id: string) => void;
  onNew: () => void;
  onPin: (id: string, pinned: boolean) => void;
};

// Structurally the same list as NoteList (pinned section, tilted rows, bottom "new" bar)
// so the section doesn't read as a different app. Rows show a date rather than a preview:
// thumbnails would mean rendering every scene to list four titles, which is exactly what
// keeping scenes out of the metadata query was meant to avoid.
export function CanvasList({ canvases, onSelect, onNew, onPin }: Props) {
  const visible = canvases.filter((c) => !c.archived);
  const pinned = visible.filter((c) => c.pinned);
  const unpinned = visible.filter((c) => !c.pinned);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="border-b border-line px-6 py-4">
        <h1 className="font-kalam text-lg font-bold">canvas</h1>
        <Underline width={44} className="mt-1 text-amber" />
      </header>

      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState variant="canvas" />
        ) : (
          <>
            {pinned.length > 0 && (
              <CanvasSectionList title="pinned" canvases={pinned} onSelect={onSelect} onPin={onPin} />
            )}
            {unpinned.length > 0 && (
              <CanvasSectionList
                title={pinned.length > 0 ? 'canvases' : undefined}
                canvases={unpinned}
                onSelect={onSelect}
                onPin={onPin}
              />
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end border-t border-line px-6 py-4">
        <BarButton onClick={onNew} icon={<PlusIcon size={22} />} label="new canvas" />
      </div>
    </div>
  );
}

function CanvasSectionList({
  title,
  canvases,
  onSelect,
  onPin,
}: {
  title?: string;
  canvases: Canvas[];
  onSelect: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
}) {
  return (
    <div>
      {title && (
        <div className="px-6 pb-2 pt-4">
          <p className="font-kalam text-sm font-bold text-ink2">{title}</p>
          <Underline width={26} className="mt-0.5 text-amber" />
        </div>
      )}
      <ul className="divide-y divide-line">
        {canvases.map((canvas, i) => (
          <li key={canvas.id} className="flex items-center hover:bg-paper">
            <button
              onClick={() => onSelect(canvas.id)}
              style={{ transform: `rotate(${CARD_TILTS[i % CARD_TILTS.length]}deg)` }}
              className="min-w-0 flex-1 py-3 pl-6 pr-2 text-left"
            >
              <p className="truncate text-sm text-ink">{canvas.title}</p>
              <p className="mt-1 text-xs text-ink4">edited {formatEdited(canvas.updatedAt)}</p>
            </button>
            <button
              onClick={() => onPin(canvas.id, !canvas.pinned)}
              aria-label={canvas.pinned ? 'unpin' : 'pin'}
              className={`flex shrink-0 items-center pl-2 pr-6 transition-colors active:opacity-70 ${
                canvas.pinned ? 'text-amber' : 'text-ink4 hover:text-amber'
              }`}
            >
              <BookmarkIcon size={15} filled={canvas.pinned} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Canvas is the first entity with a real updatedAt, so there's no shared helper to reuse
// — Note's date/time are display strings frozen at creation.
function formatEdited(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'never';
  const sameDay = new Date().toDateString() === d.toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
