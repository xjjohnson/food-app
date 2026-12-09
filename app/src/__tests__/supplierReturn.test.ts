import { checkInChanges } from '../lib/ingredients';
import { OdooClient } from '../lib/odoo';
import { loadReturnable, returnToSupplier } from '../lib/supplierReturn';
import { bakery, URL } from '../testing/fakeOdoo';

async function setup() {
  const f = bakery();
  const flour = f.odoo.create('product.product', { name: 'Flour' });
  const sugar = f.odoo.create('product.product', { name: 'Sugar' });
  const pick = f.odoo.create('stock.picking', { name: 'WH/IN/1', state: 'done', picking_type_code: 'incoming' });
  const open = f.odoo.create('stock.picking', { name: 'WH/IN/2', state: 'assigned', picking_type_code: 'incoming' });
  const m1 = f.odoo.create('stock.move', { picking_id: pick, product_id: [flour, 'Flour'], quantity: 10, state: 'done' });
  const m2 = f.odoo.create('stock.move', { picking_id: pick, product_id: [sugar, 'Sugar'], quantity: 4, state: 'done' });
  f.odoo.create('stock.move', { picking_id: open, product_id: [sugar, 'Sugar'], quantity: 0, state: 'assigned' });
  const po = f.odoo.create('purchase.order', { name: 'P00001', state: 'purchase', picking_ids: [pick, open] });
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key');
  return { ...f, c, po, pick, m1, m2 };
}

describe('send goods back to a supplier', () => {
  test('lists what came on the finished deliveries only', async () => {
    const { c, po, pick } = await setup();
    const rows = await loadReturnable(c, po);
    expect(rows.map((r) => [r.pickingId, r.name, r.qty])).toEqual([[pick, 'Flour', 10], [pick, 'Sugar', 4]]);
  });

  test('returns only the chosen amount through the Return wizard, and validates the return', async () => {
    const { odoo, c, pick, m1 } = await setup();
    await returnToSupplier(c, pick, [{ moveId: m1, qty: 3 }]);
    expect(odoo.returned).toHaveLength(1);
    expect(odoo.returned[0]).toMatchObject({ from: pick, lines: [{ move: m1, qty: 3 }] });
    const ret = odoo.tables['stock.picking']!.find((p) => p.id === odoo.returned[0]!.pickingId)!;
    expect(ret.state).toBe('done');
  });

  test('nothing typed means nothing is sent', async () => {
    const { odoo, c, pick, m1 } = await setup();
    await expect(returnToSupplier(c, pick, [{ moveId: m1, qty: 0 }])).rejects.toThrow(/how many/);
    expect(odoo.returned).toHaveLength(0);
  });
});

describe('a delivery that is short', () => {
  const receipt = { id: 5, name: 'WH/IN/9', origin: 'P1', supplier: 'Mill' };
  const arrived = [{ line: { moveId: 1, productId: 2, name: 'Flour', ordered: 10, tracked: false, from: 1, to: 2, orderLineId: null, price: null }, qty: 6, lot: '', useBy: '' }];
  const ctxOf = (changes: ReturnType<typeof checkInChanges>) => (changes[changes.length - 1]!.kwargs as { context: Record<string, unknown> }).context;

  test('by default Odoo keeps the rest waiting as a new delivery', () => {
    expect(ctxOf(checkInChanges(receipt, arrived))).toEqual({ skip_backorder: true, skip_sms: true, skip_immediate: true });
  });

  test('"don’t wait for the rest" tells Odoo not to make that new delivery', () => {
    expect(ctxOf(checkInChanges(receipt, arrived, true))).toMatchObject({ skip_backorder: true, picking_ids_not_to_backorder: [5] });
  });
});
