import { useCallback, useEffect, useState } from 'react';
import type { Routine } from 'kaori-core';
import { createRoutineActions } from 'kaori-core';
import { sqliteRoutineAdapter } from '../storage/sqliteRoutineAdapter';

const routineActions = createRoutineActions(sqliteRoutineAdapter);

export function useRoutines() {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const list = await sqliteRoutineAdapter.list();
    setRoutines(list);
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const addRoutine = useCallback(
    async (title: string, daysOfWeek: number[], reminderTime: string | null) => {
      const routine = await routineActions.addRoutine(title, daysOfWeek, reminderTime);
      await refresh();
      return routine;
    },
    [refresh],
  );

  const updateRoutine = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Routine, 'title' | 'daysOfWeek' | 'reminderTime' | 'active' | 'links'>>,
    ) => {
      await routineActions.updateRoutine(id, patch);
      await refresh();
    },
    [refresh],
  );

  // StorageAdapter has no get(id) — pass the routine's current `completions` map
  // through (the caller already has it, since `routines` is right here in state).
  const toggleRoutineDone = useCallback(
    async (id: string, currentCompletions: Record<string, boolean>, date?: Date) => {
      await routineActions.toggleRoutineDone(id, currentCompletions, date);
      await refresh();
    },
    [refresh],
  );

  const archiveRoutine = useCallback(
    async (id: string, archived: boolean) => {
      await routineActions.archiveRoutine(id, archived);
      await refresh();
    },
    [refresh],
  );

  const pinRoutine = useCallback(
    async (id: string, pinned: boolean) => {
      await routineActions.pinRoutine(id, pinned);
      await refresh();
    },
    [refresh],
  );

  const deleteRoutine = useCallback(
    async (id: string) => {
      await routineActions.deleteRoutine(id);
      await refresh();
    },
    [refresh],
  );

  return {
    routines,
    loaded,
    addRoutine,
    updateRoutine,
    toggleRoutineDone,
    archiveRoutine,
    pinRoutine,
    deleteRoutine,
    refresh,
  };
}
