import { useCallback, useEffect, useState } from 'react';
import type { Profile } from 'kaori-core';
import { DEFAULT_PROFILE } from 'kaori-core';
import { sqliteProfileAdapter } from '../storage/sqliteProfileAdapter';

// Structural clone of useSettings.ts, minus the theme side effect. updateName derives
// `initial` internally (name[0].toLowerCase()) so callers don't repeat that logic —
// mirrors kaori-app's useInlineEdit onSave: (name) => updateProfile({ name, initial: name[0].toLowerCase() }).
export function useProfile() {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const p = await sqliteProfileAdapter.get();
    setProfile(p);
    return p;
  }, []);

  useEffect(() => {
    refresh().then(() => setLoaded(true));
  }, [refresh]);

  const updateName = useCallback(async (name: string) => {
    const initial = name[0]?.toLowerCase() ?? '';
    const next = await sqliteProfileAdapter.update({ name, initial });
    setProfile(next);
    return next;
  }, []);

  return { profile, loaded, updateName, refresh };
}
