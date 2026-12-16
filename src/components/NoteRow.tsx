import type { Folder, Note } from 'kaori-core';
import { computeDisplayStrings } from 'kaori-core';
import { useContextMenu } from './ContextMenu';
import { useFolderDrop } from './FolderDrop';
import { FolderTag } from './FolderTag';
import { KindSymbol } from './KindSymbol';
import { PinButton } from './PinButton';
import { PreviewText } from './PreviewText';
import { noteMenu, type EntryActions } from './entryMenus';
import { rowStyle } from './rowStyle';

type Props = {
  note: Note;
  folders: Folder[];
  actions: EntryActions;
  selected: boolean;
  onSelect: () => void;
  /** Left out on the folder's own page. */
  showFolder?: boolean;
};

export function NoteRow({ note, folders, actions, selected, onSelect, showFolder = true }: Props) {
  const openMenu = useContextMenu();
  const drop = useFolderDrop();
  const folder = showFolder ? folders.find((f) => f.id === note.folder) : undefined;
  // Not the stored strings: the phone writes "today" there.
  const { date, time } = computeDisplayStrings(note.createdAt);

  return (
    <li
      onPointerDown={(e) =>
        drop.start(e, {
          kind: note.kind ?? 'note',
          text: note.text,
          folder: note.folder,
          onDrop: (folder) => actions.updateNote(note.id, { folder }),
        })
      }
      onContextMenu={(e) => openMenu(e, noteMenu(note, folders, actions))}
      className={`flex items-center ${rowStyle(selected)}`}
    >
      <button
        data-entry
        aria-current={selected}
        onClick={onSelect}
        className="flex min-w-0 flex-1 gap-3 py-3 pl-6 pr-2 text-left outline-none focus-visible:bg-paper2"
      >
        <span className="mt-[3px]">
          <KindSymbol kind={note.kind ?? 'note'} />
        </span>
        <div className="min-w-0 flex-1">
          {note.text.trim() ? (
            <PreviewText text={note.text} links={note.links} className="text-sm text-ink" />
          ) : (
            <p className="text-sm text-ink4">empty note</p>
          )}
          <p className="mt-1 flex items-center gap-1 text-xs text-ink4">
            <span className="shrink-0">
              {date} · {time}
            </span>
            {folder && (
              <>
                <span>·</span>
                <FolderTag folder={folder} />
              </>
            )}
          </p>
        </div>
      </button>
      <PinButton pinned={note.pinned} onPin={(pinned) => actions.pinNote(note.id, pinned)} />
    </li>
  );
}
