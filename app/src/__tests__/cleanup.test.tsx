import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Alert } from 'react-native';
import { CACHE_PREFIX } from '../lib/dataCache';
import { areaTotal, armCleanup, nameMatches, readCleanup, runCleanup, summary } from '../lib/cleanup';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { enqueue, loadQueue } from '../lib/queue';
import { deviceSecrets } from '../lib/secrets';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const settle = async () => {
  for (let i = 0; i < 30; i++) await act(async () => undefined);
};
const DB = `${URL}|food-test`;

function fill(odoo: FakeOdoo) {
  odoo.create('sale.order', { name: 'S001' });
  odoo.create('sale.order', { name: 'S002' });
  odoo.create('account.move', { name: 'INV/1' });
  odoo.create('mrp.production', { name: 'MO/1' });
  odoo.create('stock.lot', { name: 'L1' });
}

async function open(odoo: FakeOdoo, login: string) {
  await AsyncStorage.clear();
  globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
  const l = { url: URL, db: 'food-test', login };
  await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(l));
  await deviceSecrets().set('odoo.secret', 'key');
  await setDbKind(AsyncStorage, l, 'live');
  await renderRouter('src/app', { initialUrl: '/developer' });
  await settle();
}

describe('clean up test data: logic', () => {
  test('counts per area, and the typed name must match', async () => {
    const { odoo } = bakery();
    fill(odoo);
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'justin@example.com' }, 'key');
    const info = (await readCleanup(c))!;
    expect(info.armed).toBe(false);
    expect(areaTotal(info.areas.find((a) => a.id === 'sales')!)).toBe(2);
    expect(summary(info.areas, ['sales'])).toBe('Sales: 2 sales orders');
    expect(nameMatches(' food-test ', 'food-test')).toBe(true);
    expect(nameMatches('food', 'food-test')).toBe(false);
    await expect(armCleanup(c, 'food')).rejects.toThrow(/does not match/);
    expect((await readCleanup(c))!.armed).toBe(false);
  });

  test('without the addon the app says so instead of failing', async () => {
    const { odoo } = bakery();
    odoo.cleanupAddon = false;
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'justin@example.com' }, 'key');
    expect(await readCleanup(c)).toBeNull();
  });

  test('a clean-up needs cleanup mode, deletes only the chosen areas, works once, and clears the phone’s saved copies', async () => {
    const { odoo } = bakery();
    fill(odoo);
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'justin@example.com' }, 'key');
    await AsyncStorage.setItem(`${CACHE_PREFIX}x|1|orders`, '{}');
    await expect(runCleanup(c, AsyncStorage, ['sales'], 'food-test')).rejects.toThrow(/Cleanup mode is off/);
    expect(odoo.tables['sale.order']).toHaveLength(2);
    await armCleanup(c, 'food-test');
    await runCleanup(c, AsyncStorage, ['sales'], 'food-test');
    expect(odoo.tables['sale.order']).toHaveLength(0);
    expect(odoo.tables['account.move']).toHaveLength(1);
    expect(await AsyncStorage.getItem(`${CACHE_PREFIX}x|1|orders`)).toBeNull();
    await expect(runCleanup(c, AsyncStorage, ['accounting'], 'food-test')).rejects.toThrow(/Cleanup mode is off/);
  });

  test('only an Odoo administrator can use it', async () => {
    const { odoo } = bakery();
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    await expect(readCleanup(c)).rejects.toThrow(/administrator/);
  });
});

describe('clean up test data: Developer screen', () => {
  test('hidden from anyone who is not an owner', async () => {
    const { odoo } = bakery();
    await open(odoo, 'baker@example.com');
    expect(screen.queryByTestId('dev-cleanup')).toBeNull();
  });

  test('owner: check, type the name, turn on cleanup mode, pick, confirm, and the waiting changes go too', async () => {
    const { odoo } = bakery();
    fill(odoo);
    await enqueue(AsyncStorage, DB, 1, { label: 'Old count', model: 'stock.quant', method: 'write', args: [] });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await open(odoo, 'justin@example.com');
    await fireEvent.press(await screen.findByTestId('cleanup-check'));
    expect((await screen.findByTestId('cleanup-arm')).props.accessibilityState?.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId('cleanup-typed'), 'food-test');
    await settle();
    await fireEvent.press(screen.getByTestId('cleanup-arm'));
    await settle();
    expect(await screen.findByTestId('cleanup-run')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cleanup-all'));
    await settle();
    await fireEvent.press(screen.getByTestId('cleanup-run'));
    const buttons = alert.mock.calls.at(-1)![2]!;
    await act(async () => {
      buttons.find((b) => b.style === 'destructive')!.onPress!();
    });
    await settle();
    expect(odoo.cleanedAreas.sort()).toEqual(['accounting', 'sales', 'stock']);
    expect(odoo.tables['sale.order']).toHaveLength(0);
    expect(await loadQueue(AsyncStorage)).toEqual([]);
    alert.mockRestore();
  });

  test('says how to install the addon when it is missing', async () => {
    const { odoo } = bakery();
    odoo.cleanupAddon = false;
    await open(odoo, 'justin@example.com');
    await fireEvent.press(await screen.findByTestId('cleanup-check'));
    expect(await screen.findByTestId('cleanup-recheck')).toBeTruthy();
    expect(screen.getByText('The cleanup addon is not installed on this Odoo.')).toBeTruthy();
  });
});
