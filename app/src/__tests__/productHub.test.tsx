import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { addExistingValue, addLine, addNewValue, loadAttributeLines, removeLine, removeValue, setExtraPrice } from '../lib/attributes';
import { groupByCategory, loadProductList, loadPurchaseHistory, loadSummary, loadUsedIn, productDomain, sellableCategoryNames } from '../lib/productHub';
import { computeCostFromRecipe } from '../lib/costing';
import { newCategoryChange } from '../lib/ingredientList';
import { loadProductImage, productImageChange, runProductImage } from '../lib/photos';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

async function signedInAs(login: string) {
  await AsyncStorage.clear();
  globalThis.fetch = ((u: string, i: never) => odooRef!.fetch(u, i)) as never;
  const s = { url: URL, db: 'food-test', login };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(s));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, s, 'test');
}
let odooRef: FakeOdoo | null = null;
const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');

describe('product management', () => {
  test('the list search asks Odoo for the filter and the typed text', () => {
    expect(productDomain('all', '')).toEqual([]);
    expect(productDomain('archived', '')).toEqual([['active', '=', false]]);
    expect(productDomain('ingredients', 'sug')).toEqual([['purchase_ok', '=', true], ['sale_ok', '=', false], '|', '|', ['name', 'ilike', 'sug'], ['default_code', 'ilike', 'sug'], ['barcode', 'ilike', 'sug']]);
  });

  test('the summary reads cost only for the owner', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Grape jelly', list_price: 8, standard_price: 3, sale_ok: true });
    const c = await client(odoo, 'justin@example.com');
    odoo.calls.length = 0;
    expect((await loadSummary(c, id, false))?.cost).toBeNull();
    const read = odoo.calls.find((x) => x.method === 'read');
    expect(JSON.stringify(read?.kwargs)).not.toContain('standard_price');
    expect((await loadSummary(c, id, true))?.cost).toBe(3);
    expect((await loadProductList(c, 'all', '')).some((p) => p.name === 'Grape jelly')).toBe(true);
  });

  test('the list is not cut off at 100 products', async () => {
    const { odoo } = bakery();
    for (let i = 0; i < 120; i++) odoo.create('product.template', { name: `Zed ${String(i).padStart(3, '0')}`, list_price: 1, sale_ok: true });
    const c = await client(odoo, 'justin@example.com');
    expect((await loadProductList(c, 'sold', '')).filter((p) => p.name.startsWith('Zed ')).length).toBe(120);
  });

  test('the owner opens Products from Management, then a product with its tabs and cost', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Grape jelly', list_price: 8, standard_price: 3, sale_ok: true });
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-products'));
    await settle();
    await waitFor(() => expect(screen.getByTestId(`product-${id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`product-${id}`));
    await settle();
    expect(screen.getByTestId('product-hub')).toBeTruthy();
    expect(screen.getByTestId('hub-owner-box')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('hub-tabs-stock'));
    expect(screen.getByTestId('hub-stock')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('hub-edit'));
    await settle();
    expect(screen.getByTestId('save-form')).toBeTruthy();
    expect(screen.getByTestId('discard-form')).toBeTruthy();
  });

  test('Duplicate asks for a new name and copies the product with a fresh code and no barcode', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Oat cookie', list_price: 3, sale_ok: true, default_code: 'OC-01', barcode: '123' });
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-products'));
    await settle();
    await waitFor(() => expect(screen.getByTestId(`product-${id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`product-${id}`));
    await settle();
    await fireEvent.press(screen.getByTestId('hub-duplicate'));
    await settle();
    await fireEvent.changeText(screen.getByTestId('dup-name'), 'Oat raisin cookie');
    await fireEvent.press(screen.getByTestId('dup-go'));
    await settle();
    const made = odoo.tables['product.template']!.find((t) => t.name === 'Oat raisin cookie');
    expect(made).toBeTruthy();
    expect(made!.list_price).toBe(3);
    expect(made!.barcode).toBe(false);
    expect(made!.default_code).toBe('ORC-01');
    expect(odoo.tables['product.template']!.find((t) => t.id === id)!.default_code).toBe('OC-01');
  });

  test('a helper cannot open Management or the Products list', async () => {
    const { odoo } = bakery();
    odooRef = odoo;
    await signedInAs('baker@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    expect(screen.getByText('Only the owner can open this.')).toBeTruthy();
    expect(screen.queryByTestId('open-products')).toBeNull();
  });

  test('Used in lists the recipes that have the ingredient; purchase prices are read only for the owner', async () => {
    const { odoo } = bakery();
    const flour = odoo.create('product.product', { name: 'Flour' });
    const bom = odoo.create('mrp.bom', { product_tmpl_id: [1, 'Cookies'], product_qty: 12, product_uom_id: [1, 'Units'], type: 'normal', bom_line_ids: [] });
    odoo.create('mrp.bom.line', { bom_id: [bom, 'Cookies'], product_id: [flour, 'Flour'], product_qty: 3, product_uom_id: [1, 'lb'] });
    odoo.tables['purchase.order.line'] = [{ id: 1, order_id: [5, 'P00005'], partner_id: [2, 'HEB'], product_id: [flour, 'Flour'], product_qty: 10, qty_received: 10, price_unit: 0.5, date_order: '2026-11-10 10:00:00', state: 'purchase' }];
    const c = await client(odoo, 'justin@example.com');
    expect(await loadUsedIn(c, [flour])).toEqual([{ id: bom, recipe: 'Cookies', qty: 3, unit: 'lb' }]);
    odoo.calls.length = 0;
    await loadPurchaseHistory(c, [flour], false);
    expect(JSON.stringify(odoo.calls.find((x) => x.model === 'purchase.order.line')?.kwargs)).not.toContain('price_unit');
    expect((await loadPurchaseHistory(c, [flour], true))[0]).toMatchObject({ order: 'P00005', vendor: 'HEB', qty: 10, price: 0.5 });
  });

  function withSizes() {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Pepper Jelly', list_price: 8, sale_ok: true, attribute_line_ids: [] });
    odoo.tables['product.attribute'] = [{ id: 1, name: 'Jar size' }, { id: 2, name: 'Jar type' }];
    odoo.tables['product.attribute.value'] = [{ id: 11, name: '8 oz', attribute_id: 1 }, { id: 12, name: '4 oz', attribute_id: 1 }, { id: 21, name: 'Quilted', attribute_id: 2 }];
    odoo.tables['product.template.attribute.line'] = [{ id: 5, product_tmpl_id: id, attribute_id: [1, 'Jar size'], value_ids: [11], product_template_value_ids: [31] }];
    odoo.tables['product.template.attribute.value'] = [{ id: 31, product_attribute_value_id: [11, '8 oz'], price_extra: 1.5, name: '8 oz' }];
    odoo.tables['product.template']!.find((t) => t.id === id)!.attribute_line_ids = [5];
    return { odoo, id };
  }

  test('attribute lines load with each value’s extra price, and the changes are the right Odoo writes', async () => {
    const { odoo, id } = withSizes();
    const c = await client(odoo, 'justin@example.com');
    const lines = await loadAttributeLines(c, id);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ attribute: 'Jar size', attributeId: 1, values: [{ ptavId: 31, valueId: 11, name: '8 oz', extra: 1.5 }] });
    const l = lines[0]!;
    expect(addExistingValue('P', l, { id: 12, name: '4 oz' }).args).toEqual([[5], { value_ids: [[4, 12]] }]);
    expect(addNewValue('P', l, ' 2 oz ').args).toEqual([[5], { value_ids: [[0, 0, { name: '2 oz', attribute_id: 1 }]] }]);
    expect(removeValue('P', l, l.values[0]!).args).toEqual([[5], { value_ids: [[3, 11]] }]);
    expect(setExtraPrice('P', l, l.values[0]!, 2)).toMatchObject({ model: 'product.template.attribute.value', args: [[31], { price_extra: 2 }] });
    expect(addLine(id, 'P', { id: 2, name: 'Jar type' }, 'Quilted')).toMatchObject({ method: 'create', args: [{ attribute_id: 2, value_ids: [[0, 0, { name: 'Quilted', attribute_id: 2 }]] }] });
    expect(removeLine('P', l)).toMatchObject({ method: 'unlink', args: [[5]] });
  });

  test('the owner opens a product’s sizes and types and changes an extra price', async () => {
    const { odoo, id } = withSizes();
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('door-open-catalog'));
    await fireEvent.press(screen.getByTestId('open-products'));
    await settle();
    await waitFor(() => expect(screen.getByTestId(`product-${id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`product-${id}`));
    await settle();
    await fireEvent.press(screen.getByTestId('hub-manage-sizes'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('attr-line-5')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('attr-value-11'));
    await settle();
    await fireEvent.changeText(screen.getByTestId('attr-extra'), '2.25');
    await fireEvent.press(screen.getByTestId('attr-extra-save'));
    await settle();
    await waitFor(() => expect(odoo.tables['product.template.attribute.value']![0]!.price_extra).toBe(2.25));
  });
});

describe('sell products list', () => {
  test('the Sold filter keeps ingredients out', () => {
    expect(productDomain('sold', '')).toEqual([['sale_ok', '=', true]]);
    expect(productDomain('pos', '')).toEqual([['available_in_pos', '=', true]]);
    expect(productDomain('sellall', '')).toEqual(['|', ['sale_ok', '=', true], ['purchase_ok', '=', false]]);
    expect(productDomain('off', '')).toEqual([['sale_ok', '=', false], ['purchase_ok', '=', false]]);
  });
});

describe('sell products by category', () => {
  test('groups A to Z, drops "All /", keeps empty categories', () => {
    const p = (id: number, name: string, category: string) => ({ id, name, category, price: 5, onHand: 0, unit: 'Units', tracked: false, canSell: true, inPos: false });
    const g = groupByCategory([p(1, 'Apricot Jam', 'All / Jams'), p(2, 'Grape Jelly', 'All / Jellys'), p(3, 'Fig Jam', 'All / Jams')], ['All / Cookies']);
    expect(g.map((x) => [x.name, x.items.length])).toEqual([['Cookies', 0], ['Jams', 2], ['Jellys', 1]]);
    expect(sellableCategoryNames(['All', 'All / Jams', 'All / Raw Materials'])).toEqual(['All / Jams']);
  });

  test('a new category is a queued create under All', () => {
    const c = newCategoryChange(' Cookies ', 1);
    expect(c.model).toBe('product.category');
    expect(c.args).toEqual([{ name: 'Cookies', parent_id: 1 }]);
  });
});

describe('product photo', () => {
  test('a new product photo is a queued step, and running it writes the product picture', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Grape jelly', list_price: 8, sale_ok: true });
    const c = await client(odoo, 'justin@example.com');
    const ch = productImageChange(id, 'file:///photo.jpg', 'Grape jelly');
    expect(ch.step).toEqual({ kind: 'productimage', templateId: id, uri: 'file:///photo.jpg' });
    expect(JSON.stringify(ch)).not.toContain('base64');
    expect(await loadProductImage(c, id)).toBe('');
    const { keepPhoto } = require('../lib/photoFiles');
    const kept = await keepPhoto('camera.jpg');
    await runProductImage(c, { templateId: id, uri: kept });
    expect(odoo.calls.some((x) => x.method === 'write' && JSON.stringify(x.args).includes('image_1920'))).toBe(true);
  });
});

describe('compute cost from recipe', () => {
  test('asks Odoo to compute it for each size, with a fallback name', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.product', { name: 'Grape jelly', standard_price: 1 });
    const c = await client(odoo, 'justin@example.com');
    await computeCostFromRecipe(c, [id]);
    expect(odoo.calls.some((x) => x.method === 'action_bom_cost')).toBe(true);
    expect((odoo.tables['product.product'] ?? []).find((r) => r.id === id)?.standard_price).toBe(4.5);
    odoo.calls.length = 0;
    await computeCostFromRecipe(c, []);
    expect(odoo.calls).toHaveLength(0);
  });
});
