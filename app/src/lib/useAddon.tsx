import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { AddonStatus, hasFeature, loadAddonStatus, NO_ADDON, setActiveAddon } from './addon';
import { useOdoo } from './useOdoo';

const KEY = 'addon/status/v1';

interface Api {
  status: AddonStatus;
  /** True when the add-on lists this feature. False with no add-on or while its answer is not known yet. */
  has: (feature: string) => boolean;
}

const Ctx = createContext<Api>({ status: NO_ADDON, has: () => false });

/**
 * Asks the add-on what it can do once after sign-in. The last answer is kept
 * per database so a phone with no signal still knows (and so never sends a
 * save the add-on would not take); with no answer yet the app uses its own
 * ways, exactly as before.
 */
export function AddonProvider({ children }: { children: ReactNode }) {
  const { client, db, offline } = useOdoo();
  const [status, setStatus] = useState<AddonStatus>(NO_ADDON);

  useEffect(() => {
    let alive = true;
    if (!client || !db) {
      setStatus(NO_ADDON);
      return;
    }
    (async () => {
      let known: AddonStatus = NO_ADDON;
      try {
        const raw = await AsyncStorage.getItem(`${KEY}/${db}`);
        if (raw) known = { ...NO_ADDON, ...(JSON.parse(raw) as Partial<AddonStatus>) };
      } catch {
        // A damaged saved answer counts as none.
      }
      if (alive) setStatus(known);
      if (offline) return;
      const fresh = await loadAddonStatus(client);
      if (!alive || !fresh) return;
      setStatus(fresh);
      AsyncStorage.setItem(`${KEY}/${db}`, JSON.stringify(fresh)).catch(() => undefined);
    })();
    return () => {
      alive = false;
    };
  }, [client, db, offline]);

  setActiveAddon(status);
  const api = useMemo<Api>(() => ({ status, has: (f) => hasFeature(status, f) }), [status]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export const useAddon = (): Api => useContext(Ctx);
