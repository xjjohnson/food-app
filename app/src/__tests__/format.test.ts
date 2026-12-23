import { buildBadges } from '../lib/badges';
import { cash, niceDay } from '../lib/format';
import { OdooClient } from '../lib/odoo';
import { loadShoppingList } from '../lib/plan';
import { bakery, URL } from '../testing/fakeOdoo';

const signIn = async () => {
  const f = bakery();
  return { ...f, c: await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key') };
};

test('dates read like a person writes them', () => {
  const now = new Date(2026, 11, 22);
  expect(niceDay('2026-12-09', now)).toBe('Dec 9');
  expect(niceDay('2027-01-31', now)).toBe('Jan 31, 2027');
  expect(niceDay('', now)).toBe('');
  expect(niceDay('No date', now)).toBe('No date');
});

test('money has the sign, commas and two places', () => {
  expect(cash(2912.72)).toBe('$2,912.72');
  expect(cash(1234567)).toBe('$1,234,567.00');
  expect(cash(-3)).toBe('-$3.00');
  expect(cash(-0.001)).toBe('$0.00');
});

test('reads ask Odoo for names without the code; saves never do', async () => {
  const { odoo, c } = await signIn();
  await c.call('product.product', 'search_read', [[]], { fields: ['display_name'], context: { active_test: false } });
  expect(odoo.calls.at(-1)!.kwargs.context).toEqual({ display_default_code: false, active_test: false });
  await c.call('res.partner', 'create', [{ name: 'A' }]);
  expect(odoo.calls.at(-1)!.kwargs.context).toBeUndefined();
});

test('something low with enough on the way is not on the shopping list', async () => {
  const rule = (id: number, name: string, forecast: number) => ({ id, product_id: [id, name], product_min_qty: 5, product_max_qty: 20, qty_on_hand: 1, qty_forecast: forecast, qty_to_order: 0, product_uom_name: 'lb' });
  const c = { call: async (m: string, method: string) => (m === 'stock.warehouse.orderpoint' && method === 'search_read' ? [rule(1, 'Sugar', 1), rule(2, 'Pectin', 30)] : []) };
  expect((await loadShoppingList(c as never, [])).map((r) => [r.name, r.buy])).toEqual([['Sugar', 19]]);
});

test('the Buy dot is explained by the rows on the page', () => {
  const t = (id: string, count: number) => ({ id, count, title: id, area: 'x', role: 'inventory' }) as never;
  const b = buildBadges([t('low', 8), t('deliveries', 6)], 0);
  expect(b.tabs.buy).toBe(14);
  expect(b.rows['buy-low']! + b.rows['buy-deliveries']!).toBe(14);
});
