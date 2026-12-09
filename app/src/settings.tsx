// App settings, loaded once and shared; changing tone or accent repaints the whole app by
// rewriting the theme's CSS variables (Tailwind's utilities all read them).
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, type Accent, type Settings, type Tone } from './api';

// Kaori's palettes, carried over from the previous apps.
export const TONES: Record<
  Tone,
  { label: string; bg: string; bg2: string; paper: string; paper2: string; ink: string; cream: string }
> = {
  'warm-ink': {
    label: 'warm ink',
    bg: '#13110e',
    bg2: '#1c1814',
    paper: '#251f19',
    paper2: '#2c251d',
    ink: '#ede4d3',
    cream: '#f0e0c0',
  },
  'pure-black': {
    label: 'pure black',
    bg: '#0a0a0a',
    bg2: '#111111',
    paper: '#1a1a1a',
    paper2: '#222222',
    ink: '#e8e8e8',
    cream: '#f0f0f0',
  },
  cool: {
    label: 'cool',
    bg: '#14141a',
    bg2: '#1b1b22',
    paper: '#22222c',
    paper2: '#2a2a36',
    ink: '#e6e6ed',
    cream: '#eeeef5',
  },
  forest: {
    label: 'forest',
    bg: '#0f1614',
    bg2: '#151e1b',
    paper: '#1c2622',
    paper2: '#222e29',
    ink: '#e0e8e3',
    cream: '#e8f0eb',
  },
};

export const ACCENTS: Record<Accent, { label: string; color: string }> = {
  amber: { label: 'amber', color: '#e8c89a' },
  cream: { label: 'cream', color: '#e8d8b8' },
  coral: { label: 'coral', color: '#d9a08c' },
  sage: { label: 'sage', color: '#a8c4a0' },
  mono: { label: 'none', color: '#9c917c' },
};

function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function applyTheme(tone: Tone, accent: Accent) {
  const t = TONES[tone] ?? TONES['warm-ink'];
  const a = ACCENTS[accent] ?? ACCENTS.amber;
  const vars: Record<string, string> = {
    bg: t.bg,
    bg2: t.bg2,
    paper: t.paper,
    paper2: t.paper2,
    ink: t.ink,
    ink2: rgba(t.ink, 0.75),
    ink3: rgba(t.ink, 0.5),
    ink4: rgba(t.ink, 0.32),
    cream: t.cream,
    amber: a.color, // the selected accent, whatever its name
  };
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty(`--color-${k}`, v);
}

type SettingsValue = {
  settings: Settings | null;
  update: (patch: Partial<Settings>) => Promise<void>;
};

const Ctx = createContext<SettingsValue>({ settings: null, update: async () => {} });

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    api
      .settings()
      .then(setSettings)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (settings) applyTheme(settings.tone, settings.accent);
  }, [settings]);

  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings(await api.updateSettings(patch));
  }, []);

  return <Ctx.Provider value={{ settings, update }}>{children}</Ctx.Provider>;
}

export function useSettings() {
  return useContext(Ctx);
}
