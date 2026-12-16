import { useState } from 'react';
import type { Folder, Note, Task } from 'kaori-core';
import { FolderColorPicker } from './FolderColorPicker';
import { KindSymbol } from '../KindSymbol';
import { PreviewText } from '../PreviewText';
import { DetailMenu } from '../DetailMenu';
import { BarButton } from '../BarButton';
import { ChevronIcon, CheckIcon, FolderIcon } from '../../assets/icons';
import { useHoldSync } from '../../hooks/useSync';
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

  const [editingName, setEditingName] = useState(false);
  useHoldSync(editingName && !isNew);
  const name = isNew || editingName ? draftName : folder.name;
  const color = isNew ? draftColor : folder.color;

  async function handleCreate() {
    if (!draftName.trim()) return;
    // Matches kaori-app's app/folder/new.tsx exactly: addFolder(name, color, '') —
    // mobile has no description/note input anywhere (creation or existing-folder
    // screens), the field exists in the type but is never user-settable. Desktop
    // previously had a textarea for it with no mobile counterpart; removed.
    await onCreate(draftName, draftColor, '');
  }

  const scopedNotes = isNew ? [] : notes.filter((n) => n.folder === folder.id && !n.archived);
  const scopedTasks = isNew ? [] : tasks.filter((t) => t.folder === folder.id && !t.archived && !t.done);

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <button
          onClick={onBack}
          aria-label="back"
          className="flex size-8 items-center justify-center rounded-lg text-ink3 transition-colors hover:bg-paper hover:text-ink active:opacity-70"
        >
          <ChevronIcon size={18} className="rotate-180" />
        </button>
        {!isNew && (
          <DetailMenu
            items={[
              { label: folder.pinned ? 'unpin' : 'pin', onClick: () => onPin(folder.id, !folder.pinned) },
              {
                label: folder.archived ? 'unarchive' : 'archive',
                onClick: () => onArchive(folder.id, !folder.archived),
              },
              { label: 'delete folder', confirmLabel: 'tap again to confirm', onClick: () => onDelete(folder.id) },
            ]}
          />
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mb-5 flex items-center gap-3">
          <span className="shrink-0" style={{ color }}>
            <FolderIcon size={20} className="stroke-2" />
          </span>
          <input
            value={name}
            onFocus={() => {
              if (!isNew) setDraftName(folder.name);
              setEditingName(true);
            }}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={async () => {
              if (!isNew && draftName.trim() && draftName !== folder.name) await onRename(folder.id, draftName);
              setEditingName(false);
            }}
            placeholder="folder name"
            className="flex-1 bg-transparent text-lg font-medium text-ink outline-none placeholder:text-ink4"
          />
        </div>

        <p className="mb-2 text-xs uppercase tracking-wide text-ink4">color</p>
        <FolderColorPicker
          value={color}
          onChange={(color) => {
            setDraftColor(color);
            if (!isNew) onColorChange(folder.id, color);
          }}
        />

        {!isNew && (
          <>
            {scopedNotes.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs uppercase tracking-wide text-ink4">notes</p>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {scopedNotes.map((n) => (
                    <li key={n.id} className="flex items-center gap-2.5 px-3 py-2">
                      <KindSymbol kind={n.kind ?? 'note'} />
                      <PreviewText text={n.text} links={n.links} maxLines={1} className="text-sm text-ink" />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {scopedTasks.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs uppercase tracking-wide text-ink4">actions</p>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {scopedTasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-2.5 px-3 py-2">
                      <KindSymbol kind="action" />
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

      {isNew && (
        <div className="flex items-center justify-end border-t border-line px-6 py-4">
          <BarButton onClick={handleCreate} icon={<CheckIcon size={22} />} disabled={!draftName.trim()} label="create folder" />
        </div>
      )}
    </div>
  );
}
