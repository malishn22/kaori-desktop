// The composer lives in the bottom bar, but what it does belongs to the page on screen: each
// page registers a config (where a new bullet goes, which chips to show) with useComposer.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type Chip = { id: string; label: string };

export type ComposerConfig = {
  placeholder: string;
  /** Choices above the input. Default: the three bullet kinds, applied as rapid-log keys. */
  chips?: Chip[];
  /** A control next to the input (the future log's month picker). */
  extra?: React.ReactNode;
  /** Gets the text (already keyed for bullet chips) and the chosen chip. True on success. */
  submit: (text: string, chip: string) => Promise<boolean>;
};

type Ctx = {
  config: ComposerConfig | null;
  setConfig: (c: ComposerConfig | null) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
};

const ComposerCtx = createContext<Ctx>({
  config: null,
  setConfig: () => {},
  open: false,
  setOpen: () => {},
});

export function ComposerProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<ComposerConfig | null>(null);
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ config, setConfig, open, setOpen }), [config, open]);
  return <ComposerCtx.Provider value={value}>{children}</ComposerCtx.Provider>;
}

export function useComposerState() {
  return useContext(ComposerCtx);
}

/** Register what the composer does on this page. Pass a memoised config. */
export function useComposer(config: ComposerConfig | null) {
  const { setConfig } = useContext(ComposerCtx);
  useEffect(() => {
    setConfig(config);
    return () => setConfig(null);
  }, [config, setConfig]);
}

export const BULLET_CHIPS: Chip[] = [
  { id: 'task', label: '• Action' },
  { id: 'event', label: '○ Experience' },
  { id: 'note', label: '– Note' },
  { id: 'mood', label: '= Mood' },
];

// The rapid-log key the core's parser reads (crates/core/src/parse.rs). A task has none.
const KEY: Record<string, string> = { task: '', event: 'o ', note: '- ', mood: '= ' };

/**
 * Apply the chosen kind to lines that don't spell out their own key. Signifiers come first
 * (`* - idea`, or one of the user's own `symbols`), so look for a typed key after them.
 */
export function keyLines(text: string, kind: string, symbols: string[] = []): string {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const marks = ['*', '!', '?', ...symbols].map(escape).join('|');
  const leading = new RegExp(`^(?:(?:${marks}) )*`);
  return text
    .split('\n')
    .map((line) => {
      const indent = line.match(/^\s*/)![0];
      const body = line.slice(indent.length);
      const signifiers = body.match(leading)![0];
      const rest = body.slice(signifiers.length);
      if (!rest || /^[-ox=] /.test(rest)) return line;
      return indent + signifiers + (KEY[kind] ?? '') + rest;
    })
    .join('\n');
}
