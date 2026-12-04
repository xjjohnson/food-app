import AsyncStorage from '@react-native-async-storage/async-storage';
import { setActiveAddon } from '../lib/addon';
import { loadSettings, moveToAddon, planAddonMove, runSetting, settingChange } from '../lib/appSettings';
import { OdooClient } from '../lib/odoo';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';
import { parseStatus } from '../lib/addon';

const signIn = (odoo: FakeOdoo, login = 'justin@example.com') => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo) => {
  odoo.addon = fsCrewAddon(['settings', 'request_ids']);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

describe('settings with the add-on', () => {
  test('without the add-on a setting is saved to system parameters, as before', async () => {
    const { odoo } = bakery();
    const c = await signIn(odoo);
    const ch = settingChange('pay_journals', '1,2');
    expect(ch.step).toEqual({ kind: 'setting', key: 'pay_journals', value: '1,2' });
    await runSetting(c, 'pay_journals', '1,2');
    expect((await loadSettings(c)).pay_journals).toBe('1,2');
    expect(odoo.addonSaves).toHaveLength(0);
  });

  test('with the add-on a setting goes to it, with a request id, and reads back', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await signIn(odoo);
    const ch = settingChange('pay_journals', '1,2');
    expect(ch.step).toMatchObject({ kind: 'setting', via: 'addon' });
    const step = ch.step as { key: string; value: string; via: 'addon'; requestId: string };
    await runSetting(c, step.key, step.value, step.via, step.requestId);
    await runSetting(c, step.key, step.value, step.via, step.requestId);
    expect(odoo.addonSaves).toHaveLength(1);
    expect(odoo.addonSettings.get('food.pay_journals')).toBe('1,2');
    expect((await loadSettings(c)).pay_journals).toBe('1,2');
  });

  test('a helper can save an existing setting but not make a new one; the add-on wins over the old copy', async () => {
    const { odoo } = bakery();
    on(odoo);
    odoo.addonSettings.set('food.pay_journals', '1');
    odoo.create('ir.config_parameter', { key: 'food_app.pay_journals', value: 'old' });
    odoo.create('ir.config_parameter', { key: 'food_app.only_old', value: 'x' });
    const c = await signIn(odoo, 'baker@example.com');
    await runSetting(c, 'pay_journals', '2', 'addon', 'r1');
    await expect(runSetting(c, 'brand.new', '1', 'addon', 'r2')).rejects.toThrow(/Owner/);
    const s = await loadSettings(c);
    expect(s.pay_journals).toBe('2');
    expect(s.only_old).toBe('x');
  });

  test('moving counts first, copies only what is missing, never overwrites, and is safe twice', async () => {
    const { odoo } = bakery();
    on(odoo);
    odoo.create('ir.config_parameter', { key: 'food_app.cottage.rules', value: 'rule' });
    odoo.create('ir.config_parameter', { key: 'food_app.nutrition.5', value: 'n5' });
    odoo.create('ir.config_parameter', { key: 'food_app.pay_journals', value: 'old' });
    odoo.addonSettings.set('food.pay_journals', 'new');
    const c = await signIn(odoo);
    const plan = await planAddonMove(c);
    expect(plan.toMove.map((m) => m.key).sort()).toEqual(['cottage.rules', 'nutrition.5']);
    expect(plan.already).toBe(1);
    expect(plan.toMake).toEqual([]);
    expect(odoo.addonSaves).toHaveLength(0);
    expect(await moveToAddon(c)).toEqual({ moved: 2, failed: 0 });
    expect(odoo.addonSettings.get('food.pay_journals')).toBe('new');
    expect(odoo.addonSettings.get('food.nutrition.5')).toBe('n5');
    expect(await moveToAddon(c)).toEqual({ moved: 0, failed: 0 });
    // The old copies stay.
    expect(odoo.tables['ir.config_parameter']).toHaveLength(3);
  });

  test('an empty add-on still gets the known keys made, so helpers can save them', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await signIn(odoo);
    expect((await planAddonMove(c)).toMake.sort()).toEqual(['cottage.rules', 'pay_journals']);
    await moveToAddon(c);
    expect(odoo.addonSettings.has('food.pay_journals')).toBe(true);
    const baker = await signIn(odoo, 'baker@example.com');
    await runSetting(baker, 'pay_journals', '3', 'addon', 'r3');
    expect(odoo.addonSettings.get('food.pay_journals')).toBe('3');
    await AsyncStorage.clear();
  });
});

import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

async function openSetup(odoo: FakeOdoo) {
  await AsyncStorage.clear();
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const l = { url: URL, db: 'food-test', login: 'justin@example.com' };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(l));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, l, 'test');
  await renderRouter('src/app', { initialUrl: '/management' });
  await settle();
  await fireEvent.press(screen.getByTestId('open-setup'));
  await settle();
}

describe('settings in the add-on: Management', () => {
  test('the owner sees the count, taps, and the settings are copied', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['settings', 'request_ids']);
    odoo.create('ir.config_parameter', { key: 'food_app.nutrition.5', value: 'n5' });
    await openSetup(odoo);
    expect(screen.getByTestId('addon-settings-card')).toBeTruthy();
    expect(screen.getByTestId('addon-settings-count')).toHaveTextContent(/Will copy 1 and make 2/);
    await fireEvent.press(screen.getByTestId('addon-settings-move'));
    await settle();
    expect(screen.getByTestId('addon-settings-note')).toHaveTextContent(/Copied 1/);
    expect(odoo.addonSettings.get('food.nutrition.5')).toBe('n5');
  });

  test('without the add-on the card is not there', async () => {
    const { odoo } = bakery();
    await openSetup(odoo);
    expect(screen.queryByTestId('addon-settings-card')).toBeNull();
  });
});
