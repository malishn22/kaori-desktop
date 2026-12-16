import { useEffect, useRef } from 'react';

const isMac = navigator.userAgent.includes('Mac');

/** A shortcut as shown in a tooltip: "Ctrl+N", or "⌘N" on the Mac. */
export function shortcutLabel(key: string): string {
  return isMac ? `⌘${key}` : `Ctrl+${key}`;
}

export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('input, textarea, select') !== null;
}

/**
 * Handle keys anywhere in the window. Names are `KeyboardEvent.key`, in lower case, with "mod+" in
 * front for Ctrl (Cmd on the Mac), or "mod+shift+". A handler that returns false leaves the key to the browser.
 */
export function useShortcuts(shortcuts: Record<string, (e: KeyboardEvent) => void | false>) {
  const latest = useRef(shortcuts);
  latest.current = shortcuts;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // With Alt it is another shortcut, or AltGr typing a character.
      if (e.defaultPrevented || e.altKey || e.isComposing) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (e.shiftKey && !mod) return;
      const handler = latest.current[(mod ? (e.shiftKey ? 'mod+shift+' : 'mod+') : '') + e.key.toLowerCase()];
      if (handler && handler(e) !== false) e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
