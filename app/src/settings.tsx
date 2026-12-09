// App settings (name, reminders), loaded once and shared.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, type Settings } from './api';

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

  const update = useCallback(async (patch: Partial<Settings>) => {
    setSettings(await api.updateSettings(patch));
  }, []);

  return <Ctx.Provider value={{ settings, update }}>{children}</Ctx.Provider>;
}

export function useSettings() {
  return useContext(Ctx);
}
