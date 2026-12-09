// Android reminders. A phone app is usually closed, so reminders are handed to the OS to fire
// on time; after any change the whole set is rescheduled from the journal (simple, and the
// journal stays the only record). Desktop needs none of this: the Rust side polls while the
// app is open (src-tauri/src/reminders.rs).
import {
  cancelAll,
  isPermissionGranted,
  requestPermission,
  Schedule,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import { api } from './api';

let isAndroid: Promise<boolean> | null = null;
let pending: ReturnType<typeof setTimeout> | null = null;

function onAndroid() {
  isAndroid ??= api.platform().then((p) => p === 'android');
  return isAndroid;
}

/** Notification ids are 32-bit ints; derive a stable one from the bullet id. */
function numericId(id: string): number {
  let h = 0;
  for (const c of id) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

async function resync() {
  const settings = await api.settings();
  await cancelAll();
  if (!settings.reminders) return;
  if (!(await isPermissionGranted()) && (await requestPermission()) !== 'granted') return;
  const upcoming = await api.upcomingReminders();
  // Android caps pending alarms per app; the soonest 50 is plenty for a journal.
  for (const e of upcoming.slice(0, 50)) {
    sendNotification({
      id: numericId(e.id),
      title: 'Kaori',
      body: e.text,
      schedule: Schedule.at(new Date(e.remindAt!)),
    });
  }
}

/** Reschedule phone reminders soon (coalescing bursts of changes). No-op off Android. */
export function syncPhoneReminders() {
  void onAndroid().then((android) => {
    if (!android) return;
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => void resync().catch(() => {}), 500);
  });
}
