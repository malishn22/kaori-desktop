import { useState } from 'react';
import type { Note, NoteKind, Task } from 'kaori-core';
import { createConvertActions } from 'kaori-core';
import { ContextMenuProvider } from './components/ContextMenu';
import { FolderDropProvider } from './components/FolderDrop';
import { FoldersSection } from './components/FoldersSection';
import { NoteDetail } from './components/NoteDetail';
import { NoteList } from './components/NoteList';
import { SECTIONS, Sidebar, type Section } from './components/Sidebar';
import { SplitView } from './components/SplitView';
import { UndoBar } from './components/UndoBar';
import type { EntryActions } from './components/entryMenus';
import { FolderEntries } from './components/folders/FolderEntries';
import { RoutineDetail } from './components/routines/RoutineDetail';
import { RoutineList } from './components/routines/RoutineList';
import { SettingsSection } from './components/settings/SettingsSection';
import { TaskDetail } from './components/tasks/TaskDetail';
import { TaskList } from './components/tasks/TaskList';
import { saveOpenDraft } from './hooks/useDraft';
import { useShortcuts } from './hooks/useShortcuts';
import { useNotes } from './hooks/useNotes';
import { useTasks } from './hooks/useTasks';
import { useRoutines } from './hooks/useRoutines';
import { useFolders } from './hooks/useFolders';
import { useSettings } from './hooks/useSettings';
import { useProfile } from './hooks/useProfile';
import { useReminders } from './hooks/useReminders';
import { useSync } from './hooks/useSync';
import { sqliteNoteAdapter } from './storage/sqliteNoteAdapter';
import { sqliteTaskAdapter } from './storage/sqliteTaskAdapter';

const convertActions = createConvertActions(sqliteNoteAdapter, sqliteTaskAdapter);

type EntryType = 'note' | 'task' | 'routine';
type Place = { section: Section; folderId: string | null };
type Start = { text?: string; folder?: string | null; kind?: NoteKind };
/** The entry next to the list. `id` is null for a new one, and `key` tells two new ones apart. */
type Open = { type: EntryType; id: string | null; key: string; start: Start };

const ENTRY_TYPE: Partial<Record<Section, EntryType>> = { notes: 'note', tasks: 'task', routines: 'routine' };

let newEntries = 0;

// Owns what is shown (a section or a folder, and the open entry) and all data hooks. The hooks are
// here so that useFolders' cascades, which change notes and tasks in storage, can refresh those too.
function App() {
  const [place, setPlace] = useState<Place>({ section: 'notes', folderId: null });
  const [open, setOpen] = useState<Open | null>(null);
  const [finishedId, setFinishedId] = useState<string | null>(null);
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

  function goTo(section: Section, folderId: string | null = null) {
    setPlace({ section, folderId });
    setOpen(null);
  }

  const opened = (type: EntryType, id: string): Open => ({ type, id, key: id, start: {} });
  const show = (type: EntryType, id: string) => setOpen(opened(type, id));
  const close = () => setOpen(null);
  const startNew = (type: EntryType, start: Start = {}) =>
    setOpen({ type, id: null, key: `new-${++newEntries}`, start });

  // A new entry is also created on leaving it, when something else may be open already.
  const showCreated = (key: string, type: EntryType, id: string) =>
    setOpen((now) => (now?.key === key ? opened(type, id) : now));

  const folders = foldersData.folders
    .filter((f) => !f.archived)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  // One that is gone, e.g. deleted on another device, falls back to the list of folders.
  const folder = folders.find((f) => f.id === place.folderId) ?? null;

  function newHere(): void | false {
    if (folder) return startNew('note', { folder: folder.id });
    const type = ENTRY_TYPE[place.section];
    if (!type) return false;
    startNew(type);
  }

  // Both show the new entry before the old one leaves the list. Outside a folder's page that takes
  // another section.
  async function convertNote(note: Note) {
    if (open?.id === note.id) await saveOpenDraft();
    const latest = (await sqliteNoteAdapter.list()).find((n) => n.id === note.id) ?? note;
    const task = await convertActions.convertNoteToTask(latest);
    await tasksData.refresh();
    if (!folder) goTo('tasks');
    show('task', task.id);
    await notesData.refresh();
  }

  async function convertTask(task: Task) {
    if (open?.id === task.id) await saveOpenDraft();
    const latest = (await sqliteTaskAdapter.list()).find((t) => t.id === task.id) ?? task;
    const note = await convertActions.convertTaskToNote(latest);
    await notesData.refresh();
    if (!folder) goTo('notes');
    show('note', note.id);
    await tasksData.refresh();
  }

  const actions: EntryActions = {
    ...notesData,
    ...tasksData,
    ...routinesData,
    ...foldersData,
    toggleTask: async (task) => {
      await tasksData.toggleTask(task.id, task.done);
      if (!task.done) setFinishedId(task.id);
    },
    convertNote,
    convertTask,
  };

  function undoFinished() {
    if (finishedId) void tasksData.archiveTask(finishedId, false); // also takes "done" off
    setFinishedId(null);
  }

  useShortcuts({
    ...Object.fromEntries(SECTIONS.map((section, i) => [`mod+${i + 1}`, () => goTo(section)])),
    'mod+n': newHere,
  });

  function renderList() {
    const selectedId = open?.id ?? null;
    if (folder) {
      return (
        <FolderEntries
          key={folder.id}
          folder={folder}
          folders={folders}
          notes={notesData.notes}
          tasks={tasksData.tasks}
          actions={actions}
          selectedId={selectedId}
          onSelect={show}
          onNew={newHere}
        />
      );
    }
    const shared = { actions, selectedId, onNew: newHere };
    if (place.section === 'notes') {
      return <NoteList {...shared} notes={notesData.notes} folders={folders} onSelect={(id) => show('note', id)} />;
    }
    if (place.section === 'tasks') {
      return <TaskList {...shared} tasks={tasksData.tasks} folders={folders} onSelect={(id) => show('task', id)} />;
    }
    return <RoutineList {...shared} routines={routinesData.routines} onSelect={(id) => show('routine', id)} />;
  }

  // Null when nothing is open, or it is gone: deleted, archived or finished, here or elsewhere.
  function renderDetail() {
    if (!open) return null;
    const { type, id, key, start } = open;
    const shared = { actions, onClose: close };

    if (type === 'note') {
      const note = notesData.notes.find((n) => n.id === id && !n.archived) ?? null;
      if (id && !note) return null;
      return (
        <NoteDetail
          key={key}
          {...shared}
          note={note}
          start={start}
          folders={foldersData.folders}
          onCreate={async (draft) => {
            const created = await notesData.addNote(draft.text, draft.folder, draft.kind);
            showCreated(key, 'note', created.id);
          }}
          onSwitchToAction={folder ? (text, folderId) => startNew('task', { text, folder: folderId }) : undefined}
        />
      );
    }

    if (type === 'task') {
      const task = tasksData.tasks.find((t) => t.id === id && !t.archived && !t.done) ?? null;
      if (id && !task) return null;
      return (
        <TaskDetail
          key={key}
          {...shared}
          task={task}
          start={start}
          folders={foldersData.folders}
          onCreate={async (draft) => {
            const created = await tasksData.addTask(draft.title, draft.dueDate, draft.folder, draft.reminderAt);
            showCreated(key, 'task', created.id);
          }}
          onSwitchToNote={
            folder ? (kind, text, folderId) => startNew('note', { kind, text, folder: folderId }) : undefined
          }
        />
      );
    }

    const routine = routinesData.routines.find((r) => r.id === id && !r.archived) ?? null;
    if (id && !routine) return null;
    return (
      <RoutineDetail
        key={key}
        {...shared}
        routine={routine}
        onCreate={async (draft) => {
          const created = await routinesData.addRoutine(draft.title, draft.daysOfWeek, draft.reminderTime);
          showCreated(key, 'routine', created.id);
        }}
      />
    );
  }

  if (!allLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg text-sm text-ink3">
        loading…
      </div>
    );
  }

  return (
    <ContextMenuProvider>
      <FolderDropProvider>
        <div className="flex h-screen">
          <Sidebar
            current={place.section}
            folderId={folder?.id ?? null}
            folders={folders}
            actions={actions}
            onSelect={goTo}
          />
          <main className="min-w-0 flex-1 overflow-hidden">
            {place.section === 'settings' ? (
              <SettingsSection
                {...settingsData}
                {...profileData}
                sync={sync}
                tasks={tasksData.tasks}
                routines={routinesData.routines}
                notes={notesData.notes}
                folders={foldersData.folders}
                archiveNote={notesData.archiveNote}
                archiveTask={tasksData.archiveTask}
                archiveRoutine={routinesData.archiveRoutine}
                archiveFolder={foldersData.archiveFolder}
              />
            ) : place.section === 'folders' && !folder ? (
              <FoldersSection
                folders={folders}
                notes={notesData.notes}
                tasks={tasksData.tasks}
                actions={actions}
                onOpen={(id) => goTo('folders', id)}
                onCreate={async (name, color) => {
                  const created = await foldersData.addFolder(name, color, '');
                  goTo('folders', created.id);
                }}
                onReorder={foldersData.reorderFolders}
              />
            ) : (
              <SplitView list={renderList()} detail={renderDetail()} />
            )}
          </main>
        </div>
      </FolderDropProvider>
      {finishedId && <UndoBar key={finishedId} onUndo={undoFinished} onGone={() => setFinishedId(null)} />}
    </ContextMenuProvider>
  );
}

export default App;
