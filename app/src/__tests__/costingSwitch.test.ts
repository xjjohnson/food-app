import { OdooClient } from '../lib/odoo';
import { loadCosting, notAverage, setAverageCost } from '../lib/costing';
import { bakery, URL } from '../testing/fakeOdoo';

describe('switch categories to Average cost', () => {
  test('lists only categories not on Average cost, and switches just those on the owner tap', async () => {
    const f = bakery();
    f.odoo.tables['product.category'] = [
      { id: 1, name: 'Jams', complete_name: 'All / Jams', property_cost_method: 'standard', property_valuation: 'periodic' },
      { id: 2, name: 'Raw', complete_name: 'Raw Material', property_cost_method: 'average', property_valuation: 'periodic' },
    ];
    const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key');
    const todo = notAverage(await loadCosting(c));
    expect(todo.map((t) => t.id)).toEqual([1]);
    await setAverageCost(c, todo.map((t) => t.id));
    expect(notAverage(await loadCosting(c))).toEqual([]);
    expect(f.odoo.tables['product.category']!.every((r) => r.property_cost_method === 'average')).toBe(true);
  });
});
