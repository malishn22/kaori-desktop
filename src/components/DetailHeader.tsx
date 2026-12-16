import { KIND_COLORS, type EntryKind, type Folder } from 'kaori-core';
import { ChevronIcon, EditIcon } from '../assets/icons';
import { DetailMenu } from './DetailMenu';
import { FolderTag } from './FolderTag';
import { KindSymbol } from './KindSymbol';
import type { MenuItem } from './MenuItems';

type Props = {
  kind?: EntryKind;
  label: string;
  folder?: Folder;
  editing: boolean;
  /** Cancelling was clicked once and would throw away a change. */
  confirming: boolean;
  onBack: () => void;
  onCancel: () => void;
  onEdit: () => void;
  menu: MenuItem[];
};

const BUTTON =
  'flex size-8 shrink-0 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70';

// The bar over an open entry: what it is, and what can be done with it.
export function DetailHeader({ kind, label, folder, editing, confirming, onBack, onCancel, onEdit, menu }: Props) {
  return (
    <header className="flex h-[70px] shrink-0 items-center gap-2 border-b border-line px-6">
      {/* Only where the entry takes the place of the list, see SplitView. */}
      {!editing && (
        <button
          type="button"
          onClick={onBack}
          aria-label="back"
          title="back (Esc)"
          className={`-ml-2 min-[900px]:hidden ${BUTTON}`}
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[13px] text-ink3">
        {kind && <KindSymbol kind={kind} />}
        <span className="shrink-0" style={kind && { color: KIND_COLORS[kind] }}>
          {label}
        </span>
        {folder && (
          <>
            <span className="opacity-40">·</span>
            <FolderTag folder={folder} />
          </>
        )}
      </div>
      {editing ? (
        <button
          type="button"
          onClick={onCancel}
          title="cancel (Esc)"
          className={`shrink-0 rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-paper ${
            confirming ? '' : 'text-ink3 hover:text-ink'
          }`}
          style={confirming ? { color: '#c97060' } : undefined}
        >
          {confirming ? 'again to discard' : 'cancel'}
        </button>
      ) : (
        <>
          <button type="button" onClick={onEdit} aria-label="edit" title="edit (Enter)" className={BUTTON}>
            <EditIcon size={18} />
          </button>
          <DetailMenu items={menu} />
        </>
      )}
    </header>
  );
}
