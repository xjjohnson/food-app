import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { alertRoute, pushEnabled, registerThisPhone } from '../lib/push';
import { useAddon } from '../lib/useAddon';
import { useOdoo } from '../lib/useOdoo';

/**
 * After sign-in, registers this phone for alerts when the add-on has push and the
 * person has not switched it off. Tapping an alert opens its order once someone is
 * signed in. Draws nothing.
 */
export function PushSync() {
  const { client, offline } = useOdoo();
  const { has } = useAddon();
  const push = has('push');
  const pending = useRef<string | null>(null);
  const signedIn = !!client;

  const go = (route: string | null) => {
    if (!route) return;
    if (signedIn) router.push(route as never);
    else pending.current = route;
  };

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

  // A tap while the app is open or in the background.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => go(alertRoute(r.notification.request.content.data)));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  // A tap that started the app.
  useEffect(() => {
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (r) go(alertRoute(r.notification.request.content.data));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A tap that came before sign-in goes through once signed in.
  useEffect(() => {
    if (signedIn && pending.current) {
      const r = pending.current;
      pending.current = null;
      router.push(r as never);
    }
  }, [signedIn]);

  return null;
}
