import { useEffect, useState } from 'react';
import { Sidebar, type Section } from './components/Sidebar';
import { NotesSection } from './components/NotesSection';
import { TasksSection } from './components/TasksSection';
import { RoutinesSection } from './components/RoutinesSection';
import { FoldersSection } from './components/FoldersSection';
import { CanvasSection } from './components/canvas/CanvasSection';
import { SettingsSection } from './components/settings/SettingsSection';
import { useNotes } from './hooks/useNotes';
import { useTasks } from './hooks/useTasks';
import { useRoutines } from './hooks/useRoutines';
import { useFolders } from './hooks/useFolders';
import { useCanvases } from './hooks/useCanvases';
import { useSettings } from './hooks/useSettings';
import { useProfile } from './hooks/useProfile';
import { requestNotificationAuth, rescheduleAll } from './native/notifications';
import { pruneOrphanedCanvasFiles } from './storage/sqliteCanvasFileStore';

// Thin shell: owns which section is active + all four data hooks (lifted here, not
// owned per-section) so useFolders' cascade actions (deleteFolder/archiveFolder, which
// mutate Notes/Tasks storage directly) can refresh Notes'/Tasks' own React state too —
// that only works if they're the same hook instance, not a separate one per section.
function App() {
  const [section, setSection] = useState<Section>('notes');
  const notesData = useNotes();
  const tasksData = useTasks();
  const routinesData = useRoutines();
  const foldersData = useFolders(notesData.refresh, tasksData.refresh);
  const canvasData = useCanvases();
  const settingsData = useSettings();
  const profileData = useProfile();

  const allLoaded =
    notesData.loaded &&
    tasksData.loaded &&
    routinesData.loaded &&
    foldersData.loaded &&
    canvasData.loaded &&
    settingsData.loaded &&
    profileData.loaded;

  // Collect image files no scene references any more. Deleting a canvas prunes its own
  // images immediately, but removing an image *from* a canvas leaves the bytes behind —
  // this is what eventually reclaims those. Startup is the one moment no editor can be
  // open, which is what makes it safe: the check reads persisted scenes, and the editor
  // saves on a debounce (see the note on pruneOrphanedCanvasFiles).
  useEffect(() => {
    if (!allLoaded) return;
    void pruneOrphanedCanvasFiles().catch(() => {
      // Reclaiming disk is never worth interrupting a launch over.
    });
  }, [allLoaded]);

  // Launch-time reconciliation: request notification auth once, then reschedule
  // everything — bounds the "routine reminders go stale after ~1 week unopened"
  // limitation (see native/notifications.ts) to at most one app-restart-free week.
  // Gated on the settings screen's reminders toggle; toggling it mid-session is handled
  // entirely by SettingsSection's own handler, not by re-running this effect.
  useEffect(() => {
    if (!allLoaded) return;
    if (!settingsData.settings.notificationsEnabled) return;
    requestNotificationAuth().then((granted) => {
      if (granted) rescheduleAll(tasksData.tasks, routinesData.routines);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally once per
    // launch; per-edit rescheduling is handled by the hook wrappers, not this effect.
  }, [allLoaded]);

  if (!allLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-bg text-sm text-ink3">
        loading…
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      <Sidebar current={section} onSelect={setSection} />
      <div className="flex-1 overflow-hidden">
        {section === 'notes' && <NotesSection {...notesData} />}
        {section === 'tasks' && <TasksSection {...tasksData} folders={foldersData.folders} />}
        {section === 'routines' && <RoutinesSection {...routinesData} />}
        {section === 'folders' && (
          <FoldersSection {...foldersData} notes={notesData.notes} tasks={tasksData.tasks} />
        )}
        {section === 'canvas' && <CanvasSection {...canvasData} />}
        {section === 'settings' && (
          <SettingsSection
            {...settingsData}
            {...profileData}
            tasks={tasksData.tasks}
            routines={routinesData.routines}
            notes={notesData.notes}
            folders={foldersData.folders}
            canvases={canvasData.canvases}
            archiveNote={notesData.archiveNote}
            archiveTask={tasksData.archiveTask}
            archiveRoutine={routinesData.archiveRoutine}
            archiveFolder={foldersData.archiveFolder}
            archiveCanvas={canvasData.archiveCanvas}
          />
        )}
      </div>
    </div>
  );
}

export default App;
