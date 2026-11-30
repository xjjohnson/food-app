import { groupShop } from '../screens/WebsiteScreen';

const r = (id: number, name: string, category: string, onShop: boolean) => ({ id, name, price: 5, onShop, sellWhenOut: false, category });

describe('website page grouping', () => {
  const rows = [r(1, 'Grape jelly', 'All / Jelly', true), r(2, 'Pepper jelly', 'All / Jelly', false), r(3, 'Cookie', 'All / Baked', true), r(4, 'Sugar', 'All / Raw materials', true)];
  test('groups by category and drops raw materials', () => {
    expect(groupShop(rows, '', 'all').map((g) => [g.name, g.items.length])).toEqual([['Baked', 1], ['Jelly', 2]]);
  });
  test('filters On / Off and search', () => {
    expect(groupShop(rows, '', 'off').flatMap((g) => g.items.map((i) => i.name))).toEqual(['Pepper jelly']);
    expect(groupShop(rows, '', 'on').flatMap((g) => g.items.map((i) => i.name))).toEqual(['Cookie', 'Grape jelly']);
    expect(groupShop(rows, 'pepp', 'all').flatMap((g) => g.items.map((i) => i.name))).toEqual(['Pepper jelly']);
  });
});

describe('channel pages', () => {
  const { loadShop, shopSwitch } = require('../lib/shop');
  const mk = () => {
    const calls: unknown[][] = [];
    return { calls, call: async (...a: unknown[]) => { calls.push(a); return a[1] === 'fields_get' ? { is_published: {}, available_in_pos: {}, sale_ok: {} } : [{ id: 1, name: 'Jam', list_price: 4, available_in_pos: true, sale_ok: false, categ_id: [1, 'All / Jelly'] }]; } };
  };
  test('POS reads available_in_pos', async () => {
    const c = mk();
    expect((await loadShop(c, 'pos'))[0].onShop).toBe(true);
  });
  test('Sales lists products even when sale_ok is off', async () => {
    const c = mk();
    const rows = await loadShop(c, 'sales');
    expect(rows[0].onShop).toBe(false);
    expect(JSON.stringify(c.calls[1])).toContain('purchase_ok');
  });
  test('switch writes the right field', () => {
    expect(shopSwitch(1, 'Jam', 'available_in_pos', false).args).toEqual([[1], { available_in_pos: false }]);
    expect(shopSwitch(1, 'Jam', 'sale_ok', true).label).toBe('Jam: Can be sold');
  });
});
