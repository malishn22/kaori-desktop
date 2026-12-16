import { useEffect, useRef, useState } from 'react';
import { useHoldSync } from './useSync';
import { isTyping, useShortcuts } from './useShortcuts';

const CONFIRM_TIME = 3000;

type Options<D> = {
  isNew: boolean;
  /** The entry's stored values, or what a new entry starts with. */
  stored: D;
  /** Text a new entry already has that isn't stored anywhere. */
  typed?: Partial<D>;
  isValid: (draft: D) => boolean;
  /** `changes` has only what was edited, so that a change made elsewhere meanwhile is kept. */
  onSave: (draft: D, changes: Partial<D>) => Promise<unknown>;
  onClose: () => void;
};

type Open = { save: () => Promise<void> };
let openDraft: Open | null = null;

/** Save what is being typed, if anything, before something else is done with that entry. */
export async function saveOpenDraft() {
  await openDraft?.save();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Editing one entry: the component using this must have a `key` per entry. Leaving the entry, to
 * another one or another section, saves it; only `cancel` and `discard` don't.
 */
export function useDraft<D extends object>({ isNew, stored, typed, isValid, onSave, onClose }: Options<D>) {
  const [editing, setEditing] = useState(isNew);
  const [base, setBase] = useState(stored);
  const [draft, setDraft] = useState<D>({ ...stored, ...typed });
  const [confirming, setConfirming] = useState(false);
  const finished = useRef(false); // saved or discarded: nothing left to save on leaving
  const mounted = useRef(false);
  useHoldSync(editing && !isNew);

  const changes = Object.fromEntries(
    Object.entries(draft).filter(([name, value]) => !same(value, base[name as keyof D])),
  ) as Partial<D>;
  const changed = Object.keys(changes).length > 0;
  const valid = isValid(draft);

  async function store() {
    if (!editing || finished.current || !changed || !valid) return;
    finished.current = true;
    try {
      await onSave(draft, changes);
    } catch (e) {
      finished.current = false; // still open, so it can be saved again
      throw e;
    }
  }

  const latest = useRef(store);
  latest.current = store;
  const latestSave = useRef(save);
  latestSave.current = save;

  useEffect(() => {
    mounted.current = true;
    const mine: Open = { save: () => latestSave.current() };
    openDraft = mine;
    return () => {
      mounted.current = false;
      if (openDraft === mine) openDraft = null;
      // React's strict mode unmounts and mounts again straight away, which isn't leaving.
      queueMicrotask(() => {
        if (!mounted.current) latest.current().catch((e) => console.error('[Kaori] could not save:', e));
      });
    };
  }, []);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_TIME);
    return () => clearTimeout(timer);
  }, [confirming]);

  function edit() {
    finished.current = false;
    setBase(stored);
    setDraft(stored);
    setEditing(true);
  }

  async function save() {
    if (!editing || !valid) return;
    await store();
    if (!isNew) setEditing(false);
  }

  function discard() {
    finished.current = true;
  }

  function cancel() {
    if (changed && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    discard();
    if (isNew) onClose();
    else setEditing(false);
  }

  useShortcuts({
    'mod+s': () => void save(),
    'mod+enter': () => void save(),
    escape: () => (editing ? cancel() : onClose()),
    enter: (e) => {
      const onButton = e.target instanceof HTMLElement && e.target.closest('button:not([aria-current="true"])');
      if (editing || isTyping(e.target) || onButton) return false;
      edit();
    },
  });

  return {
    draft,
    update: (patch: Partial<D>) => {
      setConfirming(false);
      setDraft((d) => ({ ...d, ...patch }));
    },
    editing,
    valid,
    confirming,
    edit,
    save,
    cancel,
    discard,
  };
}
