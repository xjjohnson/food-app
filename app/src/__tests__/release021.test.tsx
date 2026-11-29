import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadSettings, moveFromContact, movedFromContact, parseSettings, runSetting, settingChange, writeSettings } from '../lib/appSettings';
import { OdooClient } from '../lib/odoo';
import { moveChange, placesOn, runMove } from '../lib/places';
import { loadQueue, saveOrQueue, sendQueue } from '../lib/queue';
import { countChange, loadCountLines, loadWasteReasons, wasteChange } from '../lib/stock';
import { loadToday } from '../lib/today';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');

function shelf(odoo: FakeOdoo) {
  const jelly = odoo.create('product.product', { name: 'Grape jelly', display_name: 'Grape jelly' });
  const lot = odoo.create('stock.lot', { name: 'J-1', product_id: [jelly, 'Grape jelly'], product_qty: 6, expiration_date: '2026-12-01 00:00:00' });
  const q = odoo.create('stock.quant', { product_id: [jelly, 'Grape jelly'], lot_id: [lot, 'J-1'], location_id: [8, 'WH/Stock'], quantity: 6 });
  return { jelly, lot, q };
}

describe('settings kept in Odoo', () => {
  test('old contact lines parse and write back', () => {
    expect(parseSettings('<p>useByDays=10</p><p>unit.5=cup|120|g</p>')).toEqual({ useByDays: '10', 'unit.5': 'cup|120|g' });
    expect(writeSettings({ a: '1' })).toBe('<p>a=1</p>');
  });

  test('saving makes one system setting per key, offline or not, and an empty value removes it', async () => {
    const { odoo } = bakery();
    const c = await client(odoo);
    odoo.offline = true;
    expect((await saveOrQueue(c, AsyncStorage, DB, 1, settingChange('unit.5', 'cup|100|g'))).status).toBe('queued');
    odoo.offline = false;
    await sendQueue(c, AsyncStorage, DB);
    await saveOrQueue(c, AsyncStorage, DB, 1, settingChange('unit.5', 'cup|120|g'));
    await saveOrQueue(c, AsyncStorage, DB, 1, settingChange('route.2026-12-01', 'stops'));
    expect(odoo.tables['ir.config_parameter']!.filter((p) => p.key === 'food_app.unit.5')).toHaveLength(1);
    expect(odoo.tables['res.partner']!.filter((p) => p.name === 'Food app settings')).toHaveLength(0);
    expect(await loadSettings(c)).toEqual({ 'unit.5': 'cup|120|g', 'route.2026-12-01': 'stops' });
    await saveOrQueue(c, AsyncStorage, DB, 1, settingChange('route.2026-12-01', ''));
    expect(await loadSettings(c)).toEqual({ 'unit.5': 'cup|120|g' });
  });

  test('until moved, the old contact is read; the move copies it once and leaves existing lines alone', async () => {
    const { odoo } = bakery();
    odoo.create('res.partner', { name: 'Food app settings', comment: '<p>unit.5=cup|120|g</p><p>unit.6=cup|200|g</p>' });
    const c = await client(odoo);
    expect(await loadSettings(c)).toEqual({ 'unit.5': 'cup|120|g', 'unit.6': 'cup|200|g' });
    expect(await movedFromContact(c)).toBe(false);
    await runSetting(c, 'unit.6', 'cup|210|g');
    expect(await moveFromContact(c)).toBe(1);
    expect(await moveFromContact(c)).toBe(0);
    expect(await movedFromContact(c)).toBe(true);
    // The contact is no longer read, so deleting it loses nothing.
    odoo.tables['res.partner'] = odoo.tables['res.partner']!.filter((p) => p.name !== 'Food app settings');
    expect(await loadSettings(c)).toEqual({ 'unit.5': 'cup|120|g', 'unit.6': 'cup|210|g' });
  });

  test('Today flags batches by Odoo’s own alert date or an expiration that has passed', async () => {
    const { odoo } = bakery();
    const s = shelf(odoo);
    const c = await client(odoo);
    const lot = odoo.tables['stock.lot']!.find((l) => l.id === s.lot)!;
    const day = (n: number) => `${new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)} 00:00:00`;
    const owner = { owner: true, production: false, inventory: false, sales: false, shipping: false };
    const count = async () => (await loadToday(c, owner)).find((t) => t.id === 'expiring')!.count;
    lot.expiration_date = day(25);
    lot.alert_date = day(10);
    expect(await count()).toBe(0);
    lot.alert_date = day(-1);
    expect(await count()).toBe(1);
    lot.alert_date = false;
    lot.expiration_date = day(-2);
    expect(await count()).toBe(1);
  });
});

describe('stock count with a safety check', () => {
  test('applies when stock is as seen, and stops with a plain reason when it moved meanwhile', async () => {
    const { odoo } = bakery();
    const s = shelf(odoo);
    const c = await client(odoo);
    const line = (await loadCountLines(c, s.jelly))[0]!;
    // Someone sold 2 while this phone had no signal.
    odoo.tables['stock.quant']!.find((q) => q.id === s.q)!.quantity = 4;
    odoo.offline = true;
    await saveOrQueue(c, AsyncStorage, DB, 1, countChange('Grape jelly', line, 5));
    odoo.offline = false;
    const r = await sendQueue(c, AsyncStorage, DB);
    expect(r.sent).toBe(0);
    expect(r.stuck?.error).toMatch(/Stock changed since you counted: you saw 6, Odoo now has 4/);
    expect(odoo.tables['stock.quant']!.find((q) => q.id === s.q)!.quantity).toBe(4);
    expect(await loadQueue(AsyncStorage)).toHaveLength(1);
  });
});

describe('waste and spoilage', () => {
  test('takes the batch quantity off the stock with a reason, once', async () => {
    const { odoo } = bakery();
    const s = shelf(odoo);
    odoo.create('stock.scrap.reason.tag', { name: 'Dropped', sequence: 1 });
    const c = await client(odoo);
    const reasons = await loadWasteReasons(c);
    expect(reasons.map((r) => r.name)).toEqual(['Dropped']);
    await saveOrQueue(c, AsyncStorage, DB, 1, wasteChange('Grape jelly', s.jelly, s.lot, 2, [reasons[0]!.id]));
    expect(odoo.tables['stock.scrap']![0]).toMatchObject({ product_id: s.jelly, lot_id: s.lot, scrap_qty: 2, state: 'done', scrap_reason_tag_ids: [[6, 0, [reasons[0]!.id]]] });
  });
});

describe('places', () => {
  test('knows whether Storage Locations is on, and a move makes, reserves and validates one transfer', async () => {
    const { odoo } = bakery();
    odoo.users.find((u) => u.login === 'baker@example.com')!.groups.push('stock.group_stock_multi_locations');
    expect(await placesOn(await client(odoo))).toBe(true);
    const calls: string[] = [];
    const picking = { id: 9, state: 'draft' as string, found: false };
    const stub = {
      call: async (model: string, method: string, args: unknown[]) => {
        calls.push(`${model}.${method}`);
        if (model === 'stock.picking' && method === 'search_read') return picking.found ? [{ id: 9, state: picking.state }] : [];
        if (model === 'stock.picking.type') return [{ id: 3 }];
        if (model === 'stock.picking' && method === 'create') {
          picking.found = true;
          return 9;
        }
        if (model === 'stock.move') return [{ move_line_ids: [77] }];
        if (model === 'stock.picking' && method === 'button_validate') picking.state = 'done';
        void args;
        return true;
      },
    };
    const ch = moveChange({ placeId: 1, place: 'Pantry', productId: 5, product: 'Flour', lotId: 4, lot: 'F1', qty: 10 }, { id: 2, name: 'Freezer' }, 3);
    const step = ch.step as Extract<NonNullable<typeof ch.step>, { kind: 'move' }>;
    await runMove(stub, step);
    expect(calls).toEqual(['stock.picking.search_read', 'stock.picking.type.search_read', 'stock.picking.create', 'stock.picking.action_confirm', 'stock.picking.action_assign', 'stock.move.search_read', 'stock.move.line.write', 'stock.picking.button_validate']);
    calls.length = 0;
    await runMove(stub, step);
    expect(calls).toEqual(['stock.picking.search_read']);
  });
});
