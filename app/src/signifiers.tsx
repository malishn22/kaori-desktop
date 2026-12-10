// The user's own signifiers, shared app-wide: bullets show their symbols, the bullet menu
// toggles them, the composer knows them as typed keys, and Settings edits them.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, type Signifier } from './api';

type SignifiersValue = {
  signifiers: Signifier[];
  byId: Map<string, Signifier>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<SignifiersValue>({
  signifiers: [],
  byId: new Map(),
  refresh: async () => {},
});

export function SignifiersProvider({ children }: { children: React.ReactNode }) {
  const [signifiers, setSignifiers] = useState<Signifier[]>([]);
  const refresh = useCallback(async () => setSignifiers(await api.signifiers()), []);

  useEffect(() => {
    refresh().catch(() => {
      // Without the list, bullets just don't show custom symbols; nothing else depends on it.
    });
  }, [refresh]);

  const value = useMemo(
    () => ({ signifiers, byId: new Map(signifiers.map((s) => [s.id, s])), refresh }),
    [signifiers, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSignifiers() {
  return useContext(Ctx);
}
