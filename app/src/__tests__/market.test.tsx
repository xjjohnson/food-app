import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import { setDbKind } from '../lib/dbSwitch';
import { loadMarket, posUrl } from '../lib/market';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { bakery, URL } from '../testing/fakeOdoo';

describe('market', () => {
  test('reads registers and payment methods, and builds the selling-screen address', async () => {
    const { odoo } = bakery();
    odoo.create('pos.config', { name: 'Farmers market' });
    for (const n of ['Cash', 'Cash App', 'Venmo']) odoo.create('pos.payment.method', { name: n });
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    const info = await loadMarket(c);
    expect(info.registers.map((r) => r.name)).toEqual(['Farmers market']);
    expect(info.payments.sort()).toEqual(['Cash', 'Cash App', 'Venmo']);
    expect(posUrl('https://x.example.com/', 3)).toBe('https://x.example.com/pos/ui/3?config_id=3');
    // Reading only: nothing was written.
    expect(odoo.calls.every((x) => x.method === 'search_read' || x.model === 'res.users' || x.model === 'ir.model' || x.method === 'read')).toBe(true);
  });

  test('a seller opens the register from the Market screen', async () => {
    await AsyncStorage.clear();
    const { odoo } = bakery();
    const reg = odoo.create('pos.config', { name: 'Farmers market' });
    odoo.addEmployee('Sam Seller', odoo.addUser({ login: 'sell@example.com' }).id, ['Sales']);
    globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
    const login = { url: URL, db: 'food-test', login: 'sell@example.com' };
    await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
    await deviceSecrets().set('odoo.secret', 'key');
    await setDbKind(AsyncStorage, login, 'test');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    const settle = async () => {
      for (let i = 0; i < 30; i++) await act(async () => undefined);
    };
    await renderRouter('src/app', { initialUrl: '/area/market' });
    await settle();
    await fireEvent.press(screen.getByTestId(`open-pos-${reg}`));
    expect(open).toHaveBeenCalledWith(`${URL}/pos/ui/${reg}?config_id=${reg}`); // not Android in tests: browser path
    // One page: get-ready and close-up jobs are all there; cash drawer and price sheet are not.
    expect(screen.getByTestId('market-take')).toBeTruthy();
    expect(screen.getByTestId('market-checkin')).toBeTruthy();
    expect(screen.getByTestId('market-results')).toBeTruthy();
    expect(screen.queryByTestId('market-part')).toBeNull();
    expect(screen.queryByTestId('market-drawer')).toBeNull();
    expect(screen.queryByTestId('market-price')).toBeNull();
  });

  test('market day pages say which event the lists go on, or make one in a tap', async () => {
    await AsyncStorage.clear();
    const { odoo } = bakery();
    odoo.create('pos.config', { name: 'Farmers market' });
    odoo.addEmployee('Sam Seller', odoo.addUser({ login: 'sell@example.com' }).id, ['Sales']);
    globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
    const login = { url: URL, db: 'food-test', login: 'sell@example.com' };
    await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
    await deviceSecrets().set('odoo.secret', 'key');
    await setDbKind(AsyncStorage, login, 'test');
    const settle = async () => {
      for (let i = 0; i < 30; i++) await act(async () => undefined);
    };
    await renderRouter('src/app', { initialUrl: '/area/market' });
    await settle();
    await fireEvent.press(screen.getByTestId('market-totals'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('event-missing')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('event-make'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('event-found')).toBeTruthy());
    const made = odoo.tables['event.event']!;
    expect(made).toHaveLength(1);
    expect(String(made[0]!.name)).toMatch(/^Market day, \d{4}-\d{2}-\d{2}$/);
  });
});

describe('openRegister on Android', () => {
  test('sends a browsable VIEW intent, and falls back to the browser if that fails', async () => {
    const { openRegister } = require('../lib/market');
    const launcher = require('expo-intent-launcher');
    const spy = jest.spyOn(launcher, 'startActivityAsync').mockResolvedValue({} as never);
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
    open.mockClear();
    await openRegister('https://x.test/pos/ui?config_id=1', 'android');
    expect(spy).toHaveBeenCalledWith('android.intent.action.VIEW', expect.objectContaining({ data: 'https://x.test/pos/ui?config_id=1', category: 'android.intent.category.BROWSABLE' }));
    expect(open).not.toHaveBeenCalled();
    expect(((spy.mock.calls[0] as any)[1].flags as number) & 0x400).toBe(0x400);
    spy.mockRejectedValue(new Error('none'));
    await openRegister('https://x.test/pos/ui?config_id=1', 'android');
    expect(open).toHaveBeenCalledWith('https://x.test/pos/ui?config_id=1');
  });
});
