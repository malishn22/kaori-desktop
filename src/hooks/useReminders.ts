import { useEffect, useRef } from 'react';
import type { Routine, Task } from 'kaori-core';
import { dateKey } from 'kaori-core';
import {
  cancelAllReminders,
  rescheduleAllReminders,
  syncRoutineReminders,
  syncTaskReminders,
} from '../native/notifications';

const HOUR = 60 * 60 * 1000;

// Keeps the scheduled reminders in step with the data, whichever action changed it. The first
// run (app start, or reminders switched on) schedules everything; later runs only what changed.
export function useReminders(enabled: boolean, tasks: Task[], routines: Routine[]) {
  const currentRef = useRef({ tasks, routines });
  currentRef.current = { tasks, routines };

  const beforeRef = useRef<{ tasks: Task[]; routines: Routine[] } | null>(null);
  useEffect(() => {
    const before = beforeRef.current;
    beforeRef.current = enabled ? { tasks, routines } : null;

    if (!enabled) {
      if (before) cancelAllReminders();
    } else if (!before) {
      rescheduleAllReminders(() => currentRef.current);
    } else {
      syncTaskReminders(before.tasks, tasks);
      syncRoutineReminders(before.routines, routines);
    }
  }, [enabled, tasks, routines]);

  // A routine's reminders are one-shot, so renew them when the day changes; otherwise they would
  // run out after a week with the app left open.
  useEffect(() => {
    if (!enabled) return;
    let day = dateKey();
    const timer = setInterval(() => {
      if (dateKey() === day) return;
      day = dateKey();
      rescheduleAllReminders(() => currentRef.current);
    }, HOUR);
    return () => clearInterval(timer);
  }, [enabled]);
}
