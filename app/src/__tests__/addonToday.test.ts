import { parseStatus, setActiveAddon } from '../lib/addon';
import { OdooClient } from '../lib/odoo';
import { NO_ROLES } from '../lib/roles';
import { loadToday } from '../lib/today';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
afterEach(() => setActiveAddon(parseStatus(null)));

function fill(odoo: FakeOdoo) {
  odoo.create('mrp.production', { name: 'MO/1', state: 'confirmed' });
  odoo.create('mrp.production', { name: 'MO/2', state: 'progress' });
  odoo.create('mrp.production', { name: 'MO/3', state: 'done' });
  odoo.create('account.move', { name: 'INV/1', move_type: 'out_invoice', state: 'posted', payment_state: 'not_paid' });
  odoo.create('account.move', { name: 'INV/2', move_type: 'out_invoice', state: 'posted', payment_state: 'paid' });
}
const roles = { ...NO_ROLES, production: true, sales: true };
const get = (items: Awaited<ReturnType<typeof loadToday>>, id: string) => items.find((i) => i.id === id)?.count;

describe('Today counts with the add-on', () => {
  test('the same counts either way; with the add-on one call gives the batch and invoice counts', async () => {
    const { odoo } = bakery();
    fill(odoo);
    const plain = await loadToday(await client(odoo), roles);
    expect([get(plain, 'batches'), get(plain, 'owed')]).toEqual([2, 1]);
    expect(odoo.addonCalls).toHaveLength(0);
    odoo.addon = fsCrewAddon(['food_badge_counts']);
    setActiveAddon(parseStatus(odoo.addon));
    const mid = odoo.calls.length;
    const withAddon = await loadToday(await client(odoo), roles);
    expect([get(withAddon, 'batches'), get(withAddon, 'owed')]).toEqual([2, 1]);
    expect(odoo.addonCalls.filter((x) => x.method === 'food_badge_counts')).toHaveLength(1);
    expect(odoo.calls.slice(mid).some((x) => x.model === 'mrp.production' && x.method === 'search_count')).toBe(false);
  });

  test('if the add-on call fails the usual counts are used', async () => {
    const { odoo } = bakery();
    fill(odoo);
    odoo.addon = fsCrewAddon(['food_badge_counts']);
    odoo.refuse['fs_crew.food.reports.food_badge_counts'] = 'Odoo said no';
    setActiveAddon(parseStatus(odoo.addon));
    const items = await loadToday(await client(odoo), roles);
    expect([get(items, 'batches'), get(items, 'owed')]).toEqual([2, 1]);
  });
});
