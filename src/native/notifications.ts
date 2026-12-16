import { invoke } from '@tauri-apps/api/core';
import type { Task, Routine } from 'kaori-core';
import { dateKey, nextOccurrence } from 'kaori-core';

// Keeps the scheduled reminders in step with the data, the way kaori-app's
// utils/notifications.ts does. useReminders calls these; nothing else schedules anything.
//
// Ids come from the item, so a reminder can be replaced or cancelled without remembering it.
// Windows takes at most 63 characters.
const taskReminderId = (id: string) => `task-${id}`;
const routineReminderPrefix = (id: string) => `routine-${id}:`;
const ROUTINE_WEEKS = 4;

// Every change runs here, one at a time and in order. Side by side, a cancel could finish
// before the schedule it was meant to undo.
let queue: Promise<void> = Promise.resolve();

function enqueue(job: () => Promise<void>): Promise<void> {
  queue = queue.then(job).catch((e) => console.warn('[Kaori] reminder update failed:', e));
  return queue;
}

async function cancel(id: string): Promise<void> {
  await invoke('cancel_reminder', { id });
}

async function schedule(id: string, title: string, body: string, at: Date): Promise<void> {
  const delaySecs = (at.getTime() - Date.now()) / 1000;
  if (delaySecs <= 0) return;
  await invoke('schedule_reminder', { id, title, body, delaySecs });
}

async function scheduleTask(task: Task): Promise<void> {
  if (!task.reminderAt || task.done || task.archived) return;
  await schedule(taskReminderId(task.id), 'Action Reminder', task.title, new Date(task.reminderAt));
}

// The OS only offers one-shot reminders here, so each weekday gets its next few occurrences,
// skipping a day already ticked done. useReminders renews them on launch and every day; the
// weeks ahead are for when Kaori stays closed.
async function scheduleRoutine(routine: Routine): Promise<void> {
  if (!routine.active || routine.archived || !routine.reminderTime) return;
  const [hour, minute] = routine.reminderTime.split(':').map(Number);
  for (let week = 0; week < ROUTINE_WEEKS; week++) {
    for (const day of routine.daysOfWeek) {
      const at = nextOccurrence(day, hour, minute);
      at.setDate(at.getDate() + week * 7);
      if (routine.completions[dateKey(at)]) continue;
      const id = `${routineReminderPrefix(routine.id)}${day}:${week}`;
      await schedule(id, 'Routine Reminder', routine.title, at);
    }
  }
}

async function cancelRoutine(routine: Routine): Promise<void> {
  await cancelPending((id) => id.startsWith(routineReminderPrefix(routine.id)));
}

/** Calls `update` for each item that is new or differs in `key`, and `remove` for each gone. */
function diff<T extends { id: string }>(
  before: T[],
  after: T[],
  key: (item: T) => string,
  update: (item: T) => void,
  remove: (item: T) => void,
) {
  if (before === after) return;
  const gone = new Map(before.map((item) => [item.id, item]));
  for (const item of after) {
    const old = gone.get(item.id);
    gone.delete(item.id);
    if (!old || key(old) !== key(item)) update(item);
  }
  gone.forEach(remove);
}

/** Bring the reminders of every task that changed in line with it. */
export function syncTaskReminders(before: Task[], after: Task[]) {
  diff(
    before,
    after,
    (t) => JSON.stringify([t.title, t.reminderAt ?? null, t.done, !!t.archived]),
    (task) =>
      enqueue(async () => {
        await cancel(taskReminderId(task.id));
        await scheduleTask(task);
      }),
    (task) => enqueue(() => cancel(taskReminderId(task.id))),
  );
}

/** Bring the reminders of every routine that changed in line with it. */
export function syncRoutineReminders(before: Routine[], after: Routine[]) {
  const today = dateKey();
  diff(
    before,
    after,
    (r) =>
      JSON.stringify([r.title, r.daysOfWeek, r.reminderTime, r.active, !!r.archived, !!r.completions[today]]),
    (routine) =>
      enqueue(async () => {
        await cancelRoutine(routine);
        await scheduleRoutine(routine);
      }),
    (routine) => enqueue(() => cancelRoutine(routine)),
  );
}

async function cancelPending(matches: (id: string) => boolean = () => true): Promise<void> {
  const ids = await invoke<string[]>('list_pending_reminder_ids');
  for (const id of ids.filter(matches)) await cancel(id);
}

export function cancelAllReminders(): Promise<void> {
  return enqueue(() => cancelPending());
}

/**
 * Schedule everything from scratch (app start, reminders switched on, a new day). `current` is
 * read when the job runs, not when it is queued; whatever changes after that has its own job.
 */
export function rescheduleAllReminders(current: () => { tasks: Task[]; routines: Routine[] }): Promise<void> {
  return enqueue(async () => {
    if (!(await invoke<boolean>('request_notification_auth'))) return;
    await cancelPending();
    const { tasks, routines } = current();
    for (const task of tasks) await scheduleTask(task);
    for (const routine of routines) await scheduleRoutine(routine);
  });
}
