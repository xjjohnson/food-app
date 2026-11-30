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
