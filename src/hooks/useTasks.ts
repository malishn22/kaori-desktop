import { useCallback, useEffect, useState } from 'react';
import type { Task } from 'kaori-core';
import { createTaskActions } from 'kaori-core';
import { sqliteTaskAdapter } from '../storage/sqliteTaskAdapter';

const taskActions = createTaskActions(sqliteTaskAdapter);

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const list = await sqliteTaskAdapter.list();
    setTasks(list);
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const addTask = useCallback(
    async (
      title: string,
      dueDate: string | null,
      folderId: string | null,
      reminderAt?: string | null,
    ) => {
      const task = await taskActions.addTask(title, dueDate, folderId, reminderAt);
      await refresh();
      return task;
    },
    [refresh],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Pick<Task, 'title' | 'dueDate' | 'reminderAt' | 'folder' | 'links'>>) => {
      await taskActions.updateTask(id, patch);
      await refresh();
    },
    [refresh],
  );

  // StorageAdapter has no get(id) — pass the task's current `done` value through
  // (the caller already has it, since `tasks` is right here in this hook's state).
  const toggleTask = useCallback(
    async (id: string, currentlyDone: boolean) => {
      await taskActions.toggleTask(id, currentlyDone);
      await refresh();
    },
    [refresh],
  );

  const archiveTask = useCallback(
    async (id: string, archived: boolean) => {
      await taskActions.archiveTask(id, archived);
      await refresh();
    },
    [refresh],
  );

  const pinTask = useCallback(
    async (id: string, pinned: boolean) => {
      await taskActions.pinTask(id, pinned);
      await refresh();
    },
    [refresh],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      await taskActions.deleteTask(id);
      await refresh();
    },
    [refresh],
  );

  return { tasks, loaded, addTask, updateTask, toggleTask, archiveTask, pinTask, deleteTask, refresh };
}
