import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

type Editing = { id: string; line: number | null };

type EntryState = {
  editing: Editing | null;
  /** Edit an entry in place, with the cursor at the end of `line`, or of the text. */
  edit: (id: string, line?: number | null) => void;
  /** Called by the editor of `id` when it is done. `refocus` puts the keyboard back on its row. */
  finish: (id: string, refocus: boolean) => void;
  /** A row asks this when it appears, and takes the focus if it was the one edited. */
  takeFocus: (id: string) => boolean;
  selected: ReadonlySet<string>;
  toggle: (id: string) => void;
  /** Select from the last row that was clicked up to this one, in the order on screen. */
  selectTo: (id: string) => void;
  clear: () => void;
  /** Stop editing (which saves) and selecting, when another page is opened. */
  reset: () => void;
};

const EntryStateContext = createContext<EntryState | null>(null);

// Which entry of the page is being edited, and which ones are selected. Never both at once.
export function EntryStateProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const focusNext = useRef<string | null>(null);

  const actions = useMemo(() => {
    const clear = () => setSelected((now) => (now.size ? new Set() : now));
    return {
      edit: (id: string, line: number | null = null) => {
        clear();
        anchor.current = id;
        setEditing({ id, line });
      },
      finish: (id: string, refocus: boolean) => {
        if (refocus) focusNext.current = id;
        setEditing((now) => (now?.id === id ? null : now));
      },
      takeFocus: (id: string) => {
        if (focusNext.current !== id) return false;
        focusNext.current = null;
        return true;
      },
      toggle: (id: string) => {
        anchor.current = id;
        setEditing(null);
        setSelected((now) => {
          const next = new Set(now);
          if (!next.delete(id)) next.add(id);
          return next;
        });
      },
      selectTo: (id: string) => {
        const ids = [...document.querySelectorAll<HTMLElement>('[data-entry]')].map((el) => el.dataset.entry!);
        const from = ids.indexOf(anchor.current ?? id);
        const to = ids.indexOf(id);
        setEditing(null);
        if (from === -1) {
          anchor.current = id;
          setSelected(new Set([id]));
        } else {
          setSelected(new Set(ids.slice(Math.min(from, to), Math.max(from, to) + 1)));
        }
      },
      clear,
      reset: () => {
        anchor.current = null;
        setEditing(null);
        clear();
      },
    };
  }, []);

  const value = useMemo(() => ({ editing, selected, ...actions }), [editing, selected, actions]);
  return <EntryStateContext.Provider value={value}>{children}</EntryStateContext.Provider>;
}

export function useEntryState(): EntryState {
  const state = useContext(EntryStateContext);
  if (!state) throw new Error('useEntryState needs an EntryStateProvider');
  return state;
}
