import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { loadProductList, loadSummary, productDomain } from '../lib/productHub';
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

  test('the owner opens Products from Management, then a product with its tabs and cost', async () => {
    const { odoo } = bakery();
    const id = odoo.create('product.template', { name: 'Grape jelly', list_price: 8, standard_price: 3, sale_ok: true });
    odooRef = odoo;
    await signedInAs('justin@example.com');
    await renderRouter('src/app', { initialUrl: '/management' });
    await settle();
    await fireEvent.press(screen.getByTestId('open-products'));
    await settle();
    await waitFor(() => expect(screen.getByTestId(`product-${id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`product-${id}`));
    await settle();
    expect(screen.getByTestId('product-hub')).toBeTruthy();
    expect(screen.getByTestId('hub-owner-box')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('hub-tabs-stock'));
    expect(screen.getByTestId('hub-stock')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('hub-tabs-edit'));
    await settle();
    expect(screen.getByTestId('save-form')).toBeTruthy();
    expect(screen.getByTestId('discard-form')).toBeTruthy();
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
});
