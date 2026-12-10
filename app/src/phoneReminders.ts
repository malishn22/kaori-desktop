// Android reminders. A phone app is usually closed, so reminders are handed to the OS to fire
// on time; after any change the whole set is rescheduled from the journal (simple, and the
// journal stays the only record). Desktop needs none of this: the Rust side polls while the
// app is open (src-tauri/src/reminders.rs).
//
// Scheduling goes through the plugin's native `batch` command rather than `sendNotification`:
// on Android the latter only arms the alarm, while `batch` also stores the notification, which
// is what lets `cancelAll` find it again and the plugin re-arm it after a reboot. Exact timing
// comes from USE_EXACT_ALARM in the app's manifest (gen/android), granted at install.
import { invoke } from '@tauri-apps/api/core';
import {
  cancelAll,
  isPermissionGranted,
  requestPermission,
  Schedule,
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
  // Never prompt from here (it runs on every start and change); askForReminders() does that
  // when the user sets a reminder or turns them on.
  if (!settings.reminders || !(await isPermissionGranted())) return;
  const now = Date.now();
  const upcoming = (await api.upcomingReminders()).filter(
    (e) => new Date(e.remindAt!).getTime() > now,
  );
  if (!upcoming.length) return;
  // Android caps pending alarms per app; the soonest 50 is plenty for a journal.
  await invoke('plugin:notification|batch', {
    notifications: upcoming.slice(0, 50).map((e) => ({
      id: numericId(e.id),
      title: 'Kaori',
      body: e.text,
      autoCancel: true,
      // remindAt is local wall-clock time without a zone, which Date reads as local.
      schedule: Schedule.at(new Date(e.remindAt!), false, true),
    })),
  });
}

/** Reschedule phone reminders soon (coalescing bursts of changes). No-op off Android. */
export function syncPhoneReminders() {
  void onAndroid().then((android) => {
    if (!android) return;
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => void resync().catch(() => {}), 500);
  });
}

/**
 * The user just asked for reminders (set one, or turned them on): on Android 13+ ask for the
 * notification permission if it isn't granted yet, then reschedule. Resolves to whether
 * notifications can be shown (always true off Android, where nothing is needed).
 */
export async function askForReminders(): Promise<boolean> {
  if (!(await onAndroid())) return true;
  const granted = (await isPermissionGranted()) || (await requestPermission()) === 'granted';
  syncPhoneReminders();
  return granted;
}

/** Whether the phone lets Kaori notify; null off Android. Does not prompt. */
export async function phoneNotificationsAllowed(): Promise<boolean | null> {
  if (!(await onAndroid())) return null;
  return isPermissionGranted();
}
