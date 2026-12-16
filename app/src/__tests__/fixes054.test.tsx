import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { loadAppearance, saveAppearance } from '../lib/appearance';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { loadSold } from '../lib/reports';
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

describe('more page redesign', () => {
  test('the delivery charge is left out of what sold', async () => {
    const { odoo } = bakery();
    const jelly = odoo.create('product.product', { name: 'Grape jelly', standard_price: 2 });
    const ship = odoo.create('product.product', { name: 'Delivery', standard_price: 0 });
    odoo.create('delivery.carrier', { name: 'Local delivery', product_id: [ship, 'Delivery'] });
    odoo.create('sale.report', { product_id: [jelly, 'Grape jelly'], product_uom_qty: 4, price_subtotal: 24, date: '2026-11-10 10:00:00', state: 'sale' });
    odoo.create('sale.report', { product_id: [ship, 'Delivery'], product_uom_qty: 1, price_subtotal: 5, date: '2026-11-10 10:00:00', state: 'sale' });
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    const sold = await loadSold(c, '2026-11-01', '2026-11-26');
    expect(sold.map((r) => r.name)).toEqual(['Grape jelly']);
  });

  test('the owner sees the header, quick buttons and the owner-only box; the look is kept on the phone', async () => {
    const { odoo } = bakery();
    await open(odoo, '/more', 'owner');
    expect(screen.getByTestId('more-header')).toBeTruthy();
    expect(screen.getByTestId('open-settings')).toBeTruthy();
    expect(screen.getByTestId('open-reports')).toBeTruthy();
    expect(screen.getByTestId('owner-box')).toBeTruthy();
    expect(screen.getByTestId('open-management')).toBeTruthy();
    await saveAppearance('dark');
    expect(await loadAppearance()).toBe('dark');
    await saveAppearance('phone');
    expect(await loadAppearance()).toBe('phone');
  });

  test('Management is a page of card rows that open People, Brand, alerts and the Odoo pages', async () => {
    const { odoo } = bakery();
    await open(odoo, '/management', 'owner');
    expect(screen.getByTestId('door-open-catalog')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('door-open-team'));
    await fireEvent.press(screen.getByTestId('open-people'));
    await settle();
    expect(screen.getByTestId('reload-people')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('door-open-business'));
    await fireEvent.press(screen.getByTestId('open-setup'));
    await settle();
    expect(screen.getByTestId('move-settings-card')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('door-open-business'));
    await fireEvent.press(screen.getByTestId('open-brand'));
    expect(screen.getByTestId('brand-card')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('mgmt-back'));
    await fireEvent.press(screen.getByTestId('door-open-business'));
    await fireEvent.press(screen.getByTestId('open-odoo'));
    expect(screen.getByTestId('open-developer')).toBeTruthy();
  });

  test('Settings has the Light, Dark or Phone choice', async () => {
    const { odoo } = bakery();
    await open(odoo, '/settings', 'owner');
    await fireEvent.press(screen.getByTestId('look-seg-light'));
    await settle();
    expect(await loadAppearance()).toBe('light');
  });

  test('the Online shop and Money menus still open their pages with the new card rows', async () => {
    const { odoo } = bakery();
    await open(odoo, '/shop', 'owner');
    await fireEvent.press(screen.getByTestId('shop-tabs-setup'));
    expect(screen.getByTestId('shop-carriers')).toBeTruthy();
    expect(screen.queryByTestId('shop-news')).toBeNull();
    expect(screen.queryByTestId('shop-closed')).toBeNull();
    expect(screen.queryByTestId('shop-list')).toBeNull();
    await fireEvent.press(screen.getByTestId('shop-specials'));
    await settle();
    expect(screen.getByTestId('specials-page')).toBeTruthy();
  });

  test('the Money menu lists its reports as rows', async () => {
    const { odoo } = bakery();
    await open(odoo, '/reports', 'owner');
    expect(screen.getByTestId('rep-sales')).toBeTruthy();
    expect(screen.getByTestId('report-numbers')).toBeTruthy();
    expect(screen.queryByTestId('rep-packet')).toBeNull();
    await fireEvent.press(screen.getByTestId('rep-section-money'));
    await settle();
    expect(screen.getByTestId('rep-packet')).toBeTruthy();
    expect(screen.getByTestId('money-owe')).toBeTruthy();
    expect(screen.getByTestId('money-split')).toBeTruthy();
  });

  test('Sales shows a daily line and Year shows the column chart', async () => {
    const { odoo } = bakery();
    await open(odoo, '/reports', 'owner');
    await fireEvent.press(screen.getByTestId('rep-sales'));
    await settle();
    expect(screen.getByTestId('report-daily')).toBeTruthy();
    await fireEvent.press(screen.getAllByLabelText('Back')[0]!);
    await fireEvent.press(screen.getByTestId('rep-years'));
    await settle();
    expect(screen.getByTestId('report-years')).toBeTruthy();
  });
});

describe('report tiles never open blank', () => {
  test.each(['stock', 'profit', 'years', 'even'])('%s shows something', async (id) => {
    const { odoo } = bakery();
    await open(odoo, '/reports', 'owner');
    await fireEvent.press(screen.getByTestId(`rep-${id}`));
    await settle();
    expect(screen.getByTestId(`rep-${id}-page`)).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.queryByText(/Couldn’t read/)).toBeNull();
  });

  test('More lists only what needs the owner, and Business setup shows steps', async () => {
    const { odoo } = bakery();
    odoo.create('sale.order', { name: 'S1', partner_id: [5, 'Ann'], amount_total: 12, is_abandoned_cart: true, cart_recovery_email_sent: false, write_date: '2026-12-01 10:00:00' });
    await open(odoo, '/more', 'owner');
    expect(screen.getByTestId('need-carts')).toBeTruthy();
    expect(screen.queryByTestId('need-orders')).toBeNull();
    expect(screen.queryByTestId('need-clear')).toBeNull();
    expect(screen.getByTestId('open-shop')).toBeTruthy();
    expect(screen.getByTestId('open-contacts')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('open-management'));
    await settle();
    expect(screen.getByTestId('setup-search')).toBeTruthy();
    for (const d of ['catalog', 'sell', 'shop', 'money', 'team', 'business']) expect(screen.getByTestId(`door-open-${d}`)).toBeTruthy();
  });

  test('Business setup search finds a setting and Where products sell has three places', async () => {
    const { odoo } = bakery();
    await open(odoo, '/management', 'owner');
    await fireEvent.changeText(screen.getByTestId('setup-search'), 'deliv');
    await settle();
    expect(screen.getByTestId('find-shopdeliv')).toBeTruthy();
    expect(screen.queryByTestId('door-open-catalog')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('setup-search'), 'units');
    expect(screen.getByTestId('find-units')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('setup-search'), '');
    await fireEvent.press(screen.getByTestId('door-open-sell'));
    await settle();
    expect(screen.getByTestId('website-screen')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('sell-places-pos'));
    await settle();
    expect(screen.getByTestId('sell-places-sales')).toBeTruthy();
  });

  test('the Online shop opens on Products and shows its status strip', async () => {
    const { odoo } = bakery();
    await open(odoo, '/shop', 'owner');
    expect(screen.getByTestId('shop-tabs-products')).toBeTruthy();
    expect(screen.getByTestId('website-search')).toBeTruthy();
  });

  test('Back from a page opened off a door returns to that door, then to Business setup', async () => {
    const { odoo } = bakery();
    await open(odoo, '/management', 'owner');
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-units'));
    await settle();
    await fireEvent.press(screen.getByTestId('back'));
    await settle();
    expect(screen.getByTestId('door-catalog')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('back'));
    await settle();
    expect(screen.getByTestId('setup-search')).toBeTruthy();
  });
});
