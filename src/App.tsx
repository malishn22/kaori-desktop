import { useState } from 'react';
import type { Note, Task } from 'kaori-core';
import { createConvertActions } from 'kaori-core';
import { Sidebar, type Section } from './components/Sidebar';
import { NotesSection } from './components/NotesSection';
import { TasksSection } from './components/TasksSection';
import { RoutinesSection } from './components/RoutinesSection';
import { FoldersSection } from './components/FoldersSection';
import { SettingsSection } from './components/settings/SettingsSection';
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

// Thin shell: owns which section is active + all four data hooks (lifted here, not
// owned per-section) so useFolders' cascade actions (deleteFolder/archiveFolder, which
// mutate Notes/Tasks storage directly) can refresh Notes'/Tasks' own React state too —
// that only works if they're the same hook instance, not a separate one per section.
function App() {
  const [section, setSection] = useState<Section>('notes');
  const [openId, setOpenId] = useState<string | null>(null);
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

  function openSection(next: Section, id: string | null = null) {
    setSection(next);
    setOpenId(id);
  }

  // Both move to the new entry before the old one leaves the list, so its page isn't left
  // open on an entry that no longer exists.
  async function convertNoteToTask(note: Note) {
    const task = await convertActions.convertNoteToTask(note);
    await tasksData.refresh();
    openSection('tasks', task.id);
    await notesData.refresh();
  }

  async function convertTaskToNote(task: Task) {
    const note = await convertActions.convertTaskToNote(task);
    await notesData.refresh();
    openSection('notes', note.id);
    await tasksData.refresh();
  }

  if (!allLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg text-sm text-ink3">
        loading…
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <Sidebar current={section} onSelect={openSection} />
      <div className="flex-1 overflow-hidden">
        {section === 'notes' && (
          <NotesSection
            {...notesData}
            folders={foldersData.folders}
            openId={openId}
            onConvert={convertNoteToTask}
          />
        )}
        {section === 'tasks' && (
          <TasksSection
            {...tasksData}
            folders={foldersData.folders}
            openId={openId}
            onConvert={convertTaskToNote}
          />
        )}
        {section === 'routines' && <RoutinesSection {...routinesData} />}
        {section === 'folders' && (
          <FoldersSection {...foldersData} notes={notesData.notes} tasks={tasksData.tasks} />
        )}
        {section === 'settings' && (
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
        )}
      </div>
    </div>
  );
}

export default App;
