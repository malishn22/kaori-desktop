// The list of collections, shared app-wide: the index shows it, bullets use it for their
// "→ collection" action and their collection label.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, type CollectionSummary } from './api';

type CollectionsValue = {
  collections: CollectionSummary[];
  byId: Map<string, CollectionSummary>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<CollectionsValue>({
  collections: [],
  byId: new Map(),
  refresh: async () => {},
});

export function CollectionsProvider({ children }: { children: React.ReactNode }) {
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const refresh = useCallback(async () => setCollections(await api.collections()), []);

  useEffect(() => {
    refresh().catch(() => {
      // The index page shows its own errors; a failed background refresh just keeps the
      // previous list.
    });
  }, [refresh]);

  const value = useMemo(
    () => ({ collections, byId: new Map(collections.map((c) => [c.id, c])), refresh }),
    [collections, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCollections() {
  return useContext(Ctx);
}
