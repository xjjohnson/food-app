/**
 * Push alerts. Odoo's FS Crew add-on (feature `push`) keeps the business's own
 * Firebase key and sends the alerts, so the phone only hands it its address.
 * Step 1: a test button on Developer. The phone registers itself with the
 * add-on, then asks it to send one test alert to the owner's phones.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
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
  if (/administrator/i.test(m)) return 'Only an Odoo administrator can send the test through Odoo.';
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

const ON_KEY = 'push/on/v1';

/** Whether this phone should get alerts. On unless the person switched it off. */
export async function pushEnabled(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ON_KEY)) !== 'off';
  } catch {
    return true;
  }
}

export async function setPushEnabled(on: boolean): Promise<void> {
  await AsyncStorage.setItem(ON_KEY, on ? 'on' : 'off');
}

/** Registers this phone with the add-on. Quiet: returns false instead of raising. */
export async function registerThisPhone(c: Client, getToken: () => Promise<TokenResult> = getDeviceToken): Promise<boolean> {
  const t = await getToken();
  if (!t.ok) return false;
  try {
    await c.call('fs_crew.push.device', 'fs_crew_register_device', [t.token, Platform.OS, PUSH_APP], {});
    return true;
  } catch {
    return false;
  }
}

/** Takes this phone off the add-on's list (switch off, or signing out). Quiet. */
export async function unregisterThisPhone(c: Client): Promise<void> {
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    if (typeof t.data === 'string' && t.data) await c.call('fs_crew.push.device', 'fs_crew_unregister_device', [t.data], {});
  } catch {
    // Nothing to remove, or no signal: the add-on drops dead addresses itself.
  }
}

/** A local alert on this phone only. Proves the phone side for people who are not Odoo administrators. */
export async function showLocalTest(): Promise<{ ok: boolean; message: string }> {
  const t = await getDeviceToken();
  if (!t.ok) return { ok: false, message: t.message };
  await Notifications.scheduleNotificationAsync({ content: { title: 'Test alert', body: 'This phone can show alerts.' }, trigger: null });
  return { ok: true, message: 'Showed an alert on this phone only. Only an Odoo administrator can test the whole way through Odoo.' };
}

/** Where tapping an alert goes. The Odoo rule sends the order's name (like S00012) as `order_name`. Null means just open the app. */
export function alertRoute(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const name = (data as Record<string, unknown>).order_name;
  return typeof name === 'string' && /^[\w\-/. ]{1,40}$/.test(name.trim()) ? `/area/orders?go=${encodeURIComponent(`sale:${name.trim()}`)}` : null;
}
