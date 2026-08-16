import { useState } from 'react';
import type { Folder, Note, Task } from 'kaori-core';
import { FolderColorPicker } from './FolderColorPicker';
import { PreviewText } from '../PreviewText';
import { FOLDER_COLORS } from '../../constants/folderColors';

type Props = {
  folder: Folder | null; // null = creating a new folder
  notes: Note[];
  tasks: Task[];
  onBack: () => void;
  onCreate: (name: string, color: string, note: string) => void | Promise<void>;
  onRename: (id: string, name: string) => void | Promise<void>;
  onColorChange: (id: string, color: string) => void | Promise<void>;
  onPin: (id: string, pinned: boolean) => void | Promise<void>;
  onArchive: (id: string, archived: boolean) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
};

// Folder.name/note are plain text (not the checkbox/bullet markup system Note.text/
// Task.title/Routine.title use), so this doesn't reuse NoteEditor/FormatToolbar —
// plain inputs are the right fit here.
export function FolderDetail({
  folder,
  notes,
  tasks,
  onBack,
  onCreate,
  onRename,
  onColorChange,
  onPin,
  onArchive,
  onDelete,
}: Props) {
  const isNew = folder === null;
  const [draftName, setDraftName] = useState(folder?.name ?? '');
  const [draftColor, setDraftColor] = useState(folder?.color ?? FOLDER_COLORS[0]);
  const [draftNote, setDraftNote] = useState(folder?.note ?? '');

  async function handleCreate() {
    if (!draftName.trim()) return;
    await onCreate(draftName, draftColor, draftNote);
  }

  const scopedNotes = isNew ? [] : notes.filter((n) => n.folder === folder.id && !n.archived);
  const scopedTasks = isNew ? [] : tasks.filter((t) => t.folder === folder.id && !t.archived && !t.done);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button onClick={onBack} className="text-sm text-ink3 hover:text-ink">
          ‹ back
        </button>
        {!isNew && (
          <div className="flex items-center gap-4">
            <button
              onClick={() => onPin(folder.id, !folder.pinned)}
              className="text-sm text-ink3 hover:text-ink"
            >
              {folder.pinned ? 'unpin' : 'pin'}
            </button>
            <button
              onClick={() => onArchive(folder.id, !folder.archived)}
              className="text-sm text-ink3 hover:text-ink"
            >
              {folder.archived ? 'unarchive' : 'archive'}
            </button>
            <button onClick={() => onDelete(folder.id)} className="text-sm text-ink3 hover:text-ink">
              delete
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mb-5 flex items-center gap-3">
          <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: draftColor }} />
          <input
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={() => !isNew && draftName.trim() && onRename(folder.id, draftName)}
            placeholder="folder name"
            className="flex-1 bg-transparent text-lg font-medium text-ink outline-none placeholder:text-ink4"
          />
        </div>

        <p className="mb-2 text-xs uppercase tracking-wide text-ink4">color</p>
        <FolderColorPicker
          value={draftColor}
          onChange={(color) => {
            setDraftColor(color);
            if (!isNew) onColorChange(folder.id, color);
          }}
        />

        <p className="mb-2 mt-5 text-xs uppercase tracking-wide text-ink4">description</p>
        <textarea
          value={draftNote}
          onChange={(e) => setDraftNote(e.target.value)}
          placeholder="what's this folder for…"
          rows={3}
          className="w-full resize-none rounded-lg border border-line2 bg-transparent px-3 py-2 text-sm text-ink outline-none placeholder:text-ink4"
        />

        {isNew ? (
          <button
            onClick={handleCreate}
            disabled={!draftName.trim()}
            className="mt-5 rounded-lg bg-amber px-4 py-2 text-sm font-medium text-bg hover:opacity-90 disabled:opacity-40"
          >
            create folder
          </button>
        ) : (
          <>
            {scopedNotes.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs uppercase tracking-wide text-ink4">notes</p>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {scopedNotes.map((n) => (
                    <li key={n.id} className="px-3 py-2">
                      <PreviewText text={n.text} links={n.links} maxLines={1} className="text-sm text-ink" />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {scopedTasks.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs uppercase tracking-wide text-ink4">tasks</p>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {scopedTasks.map((t) => (
                    <li key={t.id} className="px-3 py-2">
                      <PreviewText text={t.title} links={t.links} maxLines={1} className="text-sm text-ink" />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {scopedNotes.length === 0 && scopedTasks.length === 0 && (
              <p className="mt-6 text-sm text-ink4">nothing in this folder yet</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
