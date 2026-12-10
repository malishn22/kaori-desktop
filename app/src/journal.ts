// Page plumbing shared by every log page: running journal changes, the per-bullet actions,
// which bullet is selected (keyboard) or has its menu open, and the keyboard shortcuts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type Entry } from './api';
import type { Actions } from './components/BulletMenu';
import type { Anchor } from './components/Menu';
import { today } from './dates';
import { askForReminders, syncPhoneReminders } from './phoneReminders';

/**
 * `run(change)` applies a journal change and then calls `reload`. Errors from the core are
 * kept in `error` as-is — its messages are written to be shown.
 */
export function useRunner(reload: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    reload().catch((e) => setError(String(e)));
  }, [reload]);

  const run = useCallback(
    async (change: () => Promise<unknown>): Promise<boolean> => {
      try {
        await change();
        setError(null);
        await reload();
        syncPhoneReminders();
        return true;
      } catch (e) {
        setError(String(e));
        return false;
      }
    },
    [reload],
  );

  return { run, error, setError };
}

export type Run = ReturnType<typeof useRunner>['run'];

export type Selection = {
  selected: string | null;
  editing: string | null;
  menu: { id: string; at: Anchor } | null;
  select: (id: string | null) => void;
  edit: (id: string | null) => void;
  openMenu: (id: string, at: Anchor) => void;
  closeMenu: () => void;
  clear: () => void;
};

/** Which bullet is selected (for the keyboard), being edited, or showing its menu. */
export function useSelection(): Selection {
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<Selection['menu']>(null);
  const clear = useCallback(() => {
    setSelected(null);
    setEditing(null);
    setMenu(null);
  }, []);
  return useMemo(
    () => ({
      selected,
      editing,
      menu,
      select: setSelected,
      edit: setEditing,
      openMenu: (id, at) => {
        setSelected(id);
        setMenu({ id, at });
      },
      closeMenu: () => setMenu(null),
      clear,
    }),
    [selected, editing, menu, clear],
  );
}

/** What each action in a bullet's menu does. */
export function useActions(run: Run, clear: () => void) {
  return useCallback(
    (e: Entry): Actions => ({
      setState: (state) => void run(() => api.setState(e.id, state)),
      setKind: (kind) => void run(() => api.setKind(e.id, kind)),
      togglePriority: () => void run(() => api.setPriority(e.id, !e.priority)),
      toggleInspiration: () => void run(() => api.setInspiration(e.id, !e.inspiration)),
      toggleExplore: () => void run(() => api.setExplore(e.id, !e.explore)),
      toggleSign: (signifierId) => void run(() => api.toggleSign(e.id, signifierId)),
      migrate: (target) => void run(() => api.migrate(e.id, target, today())).then(clear),
      indent: () => void run(() => api.indent(e.id)),
      outdent: () => void run(() => api.outdent(e.id)),
      move: (up) => void run(() => api.reorder(e.id, up)),
      remind: (at) => {
        void run(() => api.setReminder(e.id, at));
        if (at) void askForReminders();
      },
      setThread: (collectionId) => void run(() => api.setThread(e.id, collectionId)),
      remove: () => void run(() => api.remove(e.id)).then(clear),
    }),
    [run, clear],
  );
}

/** Desktop shortcuts on the selected bullet; `visible` is every bullet in screen order. */
export function useShortcuts(visible: Entry[], sel: Selection, actionsFor: (e: Entry) => Actions) {
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      const target = ev.target as HTMLElement;
      if (target.closest('input, textarea, [role="menu"]') || !sel.selected || sel.menu) return;
      const entry = visible.find((x) => x.id === sel.selected);
      if (!entry) return;
      const a = actionsFor(entry);
      const i = visible.indexOf(entry);
      const focus = (id: string) =>
        document.querySelector<HTMLElement>(`[data-entry="${id}"]`)?.focus();
      let handled = true;
      if (ev.key === 'Tab') {
        if (ev.shiftKey) a.outdent();
        else a.indent();
      } else if (ev.altKey && ev.key === 'ArrowUp') a.move(true);
      else if (ev.altKey && ev.key === 'ArrowDown') a.move(false);
      else if (ev.key === 'ArrowUp') focus(visible[Math.max(0, i - 1)].id);
      else if (ev.key === 'ArrowDown') focus(visible[Math.min(visible.length - 1, i + 1)].id);
      else if (ev.key === 'Enter') sel.edit(entry.id);
      else if (ev.key === '.' || ev.key === 'ContextMenu') {
        const r = document.querySelector(`[data-entry="${entry.id}"]`)?.getBoundingClientRect();
        sel.openMenu(entry.id, { x: (r?.left ?? 0) + 24, y: r?.bottom ?? 0 });
      } else if (ev.key === 'x' && entry.kind === 'task' && ['open', 'done'].includes(entry.state))
        a.setState(entry.state === 'done' ? 'open' : 'done');
      else if (ev.key === 'Delete') a.remove();
      else if (ev.key === 'Escape') {
        sel.clear();
        (document.activeElement as HTMLElement | null)?.blur();
      } else handled = false;
      if (handled) ev.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, sel, actionsFor]);
}

/** Everything a log page needs: runner, selection, actions and shortcuts wired together. */
export function useLogPage(reload: () => Promise<void>, visible: Entry[]) {
  const { run, error, setError } = useRunner(reload);
  const sel = useSelection();
  const actionsFor = useActions(run, sel.clear);
  useShortcuts(visible, sel, actionsFor);
  return { run, error, setError, sel, actionsFor };
}
