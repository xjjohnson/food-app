import { useEffect } from 'react';
import { pushEnabled, registerThisPhone } from '../lib/push';
import { useAddon } from '../lib/useAddon';
import { useOdoo } from '../lib/useOdoo';

/** After sign-in, registers this phone for alerts when the add-on has push and the person has not switched it off. Draws nothing. */
export function PushSync() {
  const { client, offline } = useOdoo();
  const { has } = useAddon();
  const push = has('push');
  useEffect(() => {
    if (!client || offline || !push) return;
    let alive = true;
    pushEnabled().then((on) => {
      if (alive && on) void registerThisPhone(client);
    });
    return () => {
      alive = false;
    };
  }, [client, offline, push]);
  return null;
}
