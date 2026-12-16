import type { Folder } from 'kaori-core';
import { FolderIcon } from '../assets/icons';

// The folder an entry is in. An icon rather than a dot, because a dot is an action's symbol.
export function FolderTag({ folder }: { folder: Folder }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="shrink-0" style={{ color: folder.color }}>
        <FolderIcon size={13} className="stroke-2" />
      </span>
      <span className="truncate">{folder.name}</span>
    </span>
  );
}
