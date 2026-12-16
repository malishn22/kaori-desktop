import type { Folder } from 'kaori-core';
import { FolderIcon } from '../assets/icons';

type Props = {
  folders: Folder[];
  /** The folder it is in now, or null for none. Left out if there isn't one answer. */
  current?: string | null;
  onChoose: (folder: string | null) => void;
};

export function FolderChoice({ folders, current, onChoose }: Props) {
  return (
    <div className="max-h-56 overflow-y-auto">
      {[null, ...folders.filter((f) => !f.archived)].map((folder) => (
        <button
          key={folder?.id ?? ''}
          type="button"
          onClick={() => onChoose(folder?.id ?? null)}
          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-paper2 ${
            current === (folder?.id ?? null) ? 'text-amber' : 'text-ink2'
          }`}
        >
          <span className="w-3.5 shrink-0" style={{ color: folder?.color }}>
            {folder && <FolderIcon size={14} className="stroke-2" />}
          </span>
          <span className="truncate">{folder?.name ?? 'no folder'}</span>
        </button>
      ))}
    </div>
  );
}
