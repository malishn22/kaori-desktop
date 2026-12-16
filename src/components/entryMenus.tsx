import { useState } from 'react';
import type { Folder, Note, Routine, Task } from 'kaori-core';
import type { useFolders } from '../hooks/useFolders';
import type { useNotes } from '../hooks/useNotes';
import type { useRoutines } from '../hooks/useRoutines';
import type { useTasks } from '../hooks/useTasks';
import { useHoldSync } from '../hooks/useSync';
import { FolderIcon } from '../assets/icons';
import { KindSelector } from './KindSelector';
import { FolderColorPicker } from './folders/FolderColorPicker';
import type { MenuItem } from './MenuItems';

/** Everything that can be done to an entry or a folder. Made once, in App.tsx. */
export type EntryActions = Pick<ReturnType<typeof useNotes>, 'updateNote' | 'pinNote' | 'archiveNote' | 'deleteNote'> &
  Pick<ReturnType<typeof useTasks>, 'updateTask' | 'pinTask' | 'archiveTask' | 'deleteTask'> &
  Pick<
    ReturnType<typeof useRoutines>,
    'updateRoutine' | 'pinRoutine' | 'archiveRoutine' | 'deleteRoutine' | 'toggleRoutineDone'
  > &
  Pick<
    ReturnType<typeof useFolders>,
    'renameFolder' | 'updateFolderColor' | 'pinFolder' | 'archiveFolder' | 'deleteFolder'
  > & {
    /** Finish an action. It can be undone for a few seconds. */
    toggleTask: (task: Task) => Promise<void>;
    convertNote: (note: Note) => Promise<void>;
    convertTask: (task: Task) => Promise<void>;
  };

const CONFIRM = 'click again to confirm';

function moveItem(current: string | null, folders: Folder[], onMove: (folderId: string | null) => void): MenuItem[] {
  const options = folders.filter((f) => !f.archived);
  if (options.length === 0) return [];
  return [
    {
      label: 'move to folder',
      expand: (close) => (
        <div className="-mx-2 max-h-56 overflow-y-auto">
          {[null, ...options].map((folder) => (
            <button
              key={folder?.id ?? ''}
              type="button"
              onClick={() => {
                onMove(folder?.id ?? null);
                close();
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-paper2 ${
                current === (folder?.id ?? null) ? 'text-amber' : 'text-ink2'
              }`}
            >
              <span className="shrink-0" style={{ color: folder?.color }}>
                {folder ? <FolderIcon size={14} className="stroke-2" /> : <span className="block w-3.5" />}
              </span>
              <span className="truncate">{folder?.name ?? 'no folder'}</span>
            </button>
          ))}
        </div>
      ),
    },
  ];
}

export function noteMenu(note: Note, folders: Folder[], actions: EntryActions): MenuItem[] {
  return [
    { label: note.pinned ? 'unpin' : 'pin', onClick: () => actions.pinNote(note.id, !note.pinned) },
    {
      label: 'change kind',
      expand: (close) => (
        <KindSelector
          selected={note.kind ?? 'note'}
          onSelect={(kind) => {
            if (kind !== 'action') actions.updateNote(note.id, { kind });
            close();
          }}
        />
      ),
    },
    ...moveItem(note.folder, folders, (folder) => actions.updateNote(note.id, { folder })),
    { label: 'convert to action', onClick: () => actions.convertNote(note) },
    { label: 'archive', onClick: () => actions.archiveNote(note.id, true) },
    { label: 'delete', confirmLabel: CONFIRM, onClick: () => actions.deleteNote(note.id) },
  ];
}

export function taskMenu(task: Task, folders: Folder[], actions: EntryActions): MenuItem[] {
  return [
    { label: 'mark done', onClick: () => actions.toggleTask(task) },
    { label: task.pinned ? 'unpin' : 'pin', onClick: () => actions.pinTask(task.id, !task.pinned) },
    ...(task.reminderAt
      ? [{ label: 'mute reminder', onClick: () => actions.updateTask(task.id, { reminderAt: null }) }]
      : []),
    ...moveItem(task.folder, folders, (folder) => actions.updateTask(task.id, { folder })),
    { label: 'convert to note', onClick: () => actions.convertTask(task) },
    { label: 'archive', onClick: () => actions.archiveTask(task.id, true) },
    { label: 'delete', confirmLabel: CONFIRM, onClick: () => actions.deleteTask(task.id) },
  ];
}

export function routineMenu(routine: Routine, actions: EntryActions): MenuItem[] {
  return [
    {
      label: routine.active ? 'pause routine' : 'resume routine',
      onClick: () => actions.updateRoutine(routine.id, { active: !routine.active }),
    },
    { label: routine.pinned ? 'unpin' : 'pin', onClick: () => actions.pinRoutine(routine.id, !routine.pinned) },
    ...(routine.reminderTime
      ? [{ label: 'mute reminder', onClick: () => actions.updateRoutine(routine.id, { reminderTime: null }) }]
      : []),
    { label: 'archive', onClick: () => actions.archiveRoutine(routine.id, true) },
    { label: 'delete', confirmLabel: CONFIRM, onClick: () => actions.deleteRoutine(routine.id) },
  ];
}

export function folderMenu(folder: Folder, actions: EntryActions): MenuItem[] {
  return [
    {
      label: 'rename',
      expand: (close) => (
        <RenameField
          name={folder.name}
          onRename={(name) => {
            if (name !== folder.name) actions.renameFolder(folder.id, name);
            close();
          }}
        />
      ),
    },
    {
      label: 'change color',
      expand: (close) => (
        <FolderColorPicker
          value={folder.color}
          onChange={(color) => {
            actions.updateFolderColor(folder.id, color);
            close();
          }}
        />
      ),
    },
    { label: folder.pinned ? 'unpin' : 'pin', onClick: () => actions.pinFolder(folder.id, !folder.pinned) },
    { label: 'archive', onClick: () => actions.archiveFolder(folder.id, true) },
    { label: 'delete folder', confirmLabel: CONFIRM, onClick: () => actions.deleteFolder(folder.id) },
  ];
}

function RenameField({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  useHoldSync(true);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) onRename(draft.trim());
      }}
      className="flex gap-2"
    >
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        aria-label="folder name"
        className="min-w-0 flex-1 rounded-lg border border-line2 bg-transparent px-2 py-1 text-sm text-ink outline-none focus:border-amber/50"
      />
      <button type="submit" disabled={!draft.trim()} className="text-sm text-amber disabled:opacity-40">
        save
      </button>
    </form>
  );
}
