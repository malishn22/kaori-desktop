import { useState } from 'react';
import type { Task } from 'kaori-core';
import type { useTasks } from '../hooks/useTasks';
import type { useFolders } from '../hooks/useFolders';
import { TaskList } from './tasks/TaskList';
import { TaskDetail } from './tasks/TaskDetail';

type View = { screen: 'list' } | { screen: 'detail'; taskId: string | null };

type Props = ReturnType<typeof useTasks> & {
  folders: ReturnType<typeof useFolders>['folders'];
  /** Open this action straight away, e.g. the one a note was just turned into. */
  openId: string | null;
  onConvert: (task: Task) => void | Promise<void>;
};

export function TasksSection({
  tasks,
  folders,
  openId,
  onConvert,
  addTask,
  updateTask,
  toggleTask,
  deleteTask,
  pinTask,
  archiveTask,
}: Props) {
  const [view, setView] = useState<View>(openId ? { screen: 'detail', taskId: openId } : { screen: 'list' });

  const task = view.screen === 'detail' ? (tasks.find((t) => t.id === view.taskId) ?? null) : null;

  // An entry that is gone, e.g. deleted on another device, falls back to the list.
  if (view.screen === 'detail' && (task || view.taskId === null)) {
    return (
      <TaskDetail
        task={task}
        folders={folders}
        onBack={() => setView({ screen: 'list' })}
        onCreate={async (title, dueDate, folderId, reminderAt) => {
          await addTask(title, dueDate, folderId, reminderAt);
          setView({ screen: 'list' });
        }}
        onSave={async (id, patch) => {
          await updateTask(id, patch);
        }}
        onToggleDone={async (id, currentlyDone) => {
          await toggleTask(id, currentlyDone);
          setView({ screen: 'list' }); // completing archives it, so it leaves the list
        }}
        onDelete={async (id) => {
          await deleteTask(id);
          setView({ screen: 'list' });
        }}
        onPin={pinTask}
        onArchive={archiveTask}
        onConvert={onConvert}
      />
    );
  }

  return (
    <TaskList
      tasks={tasks}
      folders={folders}
      onSelect={(id) => setView({ screen: 'detail', taskId: id })}
      onNew={() => setView({ screen: 'detail', taskId: null })}
      onPin={pinTask}
    />
  );
}
