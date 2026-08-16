import { useEffect, useState } from 'react';
import { Sidebar, type Section } from './components/Sidebar';
import { NotesSection } from './components/NotesSection';
import { TasksSection } from './components/TasksSection';
import { RoutinesSection } from './components/RoutinesSection';
import { FoldersSection } from './components/FoldersSection';
import { useNotes } from './hooks/useNotes';
import { useTasks } from './hooks/useTasks';
import { useRoutines } from './hooks/useRoutines';
import { useFolders } from './hooks/useFolders';
import { requestNotificationAuth, rescheduleAll } from './native/notifications';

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

  const allLoaded = notesData.loaded && tasksData.loaded && routinesData.loaded && foldersData.loaded;

  // Launch-time reconciliation: request notification auth once, then reschedule
  // everything — bounds the "routine reminders go stale after ~1 week unopened"
  // limitation (see native/notifications.ts) to at most one app-restart-free week.
  // No notificationsEnabled toggle to gate on — no settings screen exists yet.
  useEffect(() => {
    if (!allLoaded) return;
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
      </div>
    </div>
  );
}

export default App;
