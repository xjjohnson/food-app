import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStatus, setActiveAddon } from '../lib/addon';
import { salePayChange } from '../lib/deliveryPay';
import { boughtChanges } from '../lib/ingredients';
import { OdooClient } from '../lib/odoo';
import { photoChange, productImageChange, runPhoto, runProductImage } from '../lib/photos';
import { moveChange } from '../lib/places';
import { loadQueue, saveOrQueue, sendQueue } from '../lib/queue';
import { countChange } from '../lib/stock';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const DB = `${URL}|food-test`;
const ALL = ['request_ids', 'food_receive_and_bill', 'food_deliver_and_pay', 'food_apply_count', 'food_move_stock', 'food_set_photo'];
const client = (odoo: FakeOdoo, login = 'baker@example.com') => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo, features = ALL) => {
  odoo.addon = fsCrewAddon(features);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

function shop(odoo: FakeOdoo) {
  const cat = odoo.create('product.category', { name: 'Raw Material' });
  const sugar = odoo.create('product.product', { name: 'Sugar', display_name: 'Sugar', tracking: 'none', categ_id: [cat, 'Raw Material'], uom_id: [1, 'kg'] });
  const store = odoo.create('res.partner', { name: 'Costco' });
  const cash = odoo.create('account.journal', { name: 'Cash', type: 'cash' });
  return { sugar, store, cash };
}

describe('receive and bill in one call', () => {
  test('with the add-on a bought trip is the order plus one receive-and-bill step, sent once even offline and retried', async () => {
    const { odoo } = bakery();
    on(odoo);
    const s = shop(odoo);
    const c = await client(odoo);
    const changes = boughtChanges({ id: s.store, name: 'Costco' }, [{ productId: s.sugar, name: 'Sugar', qty: 5, price: 0.9, lot: '', useBy: '' }], { billing: true, journalId: s.cash, date: '2026-12-04' });
    expect(changes).toHaveLength(2);
    odoo.offline = true;
    for (const ch of changes) await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    odoo.offline = false;
    expect((await sendQueue(c, AsyncStorage, DB)).sent).toBe(2);
    expect(odoo.receivedByAddon).toEqual([{ product_id: s.sugar, qty: 5 }]);
    expect(odoo.tables['account.move']).toHaveLength(1);
    expect(odoo.tables['account.move']![0]).toMatchObject({ state: 'posted', payment_state: 'paid' });
    await saveOrQueue(c, AsyncStorage, DB, 1, changes[1]!);
    expect(odoo.tables['account.move']).toHaveLength(1);
    expect(await loadQueue(AsyncStorage)).toHaveLength(0);
  });

  test('without the add-on, or with no billing, it is the old chain', async () => {
    const { odoo } = bakery();
    const s = shop(odoo);
    const lines = [{ productId: s.sugar, name: 'Sugar', qty: 5, price: 0.9, lot: '', useBy: '' }];
    expect(boughtChanges({ id: s.store, name: 'Costco' }, lines, { billing: true, journalId: s.cash, date: '2026-12-04' })).toHaveLength(3);
    on(odoo);
    expect(boughtChanges({ id: s.store, name: 'Costco' }, lines, { billing: false, journalId: null, date: '2026-12-04' })).toHaveLength(2);
    expect(boughtChanges({ id: s.store, name: 'Costco' }, lines, { billing: false, journalId: null, date: '2026-12-04' })[1]!.step?.kind).toBe('receive');
  });
});

describe('deliver and pay, count, move and photo in one call', () => {
  test('pay on delivery invoices and pays through the add-on, and a repeat does nothing', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const sale = odoo.create('sale.order', { name: 'S1', state: 'sale' });
    const open = salePayChange(sale, 'S1', null, '', '2026-12-04');
    const paid = salePayChange(sale, 'S1', 9, 'Cash', '2026-12-04');
    expect(open.step).toMatchObject({ via: 'addon' });
    for (const ch of [open, paid, paid]) await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    expect(odoo.tables['account.move']).toHaveLength(1);
    expect(odoo.tables['account.move']![0]!.payment_state).toBe('paid');
    expect(odoo.tables['account.payment']).toHaveLength(1);
  });

  test('a stock count is applied through the add-on, still refused if stock moved', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const q = odoo.create('stock.quant', { product_id: [1, 'Sugar'], location_id: [8, 'WH/Stock'], quantity: 10 });
    const line = { quantId: q, onHand: 10, lot: '' } as never;
    const ch = countChange('Sugar', line, 8);
    expect(ch.step).toMatchObject({ via: 'addon' });
    await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    expect(odoo.tables['stock.quant']![0]!.quantity).toBe(8);
    odoo.tables['stock.quant']![0]!.quantity = 3;
    await expect(saveOrQueue(c, AsyncStorage, DB, 1, countChange('Sugar', line, 7))).rejects.toThrow(/Stock changed/);
    expect(odoo.tables['stock.quant']![0]!.quantity).toBe(3);
  });

  test('moving stock is one call with the move token as its request id', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const ch = moveChange({ placeId: 8, place: 'Pantry', productId: 4, product: 'Jelly', lotId: 6, lot: 'J-1', qty: 5 } as never, { id: 9, name: 'Market' }, 3);
    await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    expect(odoo.movedByAddon).toEqual([{ product: 4, qty: 3, from: 8, to: 9, lot: 6 }]);
    setActiveAddon(parseStatus(null));
    expect(moveChange({ placeId: 8, place: 'P', productId: 4, product: 'J', lotId: 0, lot: '', qty: 5 } as never, { id: 9, name: 'M' }, 3).step).not.toHaveProperty('via');
  });

  test('a product picture goes through the add-on; a batch photo is an attachment; a product photo stays an attachment', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo, 'justin@example.com');
    const tpl = odoo.create('product.template', { name: 'Jelly' });
    const { keepPhoto } = require('../lib/photoFiles');
    const img = productImageChange(tpl, await keepPhoto('a.jpg'), 'Jelly');
    expect(img.step).toMatchObject({ via: 'addon' });
    await runProductImage(c, img.step as never);
    expect(odoo.tables['product.template']![0]!.image_1920).toBeTruthy();
    const mo = odoo.create('mrp.production', { name: 'MO/1' });
    const batch = photoChange('mrp.production', mo, 'Batch photo', await keepPhoto('b.jpg'), 'MO/1');
    expect(batch.step).toMatchObject({ via: 'addon' });
    await runPhoto(c, batch.step as never);
    expect(odoo.tables['ir.attachment']!.filter((a) => a.res_model === 'mrp.production')).toHaveLength(1);
    expect(photoChange('product.template', tpl, 'Photo', 'file:///x.jpg', 'Jelly').step).not.toHaveProperty('via');
  });
});
