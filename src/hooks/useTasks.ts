import { useCallback, useEffect, useRef, useState } from 'react';
import type { Task } from 'kaori-core';
import { createTaskActions } from 'kaori-core';
import { sqliteTaskAdapter } from '../storage/sqliteTaskAdapter';
import { scheduleTaskReminder, cancelTaskReminder } from '../native/notifications';

const taskActions = createTaskActions(sqliteTaskAdapter);

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loaded, setLoaded] = useState(false);

  // updateTask/archiveTask are memoized once (stable refresh dep) and can't otherwise
  // safely read current state to merge with an incoming patch — mirrors kaori-app's
  // StoreProvider.tsx tasksRef pattern, updated every render.
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;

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
      if (task.reminderAt) await scheduleTaskReminder(task);
      return task;
    },
    [refresh],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Pick<Task, 'title' | 'dueDate' | 'reminderAt' | 'folder' | 'links'>>) => {
      await taskActions.updateTask(id, patch);
      if ('reminderAt' in patch) {
        const current = tasksRef.current.find((t) => t.id === id);
        if (current) {
          const updated = { ...current, ...patch };
          if (updated.reminderAt) await scheduleTaskReminder(updated);
          else await cancelTaskReminder(id);
        }
      }
      await refresh();
    },
    [refresh],
  );

  // StorageAdapter has no get(id) — pass the task's current `done` value through
  // (the caller already has it, since `tasks` is right here in this hook's state).
  const toggleTask = useCallback(
    async (id: string, currentlyDone: boolean) => {
      await taskActions.toggleTask(id, currentlyDone);
      await cancelTaskReminder(id); // completing (or reopening) a task cancels its reminder
      await refresh();
    },
    [refresh],
  );

  const archiveTask = useCallback(
    async (id: string, archived: boolean) => {
      await taskActions.archiveTask(id, archived);
      if (archived) {
        await cancelTaskReminder(id);
      } else {
        const task = tasksRef.current.find((t) => t.id === id);
        if (task?.reminderAt) await scheduleTaskReminder(task);
      }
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
      await cancelTaskReminder(id);
      await refresh();
    },
    [refresh],
  );

  return { tasks, loaded, addTask, updateTask, toggleTask, archiveTask, pinTask, deleteTask, refresh };
}
