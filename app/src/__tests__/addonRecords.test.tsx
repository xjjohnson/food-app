import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { parseStatus, setActiveAddon } from '../lib/addon';
import { loadTicks, tickChange } from '../lib/checklist';
import { setDbKind } from '../lib/dbSwitch';
import { deliveredChange, loadBoard } from '../lib/deliveryBoard';
import { versionChanges } from '../lib/making';
import { ODOO_STORAGE_KEY, OdooClient } from '../lib/odoo';
import { loadQueue, saveOrQueue, sendQueue } from '../lib/queue';
import { loadNote, noteChange } from '../lib/recordNotes';
import { deviceSecrets } from '../lib/secrets';
import { feedbackChange, loadFeedback } from '../lib/shop';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const DB = `${URL}|food-test`;
const FEATURES = ['request_ids', 'food_batch_steps', 'food_delivery_status', 'food_order_feedback', 'food_recipe_versions', 'food_event_notes'];
const client = (odoo: FakeOdoo, login = 'baker@example.com') => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo, features = FEATURES) => {
  odoo.addon = fsCrewAddon(features);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

describe('real records instead of notes', () => {

  test('without the add-on a tick is still a note', () => {
    expect(tickChange(1, 'MO', 0, 'Cook').step?.kind).toBe('note');
  });



});

function board(odoo: FakeOdoo, state: 'assigned' | 'done') {
  const today = new Date().toISOString().slice(0, 10);
  const sale = odoo.create('sale.order', { name: 'S0051', state: 'sale', partner_id: [5, 'Anna Baker'], amount_total: 20 });
  const p = odoo.create('stock.picking', { name: 'WH/OUT/3', picking_type_code: 'outgoing', state, origin: 'S0051', partner_id: [5, 'Anna Baker'], scheduled_date: `${today} 10:00:00`, date_done: `${today} 10:00:00`, sale_id: [sale, 'S0051'] });
  return { sale, p };
}

describe('Delivered with the add-on', () => {

  test('without the add-on it is still a note', async () => {
    const { odoo } = bakery();
    board(odoo, 'done');
    const c = await client(odoo);
    const [o] = await loadBoard(c);
    expect(deliveredChange(o!).step?.kind).toBe('note');
  });
});

describe('Delivered guard on the board', () => {
  test('an order still to pack cannot be marked delivered', async () => {
    await AsyncStorage.clear();
    const { odoo } = bakery();
    on(odoo);
    const { p, sale } = board(odoo, 'assigned');
    odoo.addEmployee('Sid Shipper', odoo.addUser({ login: 'ship@example.com' }).id, ['Shipping and packaging']);
    globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
    const login = { url: URL, db: 'food-test', login: 'ship@example.com' };
    await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
    await deviceSecrets().set('odoo.secret', 'key');
    await setDbKind(AsyncStorage, login, 'test');
    await renderRouter('src/app', { initialUrl: '/area/orders?go=board' });
    for (let i = 0; i < 30; i++) await act(async () => undefined);
    expect(screen.queryByTestId(`board-delivered-${p}`)).toBeNull();
    expect(odoo.tables['sale.order']!.find((x) => x.id === sale)!.fs_crew_delivered_at).toBeUndefined();
    void fireEvent;
  });
});
