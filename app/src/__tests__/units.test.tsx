import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { loadUnits, unitDetail } from '../lib/units';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

async function open(odoo: FakeOdoo, role: string) {
  await AsyncStorage.clear();
  const login0 = role === 'owner' ? 'justin@example.com' : 'role@example.com';
  if (role !== 'owner') odoo.addEmployee('Tester', odoo.addUser({ login: login0 }).id, [role]);
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const login = { url: URL, db: 'food-test', login: login0 };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, login, 'test');
  await renderRouter('src/app', { initialUrl: '/management' });
  await settle();
}

describe('units page', () => {
  test('reads units with what they contain', async () => {
    const { odoo } = bakery();
    const oz = odoo.create('uom.uom', { name: 'oz', relative_factor: 1 });
    odoo.create('uom.uom', { name: 'lb', relative_factor: 16, relative_uom_id: [oz, 'oz'] });
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    const rows = await loadUnits(c);
    expect(rows.map((r) => r.name)).toEqual(['lb', 'oz']);
    expect(unitDetail(rows[0])).toBe('Contains 16 oz');
    expect((await loadUnits(c, 'oz')).map((r) => r.name)).toEqual(['oz']);
  });

  test('owner opens Units from Management, and starts adding one', async () => {
    const { odoo } = bakery();
    odoo.declared['uom.uom'] = ['name', 'relative_factor', 'relative_uom_id', 'active'];
    const id = odoo.create('uom.uom', { name: 'oz', relative_factor: 1 });
    await open(odoo, 'owner');
    await fireEvent.press(screen.getByTestId('open-units'));
    await settle();
    expect(screen.getByTestId('units-list-screen')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Reading from Odoo…')).toBeNull(), { timeout: 4000 });
    expect(screen.getByTestId(`unit-${id}`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('unit-add'));
    await settle();
    await waitFor(() => expect(screen.getByTestId('unit-form')).toBeTruthy(), { timeout: 4000 });
  });

  test('other roles do not get Management', async () => {
    const { odoo } = bakery();
    await open(odoo, 'production');
    expect(screen.queryByTestId('open-units')).toBeNull();
  });
});
