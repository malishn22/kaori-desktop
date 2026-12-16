import { useEffect, useRef, useState } from 'react';
import { useHoldSync } from './useSync';
import { useShortcuts } from './useShortcuts';

const CONFIRM_TIME = 3000;

type Options<D> = {
  /** The entry's stored values, or the empty ones of a new entry. */
  stored: D;
  isValid: (draft: D) => boolean;
  /** `changes` has only what was edited, so that a change made elsewhere meanwhile is kept. */
  onSave: (draft: D, changes: Partial<D>) => Promise<unknown>;
  /** Saved or cancelled. `byKeyboard` is false after a click somewhere else. */
  onDone: (byKeyboard: boolean) => void;
};

type Open = { save: () => Promise<void> };
let openDraft: Open | null = null;

/** Save what is being typed, if anything, before something else is done with that entry. */
export async function saveOpenDraft() {
  await openDraft?.save();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The draft of an editor, which is only there while editing. Put `cardRef` on its element: a click
 * outside of it saves, and so does anything else that takes the editor away. Only `cancel` doesn't.
 */
export function useDraft<D extends object>({ stored, isValid, onSave, onDone }: Options<D>) {
  const [base] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const [confirming, setConfirming] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const finished = useRef(false); // saved or cancelled: nothing left to save on leaving
  const mounted = useRef(false);
  useHoldSync(true);

  const changes = Object.fromEntries(
    Object.entries(draft).filter(([name, value]) => !same(value, base[name as keyof D])),
  ) as Partial<D>;
  const changed = Object.keys(changes).length > 0;
  const valid = isValid(draft);

  async function store() {
    if (finished.current || !changed || !valid) return;
    finished.current = true;
    try {
      await onSave(draft, changes);
    } catch (e) {
      finished.current = false; // still open, so it can be saved again
      throw e;
    }
  }

  async function finish(byKeyboard: boolean) {
    // Something that can't be saved stays open, so that it isn't lost by a click.
    if (changed && !valid) return;
    await store();
    onDone(byKeyboard);
  }

  function cancel() {
    if (changed && !confirming) {
      setConfirming(true);
      return;
    }
    finished.current = true;
    onDone(true);
  }

  const latest = useRef({ store, finish });
  latest.current = { store, finish };

  useEffect(() => {
    mounted.current = true;
    const mine: Open = { save: () => latest.current.finish(false) };
    openDraft = mine;

    // A click counts as outside only if it also started there: selecting text can end anywhere.
    let startedInside = false;
    const isInside = (e: MouseEvent) => cardRef.current !== null && e.composedPath().includes(cardRef.current);
    const onMouseDown = (e: MouseEvent) => {
      startedInside = isInside(e);
    };
    const onClick = (e: MouseEvent) => {
      if (!startedInside && !isInside(e)) void latest.current.finish(false);
    };
    // Not for the click that opened the editor, which is still on its way.
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', onMouseDown, true);
      document.addEventListener('click', onClick);
    });

    return () => {
      mounted.current = false;
      if (openDraft === mine) openDraft = null;
      clearTimeout(timer);
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('click', onClick);
      // React's strict mode unmounts and mounts again straight away, which isn't leaving.
      queueMicrotask(() => {
        if (!mounted.current) latest.current.store().catch((e) => console.error('[Kaori] could not save:', e));
      });
    };
  }, []);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_TIME);
    return () => clearTimeout(timer);
  }, [confirming]);

  const save = () => void finish(true);
  useShortcuts({ 'mod+s': save, 'mod+enter': save, escape: cancel });

  return {
    cardRef,
    draft,
    update: (patch: Partial<D>) => {
      setConfirming(false);
      setDraft((d) => ({ ...d, ...patch }));
    },
    valid,
    confirming,
    save,
    cancel,
  };
}
