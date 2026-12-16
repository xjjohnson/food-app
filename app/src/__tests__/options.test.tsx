import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { addLineWith, addValues, defaultPriceReach, followNewDefault, hasOwnPrice, loadAttributeDefValues, newAttribute, loadAttributeDefs, loadCategories, loadCategoryField, loadAttributeLines, sizeCount } from '../lib/attributes';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};
let odooRef: FakeOdoo | null = null;
async function signedInAs(login: string) {
  await AsyncStorage.clear();
  globalThis.fetch = ((u: string, i: never) => odooRef!.fetch(u, i)) as never;
  const s = { url: URL, db: 'food-test', login };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(s));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, s, 'test');
}
const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');

function withCans() {
  const { odoo } = bakery();
  const a = odoo.create('product.template', { name: 'Apricot Jam', list_price: 8, sale_ok: true, attribute_line_ids: [] });
  const b = odoo.create('product.template', { name: 'Pumpkin Butter', list_price: 9, sale_ok: true, attribute_line_ids: [] });
  odoo.tables['product.attribute'] = [{ id: 1, name: 'Can Size', display_type: 'select', create_variant: 'always', sequence: 1 }, { id: 2, name: 'Jar type', display_type: 'radio', create_variant: 'always', sequence: 2 }];
  odoo.tables['product.attribute.value'] = [
    { id: 11, name: '8 oz', attribute_id: 1, default_extra_price: 5, sequence: 1, is_custom: false },
    { id: 12, name: '16 oz', attribute_id: 1, default_extra_price: 10, sequence: 2, is_custom: false },
    { id: 21, name: 'Quilted', attribute_id: 2, default_extra_price: 0, sequence: 1, is_custom: false },
  ];
  odoo.tables['product.template.attribute.line'] = [
    { id: 5, product_tmpl_id: a, attribute_id: [1, 'Can Size'], value_ids: [11, 12], product_template_value_ids: [31, 32] },
    { id: 6, product_tmpl_id: b, attribute_id: [1, 'Can Size'], value_ids: [12], product_template_value_ids: [33] },
  ];
  odoo.tables['product.template.attribute.value'] = [
    { id: 31, product_attribute_value_id: [11, '8 oz'], price_extra: 5, name: '8 oz', product_tmpl_id: [a, 'Apricot Jam'] },
    { id: 32, product_attribute_value_id: [12, '16 oz'], price_extra: 12, name: '16 oz', product_tmpl_id: [a, 'Apricot Jam'] },
    { id: 33, product_attribute_value_id: [12, '16 oz'], price_extra: 10, name: '16 oz', product_tmpl_id: [b, 'Pumpkin Butter'] },
  ];
  odoo.tables['product.template']!.find((t) => t.id === a)!.attribute_line_ids = [5];
  odoo.tables['product.template']!.find((t) => t.id === b)!.attribute_line_ids = [6];
  return { odoo, a, b };
}

describe('options (attributes)', () => {
  test('lines carry Odoo’s default price, and an own price is told apart', async () => {
    const { odoo, a } = withCans();
    const c = await client(odoo, 'justin@example.com');
    const [l] = await loadAttributeLines(c, a);
    expect(l!.values.map((v) => [v.name, v.extra, v.defaultExtra, hasOwnPrice(v)])).toEqual([['8 oz', 5, 5, false], ['16 oz', 12, 10, true]]);
  });

  test('several values go in one write, and sizes are counted', async () => {
    const { odoo, a } = withCans();
    const c = await client(odoo, 'justin@example.com');
    const [l] = await loadAttributeLines(c, a);
    expect(addValues('P', l!, [{ id: 99, name: '4 oz' }], [' 2 oz ']).args).toEqual([[5], { value_ids: [[4, 99], [0, 0, { name: '2 oz', attribute_id: 1 }]] }]);
    expect(addLineWith(a, 'P', { id: 2, name: 'Jar type' }, [{ id: 21, name: 'Quilted' }], ['Ball']).args[0]).toMatchObject({ attribute_id: 2, value_ids: [[4, 21], [0, 0, { name: 'Ball', attribute_id: 2 }]] });
    expect(sizeCount(l ? [l] : [], 3)).toBe(6);
  });

  test('the options list and values load for any attribute', async () => {
    const { odoo } = withCans();
    const c = await client(odoo, 'justin@example.com');
    const defs = await loadAttributeDefs(c);
    expect(defs.map((d) => [d.name, d.used])).toEqual([['Can Size', 2], ['Jar type', 0]]);
    expect((await loadAttributeDefValues(c, 1)).map((v) => [v.name, v.defaultExtra])).toEqual([['8 oz', 5], ['16 oz', 10]]);
  });

  test('changing a default finds who follows it and who keeps their own price', async () => {
    const { odoo } = withCans();
    const c = await client(odoo, 'justin@example.com');
    const r = await defaultPriceReach(c, 12, 10);
    expect(r).toEqual({ products: 2, followIds: [33], ownNames: ['Apricot Jam'] });
    expect(followNewDefault('Can Size', '16 oz', [33], 11)).toMatchObject({ model: 'product.template.attribute.value', method: 'write', args: [[33], { price_extra: 11 }] });
  });

  test('the owner edits a default price in Management, Options, and moves the products that follow it', async () => {
    const { odoo } = withCans();
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-options'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('opt-1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('opt-1'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('opt-vprice-1')).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId('opt-vprice-1'), '11');
    await fireEvent.press(screen.getByTestId('opt-save'));
    await settle();
    await waitFor(() => expect(odoo.tables['product.attribute.value']!.find((v) => v.id === 12)!.default_extra_price).toBe(11));
    // Nothing moved on products by itself.
    expect(odoo.tables['product.template.attribute.value']!.find((v) => v.id === 33)!.price_extra).toBe(10);
    await waitFor(() => expect(screen.getByTestId('opt-follow-go-16 oz')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('opt-follow-go-16 oz'));
    await settle();
    await waitFor(() => expect(odoo.tables['product.template.attribute.value']!.find((v) => v.id === 33)!.price_extra).toBe(11));
    expect(odoo.tables['product.template.attribute.value']!.find((v) => v.id === 32)!.price_extra).toBe(12);
  });

  test('on a product, ticking two values adds both', async () => {
    const { odoo, a } = withCans();
    odoo.tables['product.attribute.value']!.push({ id: 13, name: '4 oz', attribute_id: 1, default_extra_price: 0, sequence: 0, is_custom: false }, { id: 14, name: '32 oz', attribute_id: 1, default_extra_price: 15, sequence: 3, is_custom: false });
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-products'));
    await settle();
    await waitFor(() => expect(screen.getByTestId(`product-${a}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`product-${a}`));
    await settle();
    await fireEvent.press(screen.getByTestId('hub-manage-sizes'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('attr-add-5')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('attr-add-5'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('attr-known-13')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('attr-known-13'));
    await fireEvent.press(screen.getByTestId('attr-known-14'));
    await fireEvent.press(screen.getByTestId('attr-new-save'));
    await settle();
    await waitFor(() => expect(odoo.calls.some((x) => x.model === 'product.template.attribute.line' && x.method === 'write' && JSON.stringify(x.args) === JSON.stringify([[5], { value_ids: [[4, 13], [4, 14]] }]))).toBe(true));
  });

  test('the shop category field is found by asking Odoo, and is missing without the shop app', async () => {
    const { odoo } = withCans();
    const c = await client(odoo, 'justin@example.com');
    expect(await loadCategoryField(c)).toBeNull();
    odoo.fieldInfo['product.attribute'] = { category_id: { string: 'Category', type: 'many2one', relation: 'product.attribute.category' } };
    odoo.tables['product.attribute.category'] = [{ id: 3, name: 'Sizes' }];
    const cf = await loadCategoryField(c);
    expect(cf).toEqual({ field: 'category_id', relation: 'product.attribute.category' });
    expect(await loadCategories(c, cf!)).toEqual([{ id: 3, name: 'Sizes' }]);
  });

  test('the owner sets the shop category on an option', async () => {
    const { odoo } = withCans();
    odoo.fieldInfo['product.attribute'] = { category_id: { string: 'Category', type: 'many2one', relation: 'product.attribute.category' } };
    odoo.tables['product.attribute.category'] = [{ id: 3, name: 'Sizes' }];
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-options'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('opt-1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('opt-1'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('opt-cat-3')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('opt-cat-3'));
    await fireEvent.press(screen.getByTestId('opt-save'));
    await settle();
    await waitFor(() => expect(odoo.tables['product.attribute']!.find((a) => a.id === 1)!.category_id).toBe(3));
  });

  test('a new option is always made with variants created Instantly', () => {
    expect(newAttribute(' Lid color ').args).toEqual([{ name: 'Lid color', create_variant: 'always' }]);
  });
});
