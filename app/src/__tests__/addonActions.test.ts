import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStatus, setActiveAddon } from '../lib/addon';
import { salePayChange } from '../lib/deliveryPay';
import { boughtChanges } from '../lib/ingredients';
import { OdooClient } from '../lib/odoo';
import { photoChange, productImageChange } from '../lib/photos';
import { moveChange } from '../lib/places';
import { saveOrQueue } from '../lib/queue';
import { countChange } from '../lib/stock';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const DB = `${URL}|food-test`;
const client = (odoo: FakeOdoo, login = 'baker@example.com') => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
afterEach(() => setActiveAddon(parseStatus(null)));

describe('one-tap actions are not used (the add-on no longer has them)', () => {
  test('even if an add-on lists the old features, saves are the plain chains', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['request_ids', 'food_receive_and_bill', 'food_deliver_and_pay', 'food_apply_count', 'food_move_stock', 'food_set_photo']);
    setActiveAddon(parseStatus(odoo.addon));
    const lines = [{ productId: 1, name: 'Sugar', qty: 5, price: 0.9, lot: '', useBy: '' }];
    const bought = boughtChanges({ id: 2, name: 'Costco' } as never, lines, { billing: true, journalId: 3, date: '2026-12-04' });
    expect(bought.map((b) => b.step?.kind)).toContain('receive');
    expect(bought.some((b) => b.step?.kind === 'receivebill')).toBe(false);
    expect(salePayChange(1, 'S1', 3, 'Cash', '2026-12-04').step).toEqual({ kind: 'salepay', orderId: 1, date: '2026-12-04', journalId: 3 });
    expect(countChange('Sugar', { quantId: 1, onHand: 10, lot: '' } as never, 8).step).not.toHaveProperty('via');
    expect(moveChange({ productId: 1, lotId: 0, placeId: 8 } as never, { id: 9 } as never, 2).step).not.toHaveProperty('via');
    expect(photoChange('mrp.production', 1, 'Batch', 'file://x', 'MO1').step).not.toHaveProperty('via');
    expect(productImageChange(1, 'file://x', 'Sugar').step).not.toHaveProperty('via');
  });

  test('a stock count still runs as a plain count and is refused if stock moved', async () => {
    const { odoo } = bakery();
    const c = await client(odoo);
    const q = odoo.create('stock.quant', { product_id: [1, 'Sugar'], location_id: [8, 'WH/Stock'], quantity: 10 });
    const line = { quantId: q, onHand: 10, lot: '' } as never;
    await saveOrQueue(c, AsyncStorage, DB, 1, countChange('Sugar', line, 8));
    expect(odoo.tables['stock.quant']![0]!.quantity).toBe(8);
    odoo.tables['stock.quant']![0]!.quantity = 3;
    await expect(saveOrQueue(c, AsyncStorage, DB, 1, countChange('Sugar', line, 7))).rejects.toThrow(/Stock changed/);
  });
});
