import { useState } from 'react';
import type { useRoutines } from '../hooks/useRoutines';
import { RoutineList } from './routines/RoutineList';
import { RoutineDetail } from './routines/RoutineDetail';

type View = { screen: 'list' } | { screen: 'detail'; routineId: string | null };

type Props = ReturnType<typeof useRoutines>;

export function RoutinesSection({
  routines,
  addRoutine,
  updateRoutine,
  toggleRoutineDone,
  deleteRoutine,
  pinRoutine,
  archiveRoutine,
}: Props) {
  const [view, setView] = useState<View>({ screen: 'list' });

  const routine = view.screen === 'detail' ? (routines.find((r) => r.id === view.routineId) ?? null) : null;

  // An entry that is gone, e.g. deleted on another device, falls back to the list.
  if (view.screen === 'detail' && (routine || view.routineId === null)) {
    return (
      <RoutineDetail
        routine={routine}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (title, daysOfWeek, reminderTime) => {
          await addRoutine(title, daysOfWeek, reminderTime);
          setView({ screen: 'list' });
        }}
        onSave={async (id, patch) => {
          await updateRoutine(id, patch);
        }}
        onToggleDone={async (id, currentCompletions) => {
          await toggleRoutineDone(id, currentCompletions);
        }}
        onDelete={async (id) => {
          await deleteRoutine(id);
          setView({ screen: 'list' });
        }}
        onPin={pinRoutine}
        onArchive={archiveRoutine}
      />
    );
  }

  return (
    <RoutineList
      routines={routines}
      onSelect={(id) => setView({ screen: 'detail', routineId: id })}
      onNew={() => setView({ screen: 'detail', routineId: null })}
      onToggleDone={toggleRoutineDone}
      onPin={pinRoutine}
    />
  );
}
