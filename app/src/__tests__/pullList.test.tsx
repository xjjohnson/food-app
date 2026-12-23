import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { ymd } from '../lib/dates';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, toOdooTime } from '../lib/odoo';
import { PullData, pullRows, toggleRow } from '../lib/pullList';
import { deviceSecrets } from '../lib/secrets';
import { bakery, URL } from '../testing/fakeOdoo';

const data: PullData = {
  orders: [{ id: 1, pickup: false, later: false }, { id: 2, pickup: true, later: true }],
  lines: [
    { orderId: 1, productId: 10, name: 'Peach Jam', qty: 2 },
    { orderId: 2, productId: 10, name: 'Peach Jam', qty: 3 },
    { orderId: 2, productId: 11, name: 'Fig Jam', qty: 1 },
  ],
  shelf: { 10: 4 },
};
const none = new Set<string>();

test('products are added up across orders, for the orders picked', () => {
  expect(pullRows(data, 'all', none).map((r) => [r.name, r.qty, r.orders, r.onShelf])).toEqual([['Fig Jam', 1, 1, null], ['Peach Jam', 5, 2, 4]]);
  expect(pullRows(data, 'due', none).map((r) => [r.name, r.qty])).toEqual([['Peach Jam', 2]]);
  expect(pullRows(data, 'pickup', none).map((r) => [r.name, r.qty])).toEqual([['Fig Jam', 1], ['Peach Jam', 3]]);
});

test('a tick covers those orders only, so a new order for the same jar still shows', () => {
  const ticks = toggleRow(data, new Set(['99:10']), pullRows(data, 'due', none)[0]!);
  expect([...ticks]).toEqual(['1:10']);
  expect(pullRows(data, 'due', ticks)[0]).toMatchObject({ done: true });
  const peach = pullRows(data, 'all', ticks)[1]!;
  expect(peach).toMatchObject({ done: false, pulled: 2, qty: 5 });
  const all = toggleRow(data, ticks, peach);
  expect(pullRows(data, 'all', all)[1]).toMatchObject({ done: true });
  expect([...toggleRow(data, all, pullRows(data, 'all', all)[1]!)]).toEqual([]);
});

describe('on screen', () => {
  const settle = async () => {
    for (let i = 0; i < 40; i++) await act(async () => undefined);
  };
  const open = async (url: string) => {
    await AsyncStorage.clear();
    const { odoo, owner } = bakery();
    const jam = odoo.create('product.product', { name: 'Jam', qty_available: 4, is_storable: true });
    for (const [n, qty] of [[1, 2], [2, 3]] as const) {
      const sale = odoo.create('sale.order', { name: `S${n}`, state: 'sale', partner_id: [5, 'Anna'] });
      const p = odoo.create('stock.picking', { name: `WH/OUT/${n}`, picking_type_code: 'outgoing', state: 'assigned', origin: `S${n}`, partner_id: [5, 'Anna'], scheduled_date: toOdooTime(Date.now()), sale_id: [sale, `S${n}`] });
      odoo.create('stock.move', { picking_id: [p, `WH/OUT/${n}`], product_id: [jam, 'Jam'], product_uom_qty: qty, state: 'assigned' });
    }
    odoo.create('sale.order', { name: 'S9', state: 'draft', partner_id: [5, 'Quinn'], date_order: `${ymd()} 12:00:00`, amount_total: 5 });
    globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
    const login = { url: URL, db: 'food-test', login: owner.login };
    await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
    await deviceSecrets().set('odoo.secret', 'key');
    await setDbKind(AsyncStorage, login, 'test');
    await renderRouter('src/app', { initialUrl: url });
    await settle();
    return { odoo, jam };
  };

  test('Sell opens the pull list; it warns when the orders together need more than the shelf has, and keeps ticks', async () => {
    const { odoo, jam } = await open('/');
    await fireEvent.press(screen.getByTestId('tab-sell'));
    await settle();
    await fireEvent.press(await screen.findByTestId('board-pull'));
    await settle();
    expect(screen.getByTestId(`pull-${jam}`)).toHaveTextContent(/Only 4 on the shelf, 1 short/);
    await fireEvent.press(screen.getByTestId(`pull-${jam}`));
    await settle();
    expect(screen.getByTestId(`pull-${jam}`).props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByTestId('pull-pack'));
    await settle();
    await act(async () => router.push('/area/orders?go=pull'));
    await settle();
    expect(screen.getByTestId(`pull-${jam}`).props.accessibilityState.checked).toBe(true);
    // Nothing about ticking goes to Odoo.
    expect(odoo.calls.filter((c) => ['create', 'write', 'button_validate'].includes(c.method))).toEqual([]);
  });

  test('Quotes and orders opens on the list', async () => {
    await open('/area/sell');
    expect(screen.queryByTestId('sell-list')).toBeNull();
    expect(screen.getByText('Quinn')).toBeTruthy();
  });

  test('an order with no quantity above zero cannot be confirmed', async () => {
    const { odoo } = await open('/area/sell');
    const q = odoo.tables['sale.order']!.find((o) => o.name === 'S9')!.id as number;
    odoo.create('sale.order.line', { order_id: q, product_uom_qty: 0 });
    await fireEvent.press(screen.getByTestId(`quote-${q}`));
    await settle();
    await fireEvent.press(screen.getByText('Send'));
    await settle();
    expect(screen.getByText(/Add a line with a quantity above zero/)).toBeTruthy();
    expect(screen.getByTestId('quote-confirm').props.accessibilityState?.disabled).toBe(true);
  });
});
