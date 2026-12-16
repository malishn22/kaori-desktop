import { useCallback, useEffect, useState } from 'react';
import type { Settings } from 'kaori-core';
import { DEFAULT_SETTINGS, getColors } from 'kaori-core';
import { sqliteSettingsAdapter } from '../storage/sqliteSettingsAdapter';

// The exact set of tokens index.css's @theme block defines — kept in sync with it by
// hand, same as ThemeColors' own shape (getColors() returns exactly these keys).
const CSS_VARS = ['bg', 'bg2', 'paper', 'paper2', 'line', 'line2', 'ink', 'ink2', 'ink3', 'ink4', 'amber', 'cream'] as const;

// Overrides index.css's @theme defaults live, on the <html> element (:root) as inline
// styles — inline styles always win over a stylesheet rule regardless of source order,
// and Tailwind v4's @theme tokens compile to real `var(--color-*)` references in every
// utility class (including opacity modifiers like bg-amber/20), so this repaints the
// whole UI with no per-component changes. Exactly the trick kaori-app's NativeWind
// vars() already relies on.
function applyTheme(tone: Settings['tone'], accent: Settings['accent']) {
  const colors = getColors(tone, accent);
  const root = document.documentElement.style;
  for (const key of CSS_VARS) root.setProperty(`--color-${key}`, colors[key]);
}

// Same loaded/refresh shape as useTasks.ts, but also owns applying the live theme
// side-effect itself whenever tone/accent load or change — matches the established
// "hooks own their own side effects" convention (useTasks/useRoutines already trigger
// notification scheduling inline), so App.tsx needs no extra wiring for theming beyond
// spreading this hook's return value.
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const s = await sqliteSettingsAdapter.get();
    setSettings(s);
    applyTheme(s.tone, s.accent);
    return s;
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await sqliteSettingsAdapter.update(patch);
    setSettings(next);
    if ('tone' in patch || 'accent' in patch) applyTheme(next.tone, next.accent);
    return next;
  }, []);

  return { settings, loaded, updateSettings, refresh };
}
