/**
 * Push alerts. Odoo's FS Crew add-on (feature `push`) keeps the business's own
 * Firebase key and sends the alerts, so the phone only hands it its address.
 * Step 1: a test button on Developer. The phone registers itself with the
 * add-on, then asks it to send one test alert to the owner's phones.
 */
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export const PUSH_APP = 'food';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export type TokenResult = { ok: true; token: string } | { ok: false; message: string };

/** Asks for permission and returns this phone's own Firebase address, or a plain reason it can't. */
export async function getDeviceToken(): Promise<TokenResult> {
  if (!Device.isDevice) return { ok: false, message: 'Push only works on a real phone.' };
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Alerts', importance: Notifications.AndroidImportance.HIGH });
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return { ok: false, message: 'Notifications are off for this app. Turn them on in the phone Settings, then try again.' };
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    return typeof t.data === 'string' && t.data ? { ok: true, token: t.data } : { ok: false, message: 'The phone gave no push address.' };
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/fcm|firebase|google-services|FIS_AUTH/i.test(m)) return { ok: false, message: 'This build has no Firebase file yet, so the phone cannot get a push address. See the setup steps.' };
    return { ok: false, message: m };
  }
}

/** Plain words for what Odoo said back. */
export function pushProblem(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/Save the Firebase key/i.test(m)) return 'Odoo has no Firebase key yet. In Odoo: Settings, FS Crew, Push messages.';
  if (/Switch push on/i.test(m)) return 'Push is switched off in Odoo. In Odoo: Settings, FS Crew, tick Push messages.';
  if (/administrator/i.test(m)) return 'Only an Odoo administrator can send the test.';
  if (/doesn't exist|does not exist|Unknown model/i.test(m)) return 'This Odoo does not have the FS Crew add-on.';
  return m;
}

/** Registers this phone with the add-on, then asks it to send one test alert. */
export async function sendTestAlert(c: Client, getToken: () => Promise<TokenResult> = getDeviceToken): Promise<{ ok: boolean; message: string }> {
  const t = await getToken();
  if (!t.ok) return { ok: false, message: t.message };
  try {
    await c.call('fs_crew.push.device', 'fs_crew_register_device', [t.token, Platform.OS, PUSH_APP], {});
    const reached = await c.call('fs_crew.push', 'send_test', [], {});
    return typeof reached === 'number' && reached > 0
      ? { ok: true, message: `Sent to ${reached} phone${reached === 1 ? '' : 's'}. The alert should show in a few seconds.` }
      : { ok: false, message: 'Odoo could not reach the phone. Check the Firebase key in Odoo and the Firebase file in this build.' };
  } catch (e) {
    return { ok: false, message: pushProblem(e) };
  }
}
