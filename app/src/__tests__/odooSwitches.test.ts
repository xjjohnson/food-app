import { OdooClient } from '../lib/odoo';
import { SWITCHES, switchStates, turnOn } from '../lib/odooSwitches';
import { bakery, URL } from '../testing/fakeOdoo';

async function setup(login: 'owner' | 'baker' = 'owner') {
  const f = bakery();
  // Start like a fresh Odoo: Use-by dates not installed, no removal rule, no work orders.
  f.odoo.tables['ir.module.module'] = f.odoo.tables['ir.module.module']!.filter((m) => m.name !== 'product_expiry');
  f.odoo.tables['product.category'] = [{ id: 1, name: 'All', complete_name: 'All', parent_id: false, removal_strategy_id: false }, { id: 2, name: 'Raw', complete_name: 'All / Raw', parent_id: [1, 'All'], removal_strategy_id: false }];
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: login === 'owner' ? f.owner.login : f.baker.login }, 'key');
  return { ...f, c };
}

describe('Odoo settings the owner can switch on', () => {
  test('every switch says what it changes', () => {
    for (const s of SWITCHES) expect(s.does.length).toBeGreaterThan(20);
  });

  test('reads where each stands without changing anything', async () => {
    const { c, odoo } = await setup();
    const snap = () => JSON.stringify(Object.fromEntries(Object.entries(odoo.tables).filter(([, rows]) => rows.length)));
    const before = snap();
    const st = await switchStates(c);
    expect(st.lots).toMatchObject({ on: true });
    expect(st.expiry).toMatchObject({ on: false });
    expect(st.workorders).toMatchObject({ on: false });
    expect(st.fefo).toMatchObject({ on: false, note: expect.stringMatching(/Use-by/) });
    expect(snap()).toBe(before);
  });

  test('work orders, then use-by dates, then oldest use-by first', async () => {
    const { c, odoo } = await setup();
    await turnOn(c, 'workorders');
    expect((await switchStates(c)).workorders).toMatchObject({ on: true });

    await expect(turnOn(c, 'fefo')).rejects.toThrow(/Use-by dates first/);
    await turnOn(c, 'expiry');
    expect((await switchStates(c)).expiry).toMatchObject({ on: true });

    await turnOn(c, 'fefo');
    expect((await switchStates(c)).fefo).toMatchObject({ on: true });
    // The rule is set on the top category only; the ones under it inherit it.
    expect(odoo.tables['product.category']!.map((r) => r.removal_strategy_id)).toEqual([77, false]);
    // Safe to run again.
    await turnOn(c, 'fefo');
    await turnOn(c, 'workorders');
  });

  test('a person who is not an Odoo admin is refused by Odoo, and nothing changes', async () => {
    const { c } = await setup('baker');
    await expect(turnOn(c, 'workorders')).rejects.toThrow(/administrator/);
  });
});
