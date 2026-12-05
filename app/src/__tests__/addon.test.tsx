import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { APP_COMPATIBLE, hasFeature, loadAddonStatus, newRequestId, NO_ADDON, parseStatus } from '../lib/addon';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'justin@example.com' }, 'key');

describe('add-on status: logic', () => {
  test('no add-on on this Odoo counts as none and nothing breaks', async () => {
    const { odoo } = bakery();
    const s = await loadAddonStatus(await client(odoo));
    expect(s).toEqual(NO_ADDON);
    expect(hasFeature(s, 'settings')).toBe(false);
  });

  test('lists the features the add-on has, and only those', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['settings', 'food_batch_steps']);
    const s = (await loadAddonStatus(await client(odoo)))!;
    expect(s.present).toBe(true);
    expect(s.version).toBe('0.11.1');
    expect(hasFeature(s, 'settings')).toBe(true);
    expect(hasFeature(s, 'food_batch_steps')).toBe(true);
    expect(hasFeature(s, 'food_tastings')).toBe(false);
  });

  test('an add-on that needs a newer app is not used', () => {
    const s = parseStatus(fsCrewAddon(['settings'], { compatible: APP_COMPATIBLE + 1 }));
    expect(s.tooNew).toBe(true);
    expect(hasFeature(s, 'settings')).toBe(false);
  });

  test('an unreadable answer counts as no add-on; no signal keeps the last answer', async () => {
    expect(parseStatus('nope')).toEqual(NO_ADDON);
    expect(parseStatus({ addon: 'other' })).toEqual(NO_ADDON);
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon([]);
    const c = await client(odoo);
    odoo.offline = true;
    expect(await loadAddonStatus(c)).toBeNull();
  });

  test('request ids are different each time', () => {
    expect(newRequestId(1, 0.1)).not.toBe(newRequestId(1, 0.2));
    expect(newRequestId()).toMatch(/^food-/);
  });
});

async function open(odoo: FakeOdoo) {
  await AsyncStorage.clear();
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const l = { url: URL, db: 'food-test', login: 'justin@example.com' };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(l));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, l, 'live');
  await renderRouter('src/app', { initialUrl: '/developer' });
  await settle();
}

describe('add-on status: Developer screen', () => {
  test('says not installed without the add-on', async () => {
    const { odoo } = bakery();
    await open(odoo);
    expect(screen.getByTestId('addon-none')).toBeTruthy();
  });

  test('shows the version, features and what the app uses with the add-on', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['access', 'food_settings']);
    await open(odoo);
    expect(screen.getByTestId('addon-version')).toBeTruthy();
    expect(screen.getByTestId('addon-settings')).toHaveTextContent(/Yes/);
    expect(screen.getByTestId('addon-roles')).toHaveTextContent(/From the add-on and Employee tags/);
  });

  test('says helpers cannot read settings when the add-on is too old for it', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['access']);
    await open(odoo);
    expect(screen.getByTestId('addon-settings')).toHaveTextContent(/No/);
    expect(screen.getByTestId('addon-settings')).toHaveTextContent(/1\.1\.0/);
  });
});
