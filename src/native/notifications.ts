import { invoke } from '@tauri-apps/api/core';
import type { Task, Routine } from 'kaori-core';
import { nextOccurrence } from 'kaori-core';

// Deterministic IDs — re-posting a notification with the same id replaces the old one,
// so unlike kaori-app (which needs an AsyncStorage-backed ID registry since
// expo-notifications/notifee generate random IDs), no ID-tracking storage is needed.
const taskReminderId = (id: string) => `task-${id}`;
const routineReminderId = (id: string, day: number) => `routine-${id}-${day}`;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export async function requestNotificationAuth(): Promise<boolean> {
  return invoke<boolean>('request_notification_auth');
}

export async function cancelTaskReminder(id: string): Promise<void> {
  await invoke('cancel_reminder', { id: taskReminderId(id) });
}

export async function scheduleTaskReminder(task: Task): Promise<void> {
  if (!task.reminderAt || task.done || task.archived) {
    return cancelTaskReminder(task.id);
  }
  const delaySecs = (new Date(task.reminderAt).getTime() - Date.now()) / 1000;
  if (delaySecs <= 0) return cancelTaskReminder(task.id);
  await invoke('schedule_reminder', {
    id: taskReminderId(task.id),
    title: 'Task Reminder',
    body: task.title,
    delaySecs,
  });
}

// Routines are recurring by design but mac-usernotifications only offers one-shot
// scheduling, so each active weekday is scheduled as its own next-occurrence one-shot.
// LIMITATION (accepted, not hidden): if the app isn't reopened for more than ~1 week,
// these go stale until the next launch or edit re-derives them — bounded by
// rescheduleAll() below, called once per app launch in App.tsx in addition to on edit.
export async function cancelRoutineReminders(id: string): Promise<void> {
  await Promise.all(ALL_DAYS.map((day) => invoke('cancel_reminder', { id: routineReminderId(id, day) })));
}

export async function scheduleRoutineReminders(routine: Routine): Promise<void> {
  await cancelRoutineReminders(routine.id);
  if (!routine.active || routine.archived || !routine.reminderTime || routine.daysOfWeek.length === 0) {
    return;
  }
  const [hour, minute] = routine.reminderTime.split(':').map(Number);
  for (const day of routine.daysOfWeek) {
    const delaySecs = (nextOccurrence(day, hour, minute).getTime() - Date.now()) / 1000;
    await invoke('schedule_reminder', {
      id: routineReminderId(routine.id, day),
      title: 'Routine Reminder',
      body: routine.title,
      delaySecs,
    });
  }
}

export async function rescheduleAll(tasks: Task[], routines: Routine[]): Promise<void> {
  for (const t of tasks) await scheduleTaskReminder(t);
  for (const r of routines) await scheduleRoutineReminders(r);
}

// Settings screen's reminders toggle, turned off — wipes every currently-scheduled
// reminder without touching the underlying task/routine data.
export async function cancelAll(tasks: Task[], routines: Routine[]): Promise<void> {
  await Promise.all(tasks.map((t) => cancelTaskReminder(t.id)));
  await Promise.all(routines.map((r) => cancelRoutineReminders(r.id)));
}
