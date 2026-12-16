import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { loadAbandoned, loadProviders, loadPublicCategories, loadRibbons, loadWebsiteId, cartReminder } from '../lib/shop';
import { deviceSecrets } from '../lib/secrets';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

async function open(odoo: FakeOdoo, url: string, role: string) {
  await AsyncStorage.clear();
  odoo.addEmployee('Tester', odoo.addUser({ login: 'role@example.com' }).id, [role]);
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const login = { url: URL, db: 'food-test', login: 'role@example.com' };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, login, 'test');
  await renderRouter('src/app', { initialUrl: url });
  await settle();
}

describe('online shop section', () => {
  test('the owner sees every shop row; others are turned away', async () => {
    const { odoo } = bakery();
    await open(odoo, '/shop', 'owner');
    await fireEvent.press(screen.getByTestId('shop-tabs-orders'));
    for (const id of ['orders', 'carts']) expect(screen.getByTestId(`shop-${id}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('shop-tabs-setup'));
    for (const id of ['categories', 'labels', 'settings', 'specials', 'carriers', 'pay', 'checkout', 'info']) expect(screen.getByTestId(`shop-${id}`)).toBeTruthy();
  });

  test('a baker does not get the owner rows', async () => {
    const { odoo } = bakery();
    await open(odoo, '/shop', 'baker');
    expect(screen.queryByTestId('shop-tabs')).toBeNull();
    expect(screen.queryByTestId('shop-pay')).toBeNull();
  });

  test('shop settings save only what changed on the website record', async () => {
    const { odoo } = bakery();
    odoo.create('website', { name: 'Shop', shop_ppg: 20, shop_ppr: 4 });
    await open(odoo, '/shop', 'owner');
    await fireEvent.press(screen.getByTestId('shop-tabs-setup'));
    await fireEvent.press(screen.getByTestId('shop-settings'));
    await settle();
    await fireEvent.changeText(screen.getByTestId('f-shop_ppg'), '12');
    await fireEvent.press(screen.getByTestId('save-form'));
    await settle();
    expect(odoo.tables['website']![0]).toMatchObject({ name: 'Shop', shop_ppg: 12, shop_ppr: 4 });
  });

  test('lists read categories, labels, offline ways to pay and carts left behind', async () => {
    const { odoo } = bakery();
    const top = odoo.create('product.public.category', { name: 'Jams', sequence: 1 });
    odoo.create('product.public.category', { name: 'Freezer', parent_id: [top, 'Jams'], sequence: 2 });
    odoo.create('product.ribbon', { name: 'New!', position: 'left', bg_color: '#2a9d4a', assign: 'new' });
    odoo.create('payment.provider', { name: 'Cash on Delivery', code: 'custom', state: 'enabled', is_published: true });
    odoo.create('payment.provider', { name: 'Stripe', code: 'stripe', state: 'disabled' });
    odoo.create('website', { name: 'Shop' });
    odoo.create('sale.order', { name: 'S1', partner_id: [5, 'Ann'], amount_total: 12, is_abandoned_cart: true, cart_recovery_email_sent: false, write_date: '2026-12-01 10:00:00' });
    odoo.create('sale.order', { name: 'S2', partner_id: [6, 'Bo'], amount_total: 9, is_abandoned_cart: false });
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    expect((await loadPublicCategories(c)).map((r) => `${r.name}:${r.detail}`)).toEqual(['Jams:Top level', 'Freezer:Inside Jams']);
    expect((await loadRibbons(c))[0]?.detail).toBe('Left · #2a9d4a · new');
    expect((await loadProviders(c)).map((p) => p.name)).toEqual(['Cash on Delivery']);
    expect((await loadAbandoned(c)).map((r) => r.name)).toEqual(['S1']);
    expect(await loadWebsiteId(c)).toBeGreaterThan(0);
    expect(cartReminder(7, 'S1')).toMatchObject({ model: 'sale.order', method: 'action_recovery_email_send', args: [[7]] });
  });

  test('Left in cart asks first, then sends the reminder once', async () => {
    const { odoo } = bakery();
    const o = odoo.create('sale.order', { name: 'S1', partner_id: [5, 'Ann'], amount_total: 12, is_abandoned_cart: true, cart_recovery_email_sent: false, write_date: '2026-12-01 10:00:00' });
    await open(odoo, '/shop', 'owner');
    await fireEvent.press(screen.getByTestId('shop-tabs-orders'));
    await fireEvent.press(screen.getByTestId('shop-carts'));
    await settle();
    await fireEvent.press(screen.getByTestId(`cart-${o}`));
    await settle();
    expect(screen.getByTestId('cart-ask')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cart-cancel'));
    await settle();
    expect(odoo.mailsSent.length).toBe(0);
    await fireEvent.press(screen.getByTestId(`cart-${o}`));
    await settle();
    await fireEvent.press(screen.getByTestId('cart-send'));
    await settle();
    expect(odoo.mailsSent).toEqual([{ model: 'sale.order', ids: [o] }]);
  });
});
