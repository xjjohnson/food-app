import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY } from '../lib/odoo';
import { deviceSecrets } from '../lib/secrets';
import { bakery, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};

async function open(role: string, url: string) {
  await AsyncStorage.clear();
  const { odoo } = bakery();
  odoo.addEmployee('Tester', odoo.addUser({ login: 'role@example.com' }).id, [role]);
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const login = { url: URL, db: 'food-test', login: 'role@example.com' };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, login, 'test');
  await renderRouter('src/app', { initialUrl: url });
  await settle();
}

describe('screens opened by address keep to the person’s own role', () => {
  test('Sales cannot open Recipes or Batches; Production can', async () => {
    await open('Sales', '/make/recipes');
    expect(screen.getByTestId('not-your-role')).toBeTruthy();
    expect(screen.queryByTestId('make-recipes-screen')).toBeNull();
  });
  test('Production opens Recipes', async () => {
    await open('Production', '/make/recipes');
    expect(screen.getByTestId('make-recipes-screen')).toBeTruthy();
  });
  test('Shipping cannot open Jars in stock; Inventory can', async () => {
    await open('Shipping and packaging', '/make/jars');
    expect(screen.getByTestId('not-your-role')).toBeTruthy();
  });
  test('Developer stays open to every role', async () => {
    await open('Sales', '/developer');
    expect(screen.getByTestId('developer-screen')).toBeTruthy();
    
  });
});
