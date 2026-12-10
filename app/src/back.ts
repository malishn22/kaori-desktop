// The Android back button. Whatever is open on top (a menu, the composer, a collection)
// registers how to close itself while it is open; back closes the most recent one. With
// nothing open, App decides (another tab → Daily, Daily → leave the app). Desktop has no back
// button, so none of this runs there.
import { useEffect, useRef } from 'react';
import { exit, onBackButtonPress } from '@tauri-apps/api/app';

type Handler = { current: () => void };
const stack: Handler[] = [];

/**
 * While `active`, the back button calls `onBack` (the latest registered wins). A change of
 * `key` registers it again, on top: for something that stays open while the page under it
 * changes (the composer).
 */
export function useBack(active: boolean, onBack: () => void, key?: string) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!active) return;
    const entry: Handler = { current: () => latest.current() };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active, key]);
}

/** Take over the back button (Android only). Returns the cleanup, for a useEffect. */
export function installBackButton() {
  const listener = onBackButtonPress(() => {
    const top = stack[stack.length - 1];
    if (top) top.current();
    else void exit(0);
  }).catch(() => null); // not Android: no back button to listen to
  return () => void listener.then((l) => l?.unregister());
}
