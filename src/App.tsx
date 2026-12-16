import { useState } from 'react';
import type { Note, Task } from 'kaori-core';
import { createConvertActions } from 'kaori-core';
import { ArchivePage } from './components/ArchivePage';
import { ContextMenuProvider } from './components/ContextMenu';
import { EntriesPage } from './components/EntriesPage';
import { FolderDropProvider } from './components/FolderDrop';
import { RoutinesPage } from './components/RoutinesPage';
import { SelectionBar } from './components/SelectionBar';
import { Sidebar, type Place } from './components/Sidebar';
import { UndoBar } from './components/UndoBar';
import type { EntryActions } from './components/entryMenus';
import { SettingsSection } from './components/settings/SettingsSection';
import { saveOpenDraft } from './hooks/useDraft';
import { EntryStateProvider, useEntryState } from './hooks/useEntryState';
import { useFolders } from './hooks/useFolders';
import { useNotes } from './hooks/useNotes';
import { useProfile } from './hooks/useProfile';
import { useReminders } from './hooks/useReminders';
import { useRoutines } from './hooks/useRoutines';
import { useSettings } from './hooks/useSettings';
import { useShortcuts } from './hooks/useShortcuts';
import { useSync } from './hooks/useSync';
import { useTasks } from './hooks/useTasks';
import { sqliteNoteAdapter } from './storage/sqliteNoteAdapter';
import { sqliteTaskAdapter } from './storage/sqliteTaskAdapter';

const convertActions = createConvertActions(sqliteNoteAdapter, sqliteTaskAdapter);

type Undo = { key: number; label: string; run: () => Promise<unknown> };
let undoKey = 0;

// Owns the page that is open and all data hooks. The hooks are here so that useFolders' cascades,
// which change notes and tasks in storage, can refresh those too.
function Main() {
  const [place, setPlace] = useState<Place>({ page: 'everything' });
  const [undo, setUndo] = useState<Undo | null>(null);
  const { editing, selected, clear, reset } = useEntryState();
  const notesData = useNotes();
  const tasksData = useTasks();
  const routinesData = useRoutines();
  const foldersData = useFolders(notesData.refresh, tasksData.refresh);
  const settingsData = useSettings();
  const profileData = useProfile();

  const allLoaded =
    notesData.loaded &&
    tasksData.loaded &&
    routinesData.loaded &&
    foldersData.loaded &&
    settingsData.loaded &&
    profileData.loaded;

  useReminders(allLoaded && settingsData.settings.notificationsEnabled, tasksData.tasks, routinesData.routines);

  const sync = useSync(
    allLoaded,
    {
      notes: notesData.notes,
      tasks: tasksData.tasks,
      routines: routinesData.routines,
      folders: foldersData.folders,
      profile: profileData.profile,
    },
    () =>
      Promise.all([
        notesData.refresh(),
        tasksData.refresh(),
        routinesData.refresh(),
        foldersData.refresh(),
        profileData.refresh(),
      ]),
  );

  function goTo(next: Place) {
    reset();
    setPlace(next);
  }

  useShortcuts({
    'mod+1': () => goTo({ page: 'everything' }),
    'mod+2': () => goTo({ page: 'unsorted' }),
    'mod+3': () => goTo({ page: 'routines' }),
  });

  const notes = notesData.notes.filter((n) => !n.archived);
  const tasks = tasksData.tasks.filter((t) => !t.archived && !t.done);
  const routines = routinesData.routines.filter((r) => !r.archived);
  const folders = foldersData.folders.filter((f) => !f.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  // One that is gone, e.g. deleted on another device, falls back to everything.
  const folder = place.page === 'folder' ? (folders.find((f) => f.id === place.id) ?? null) : null;
  const here: Place = place.page === 'folder' && !folder ? { page: 'everything' } : place;
  const page = here.page;

  // An entry can be in a folder that is archived, and would be on no folder's page then.
  const folderIds = new Set(folders.map((f) => f.id));
  const isUnsorted = (entry: Note | Task) => !entry.folder || !folderIds.has(entry.folder);
  const isHere = (entry: Note | Task) =>
    folder ? entry.folder === folder.id : page !== 'unsorted' || isUnsorted(entry);
  const entries = [...notes, ...tasks];
  const counts = {
    everything: entries.length,
    unsorted: entries.filter(isUnsorted).length,
    routines: routines.length,
    folder: Object.fromEntries(folders.map((f) => [f.id, entries.filter((e) => e.folder === f.id).length])),
  };

  const offerUndo = (label: string, run: Undo['run']) => setUndo({ key: ++undoKey, label, run });

  async function convertNote(note: Note) {
    if (editing?.id === note.id) await saveOpenDraft();
    const latest = (await sqliteNoteAdapter.list()).find((n) => n.id === note.id) ?? note;
    await convertActions.convertNoteToTask(latest);
    await Promise.all([tasksData.refresh(), notesData.refresh()]);
  }

  async function convertTask(task: Task) {
    if (editing?.id === task.id) await saveOpenDraft();
    const latest = (await sqliteTaskAdapter.list()).find((t) => t.id === task.id) ?? task;
    await convertActions.convertTaskToNote(latest);
    await Promise.all([notesData.refresh(), tasksData.refresh()]);
  }

  const actions: EntryActions = {
    ...notesData,
    ...tasksData,
    ...routinesData,
    ...foldersData,
    convertNote,
    convertTask,
    toggleTask: async (task) => {
      await tasksData.toggleTask(task.id, task.done);
      offerUndo('done', () => tasksData.archiveTask(task.id, false)); // also takes "done" off
    },
    archiveNote: async (id) => {
      await notesData.archiveNote(id, true);
      offerUndo('archived', () => notesData.archiveNote(id, false));
    },
    archiveTask: async (id) => {
      await tasksData.archiveTask(id, true);
      offerUndo('archived', () => tasksData.archiveTask(id, false));
    },
    archiveRoutine: async (id) => {
      await routinesData.archiveRoutine(id, true);
      offerUndo('archived', () => routinesData.archiveRoutine(id, false));
    },
  };

  async function setArchived(id: string, archived: boolean) {
    if (notesData.notes.some((n) => n.id === id)) await notesData.archiveNote(id, archived);
    else if (tasksData.tasks.some((t) => t.id === id)) await tasksData.archiveTask(id, archived);
    else if (routinesData.routines.some((r) => r.id === id)) await routinesData.archiveRoutine(id, archived);
    else if (foldersData.folders.some((f) => f.id === id)) await foldersData.archiveFolder(id, archived);
  }

  async function remove(id: string) {
    if (notesData.notes.some((n) => n.id === id)) await notesData.deleteNote(id);
    else if (tasksData.tasks.some((t) => t.id === id)) await tasksData.deleteTask(id);
    else if (routinesData.routines.some((r) => r.id === id)) await routinesData.deleteRoutine(id);
    else if (foldersData.folders.some((f) => f.id === id)) await foldersData.deleteFolder(id);
  }

  async function move(id: string, folderId: string | null) {
    const note = notes.find((n) => n.id === id);
    const task = tasks.find((t) => t.id === id);
    if (note && note.folder !== folderId) await notesData.updateNote(id, { folder: folderId });
    if (task && task.folder !== folderId) await tasksData.updateTask(id, { folder: folderId });
  }

  // One after another, so that the writes don't cross.
  async function forEach(ids: string[], change: (id: string) => Promise<unknown>) {
    for (const id of ids) await change(id);
  }

  async function onSelected(change: (id: string) => Promise<unknown>) {
    const ids = [...selected];
    clear();
    await forEach(ids, change);
    return ids;
  }

  async function archiveSelected() {
    const ids = await onSelected((id) => setArchived(id, true));
    offerUndo(`${ids.length} archived`, () => forEach(ids, (id) => setArchived(id, false)));
  }

  if (!allLoaded) {
    return <div className="flex h-screen items-center justify-center bg-bg text-sm text-ink3">loading…</div>;
  }

  const onMove = (ids: string[], folderId: string | null) => void forEach(ids, (id) => move(id, folderId));
  const inArchive = page === 'archive';

  return (
    <FolderDropProvider>
      <div className="flex h-screen">
        <Sidebar
          place={here}
          onGo={goTo}
          folders={folders}
          counts={counts}
          actions={actions}
          onAddFolder={async (name, color) => {
            const created = await foldersData.addFolder(name, color, '');
            goTo({ page: 'folder', id: created.id });
          }}
          onReorder={foldersData.reorderFolders}
        />
        <main className="min-w-0 flex-1 overflow-hidden">
          {page === 'settings' && (
            <SettingsSection
              {...settingsData}
              {...profileData}
              sync={sync}
              tasks={tasksData.tasks}
              routines={routinesData.routines}
              notes={notesData.notes}
              folders={foldersData.folders}
            />
          )}
          {page === 'routines' && <RoutinesPage routines={routines} actions={actions} />}
          {inArchive && (
            <ArchivePage
              notes={notesData.notes}
              tasks={tasksData.tasks}
              routines={routinesData.routines}
              folders={foldersData.folders}
              onRestore={(id) => void setArchived(id, false)}
              onDelete={(id) => void remove(id)}
            />
          )}
          {(page === 'everything' || page === 'unsorted' || page === 'folder') && (
            <EntriesPage
              key={folder?.id ?? page}
              title={folder?.name ?? page}
              folder={folder}
              folders={foldersData.folders}
              notes={notes.filter(isHere)}
              tasks={tasks.filter(isHere)}
              actions={actions}
              onMove={onMove}
            />
          )}
        </main>
      </div>
      {selected.size > 0 ? (
        <SelectionBar
          count={selected.size}
          folders={folders}
          onMove={
            inArchive || page === 'routines'
              ? undefined
              : (folderId) => void onSelected((id) => move(id, folderId))
          }
          onArchive={inArchive ? undefined : () => void archiveSelected()}
          onRestore={inArchive ? () => void onSelected((id) => setArchived(id, false)) : undefined}
          onDelete={() => void onSelected(remove)}
          onClear={clear}
        />
      ) : (
        undo && (
          <UndoBar
            key={undo.key}
            label={undo.label}
            onUndo={() => {
              setUndo(null);
              void undo.run();
            }}
            onGone={() => setUndo(null)}
          />
        )
      )}
    </FolderDropProvider>
  );
}

export default function App() {
  return (
    <EntryStateProvider>
      <ContextMenuProvider>
        <Main />
      </ContextMenuProvider>
    </EntryStateProvider>
  );
}
