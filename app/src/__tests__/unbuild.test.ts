import { OdooClient } from '../lib/odoo';
import { alreadyUndone, loadUnbuilds, undoBatch } from '../lib/unbuild';
import { bakery, URL } from '../testing/fakeOdoo';

async function setup(state = 'done') {
  const f = bakery();
  const batch = f.odoo.create('mrp.production', { name: 'WH/MO/00007', state, product_id: [5, 'Cookies'], product_uom_id: [1, 'Units'], bom_id: [1, 'Cookies'], qty_produced: 46, product_qty: 48, lot_producing_ids: [3] });
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.baker.login }, 'key');
  return { ...f, c, batch };
}

describe('undo a finished batch', () => {
  test('makes one Odoo unbuild for what was really made, with its batch number, and validates it', async () => {
    const { odoo, c, batch } = await setup();
    await undoBatch(c, batch);
    const [u] = odoo.tables['mrp.unbuild']!;
    expect(u).toMatchObject({ mo_id: batch, product_id: 5, product_qty: 46, lot_id: 3, bom_id: 1, state: 'done' });
    expect(alreadyUndone(await loadUnbuilds(c, batch))).toBe(true);
  });

  test('a second undo is refused, and nothing more is made', async () => {
    const { odoo, c, batch } = await setup();
    await undoBatch(c, batch);
    await expect(undoBatch(c, batch)).rejects.toThrow(/already undone/);
    expect(odoo.tables['mrp.unbuild']).toHaveLength(1);
  });

  test('only a finished batch can be undone', async () => {
    const { c, batch } = await setup('confirmed');
    await expect(undoBatch(c, batch)).rejects.toThrow(/finished/);
  });

  test('when Odoo says there is not enough stock, it says so plainly and leaves nothing behind', async () => {
    const { odoo, c, batch } = await setup();
    odoo.unbuildShort = true;
    await expect(undoBatch(c, batch)).rejects.toThrow(/not enough of this in stock/);
    expect(odoo.tables['mrp.unbuild']).toHaveLength(0);
  });
});
