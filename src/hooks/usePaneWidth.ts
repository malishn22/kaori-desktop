import { useState } from 'react';

/** `initial` is null for a pane whose width comes from its styles until it is resized. */
type Limits = { initial: number | null; min: number; max: number };

/** The width of a pane the user can resize. Remembered on this computer; it isn't synced. */
export function usePaneWidth(name: string, { initial, min, max }: Limits) {
  const key = `pane-width:${name}`;
  const clamp = (width: number) => Math.round(Math.min(max, Math.max(min, width)));
  const [width, setWidth] = useState<number | null>(() => {
    const stored = Number(localStorage.getItem(key));
    return stored ? clamp(stored) : initial;
  });

  return {
    width,
    min,
    max,
    resize: (next: number) => {
      setWidth(clamp(next));
      localStorage.setItem(key, String(clamp(next)));
    },
    reset: () => {
      setWidth(initial);
      localStorage.removeItem(key);
    },
  };
}

export type PaneWidth = ReturnType<typeof usePaneWidth>;
