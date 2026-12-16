import { useState } from 'react';
import type { Folder, Note, Routine, Task } from 'kaori-core';
import type { useFolders } from '../hooks/useFolders';
import type { useNotes } from '../hooks/useNotes';
import type { useRoutines } from '../hooks/useRoutines';
import type { useTasks } from '../hooks/useTasks';
import { useHoldSync } from '../hooks/useSync';
import { FolderChoice } from './FolderChoice';
import { KindSelector } from './KindSelector';
import { FolderColorPicker } from './folders/FolderColorPicker';
import type { MenuItem } from './MenuItems';

/** Everything that can be done to an entry or a folder. Made once, in App.tsx. */
export type EntryActions = Pick<ReturnType<typeof useNotes>, 'addNote' | 'updateNote' | 'pinNote' | 'deleteNote'> &
  Pick<ReturnType<typeof useTasks>, 'addTask' | 'updateTask' | 'pinTask' | 'deleteTask'> &
  Pick<
    ReturnType<typeof useRoutines>,
    'addRoutine' | 'updateRoutine' | 'pinRoutine' | 'deleteRoutine' | 'toggleRoutineDone'
  > &
  Pick<
    ReturnType<typeof useFolders>,
    'renameFolder' | 'updateFolderColor' | 'archiveFolder' | 'deleteFolder'
  > & {
    /** Archive, or finish an action. These can be undone for a few seconds. */
    archiveNote: (id: string) => Promise<void>;
    archiveTask: (id: string) => Promise<void>;
    archiveRoutine: (id: string) => Promise<void>;
    toggleTask: (task: Task) => Promise<void>;
    convertNote: (note: Note) => Promise<void>;
    convertTask: (task: Task) => Promise<void>;
  };

const CONFIRM = 'click again to confirm';

function moveItem(current: string | null, folders: Folder[], onMove: (folder: string | null) => void): MenuItem[] {
  if (!folders.some((f) => !f.archived)) return [];
  return [
    {
      label: 'move to folder',
      expand: (close) => (
        <div className="-mx-2">
          <FolderChoice
            folders={folders}
            current={current}
            onChoose={(folder) => {
              onMove(folder);
              close();
            }}
          />
        </div>
      ),
    },
  ];
}

const copyItem = (text: string): MenuItem => ({
  label: 'copy text',
  onClick: () => void navigator.clipboard.writeText(text),
});

export function noteMenu(note: Note, folders: Folder[], actions: EntryActions): MenuItem[] {
  return [
    { label: note.pinned ? 'unpin' : 'pin', onClick: () => actions.pinNote(note.id, !note.pinned) },
    {
      label: 'change kind',
      expand: (close) => (
        <KindSelector
          selected={note.kind ?? 'note'}
          onSelect={(kind) => {
            actions.updateNote(note.id, { kind });
            close();
          }}
        />
      ),
    },
    ...moveItem(note.folder, folders, (folder) => actions.updateNote(note.id, { folder })),
    copyItem(note.text),
    { label: 'convert to action', onClick: () => actions.convertNote(note) },
    { label: 'archive', onClick: () => actions.archiveNote(note.id) },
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
    copyItem(task.title),
    { label: 'convert to note', onClick: () => actions.convertTask(task) },
    { label: 'archive', onClick: () => actions.archiveTask(task.id) },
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
    { label: 'archive', onClick: () => actions.archiveRoutine(routine.id) },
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
