import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { saveOrQueue } from '../lib/queue';
import { deviceSecrets } from '../lib/secrets';
import { loadRecentWaste, undoWasteChange, useByText } from '../lib/stock';
import { whenText } from '../screens/WastePage';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function shelf(odoo: FakeOdoo) {
  const place = odoo.create('stock.location', { name: 'Stock', complete_name: 'WH/Stock', usage: 'internal' });
  const jam = odoo.create('product.product', { name: 'Jam' });
  const old = odoo.create('stock.lot', { name: 'J-OLD', product_id: [jam, 'Jam'], expiration_date: `${isoDay(-2)} 12:00:00`, product_qty: 4 });
  const q = odoo.create('stock.quant', { product_id: [jam, 'Jam'], lot_id: [old, 'J-OLD'], location_id: [place, 'WH/Stock'], quantity: 4 });
  return { place, jam, old, q };
}
const qty = (odoo: FakeOdoo, id: number) => odoo.tables['stock.quant']!.find((x) => x.id === id)!.quantity;

test('use-by words', () => {
  expect(useByText(-2)).toBe('Expired 2 days');
  expect(useByText(-1)).toBe('Expired yesterday');
  expect(useByText(0)).toBe('Use by today');
  expect(useByText(1)).toBe('Use by tomorrow');
  expect(useByText(6)).toBe('In 6 days');
  expect(whenText('2026-12-12 10:00:00', new Date(2026, 11, 13, 12))).toBe('yesterday');
});

test('recent waste lists done scraps with reasons, and Undo puts it back once', async () => {
  const { odoo } = bakery();
  const s = shelf(odoo);
  const tag = odoo.create('stock.scrap.reason.tag', { name: 'Spoiled', sequence: 1 });
  odoo.create('stock.scrap', { product_id: [s.jam, 'Jam'], lot_id: [s.old, 'J-OLD'], scrap_qty: 2, state: 'done', scrap_reason_tag_ids: [tag], date_done: '2026-12-13 09:00:00', location_id: [s.place, 'WH/Stock'] });
  odoo.create('stock.scrap', { product_id: [s.jam, 'Jam'], scrap_qty: 1, state: 'draft', location_id: [s.place, 'WH/Stock'] });
  const c = await client(odoo);
  const [w, ...rest] = await loadRecentWaste(c);
  expect(rest).toHaveLength(0);
  expect(w).toMatchObject({ product: 'Jam', lot: 'J-OLD', qty: 2, reasons: 'Spoiled', undone: false, placeName: 'WH/Stock' });
  await saveOrQueue(c, AsyncStorage, DB, 1, undoWasteChange(w!));
  expect(qty(odoo, s.q)).toBe(6);
  expect((await loadRecentWaste(c))[0]!.undone).toBe(true);
  // A second Undo (same scrap) adds nothing.
  await saveOrQueue(c, AsyncStorage, DB, 1, undoWasteChange(w!));
  expect(qty(odoo, s.q)).toBe(6);
});

test('Waste screen: a toss-soon batch opens with all of it chosen and comes off the stock with a reason', async () => {
  await AsyncStorage.clear();
  const { odoo } = bakery();
  const s = shelf(odoo);
  const tag = odoo.create('stock.scrap.reason.tag', { name: 'Spoiled', sequence: 1 });
  odoo.addEmployee('Ivy Inventory', odoo.addUser({ login: 'inv@example.com' }).id, ['Inventory']);
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const login = { url: URL, db: 'food-test', login: 'inv@example.com' };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, login, 'test');
  const settle = async () => {
    for (let i = 0; i < 30; i++) await act(async () => undefined);
  };
  await renderRouter('src/app', { initialUrl: '/area/stock' });
  await settle();
  await fireEvent.press(screen.getByTestId('stock-waste'));
  await settle();
  expect(screen.getByText('Expired 2 days')).toBeTruthy();
  await fireEvent.press(await screen.findByTestId(`waste-soon-row-${s.old}`));
  await settle();
  expect(screen.getByTestId('waste-qty').props.value).toBe('4');
  await fireEvent.press(screen.getByTestId(`waste-reason-${tag}`));
  await fireEvent.changeText(screen.getByTestId('waste-qty'), '3');
  await fireEvent.press(screen.getByTestId('waste-save'));
  await settle();
  expect(odoo.tables['stock.scrap']![0]).toMatchObject({ lot_id: s.old, scrap_qty: 3, state: 'done', scrap_reason_tag_ids: [[6, 0, [tag]]] });
  expect(qty(odoo, s.q)).toBe(1);
});
