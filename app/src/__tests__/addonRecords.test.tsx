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
  test('a batch tick goes to the add-on once, offline too, and the older note still counts', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const mo = odoo.create('mrp.production', { name: 'WH/MO/1', state: 'confirmed' });
    odoo.create('mail.message', { model: 'mrp.production', res_id: mo, body: 'Step done: Cook <small>[food-app-step-' + mo + '-0]</small>', author_id: [3, 'Old Note'] });
    const t = tickChange(mo, 'WH/MO/1', 1, 'Fill');
    expect(t.model).toBe('fs_crew.food.batch.step');
    odoo.offline = true;
    expect((await saveOrQueue(c, AsyncStorage, DB, 1, t)).status).toBe('queued');
    odoo.offline = false;
    await sendQueue(c, AsyncStorage, DB);
    await saveOrQueue(c, AsyncStorage, DB, 1, t);
    expect(odoo.tables['fs_crew.food.batch.step']).toHaveLength(1);
    expect(odoo.tables['mail.message']!.filter((m) => String(m.body).includes('Step done: Fill'))).toHaveLength(0);
    expect((await loadTicks(c, mo, ['Cook', 'Fill', 'Seal'])).map((r) => [r.name, r.done])).toEqual([['Cook', true], ['Fill', true], ['Seal', false]]);
    expect(await loadQueue(AsyncStorage)).toHaveLength(0);
  });

  test('without the add-on a tick is still a note', () => {
    expect(tickChange(1, 'MO', 0, 'Cook').step?.kind).toBe('note');
  });

  test('feedback is one record per order and reads back; older notes still read', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const order = odoo.create('sale.order', { name: 'S1', state: 'sale' });
    await saveOrQueue(c, AsyncStorage, DB, 1, feedbackChange(order, 'S1', 4, 'Lovely'));
    await saveOrQueue(c, AsyncStorage, DB, 1, feedbackChange(order, 'S1', 5, ''));
    expect(odoo.tables['fs_crew.food.order.feedback']).toHaveLength(1);
    expect(await loadFeedback(c, order)).toBe(5);
    const older = odoo.create('sale.order', { name: 'S2', state: 'sale' });
    odoo.create('mail.message', { model: 'sale.order', res_id: older, body: `How did it go? ★★★☆☆ (3 of 5) <small>[food-app-feedback-${older}]</small>` });
    expect(await loadFeedback(c, older)).toBe(3);
  });

  test('a recipe version keeps its reason as an add-on record, not a note', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const bom = odoo.create('mrp.bom', { code: 'Jelly', product_tmpl_id: [1, 'Jelly'], type: 'normal', active: true });
    const changes = versionChanges({ id: bom, code: 'Jelly', name: 'Jelly' }, 'Less sugar');
    expect(changes).toHaveLength(3);
    expect(changes[1]!.model).toBe('fs_crew.request.once');
    await saveOrQueue(c, AsyncStorage, DB, 1, changes[1]!);
    await saveOrQueue(c, AsyncStorage, DB, 1, changes[1]!);
    const rows = odoo.tables['fs_crew.food.recipe.version']!;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ old_bom_id: bom, reason: 'Less sugar', summary: 'Replaced by Jelly v2.' });
    setActiveAddon(parseStatus(null));
    expect(versionChanges({ id: 1, code: 'J', name: 'J' }, 'x')[1]!.step?.kind).toBe('note');
  });

  test('market day and event lists on an event use the add-on; other records keep notes', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await client(odoo);
    const ev = odoo.create('event.event', { name: 'Market' });
    await saveOrQueue(c, AsyncStorage, DB, 1, noteChange('event.event', ev, 'event.1.bring', 'jam'));
    await saveOrQueue(c, AsyncStorage, DB, 1, noteChange('event.event', ev, 'event.1.bring', 'jam\ncookies'));
    expect(await loadNote(c, 'event.event', ev, 'event.1.bring')).toBe('jam\ncookies');
    expect(await loadNote(c, 'event.event', ev, 'other')).toBeUndefined();
    expect(noteChange('product.product', 5, 'unit', 'cup|100|g').step?.kind).toBe('note');
    // An older note on the event still reads.
    const ev2 = odoo.create('event.event', { name: 'Fair' });
    await saveOrQueue(c, AsyncStorage, DB, 1, { ...noteChange('product.product', 1, 'x', 'y'), model: 'event.event', step: { kind: 'note', model: 'event.event', resId: ev2, tag: 't1', body: 'food-app-note:k=old' } });
    expect(await loadNote(c, 'event.event', ev2, 'k')).toBe('old');
  });
});

function board(odoo: FakeOdoo, state: 'assigned' | 'done') {
  const today = new Date().toISOString().slice(0, 10);
  const sale = odoo.create('sale.order', { name: 'S0051', state: 'sale', partner_id: [5, 'Anna Baker'], amount_total: 20 });
  const p = odoo.create('stock.picking', { name: 'WH/OUT/3', picking_type_code: 'outgoing', state, origin: 'S0051', partner_id: [5, 'Anna Baker'], scheduled_date: `${today} 10:00:00`, date_done: `${today} 10:00:00`, sale_id: [sale, 'S0051'] });
  return { sale, p };
}

describe('Delivered with the add-on', () => {
  test('is a real record with who and when, shows on the board, and works from the queue', async () => {
    const { odoo } = bakery();
    on(odoo);
    const { sale } = board(odoo, 'done');
    const c = await client(odoo);
    const [o] = await loadBoard(c);
    expect(o!.step).toBe('packed');
    await saveOrQueue(c, AsyncStorage, DB, 1, deliveredChange(o!));
    await saveOrQueue(c, AsyncStorage, DB, 1, deliveredChange(o!));
    expect(odoo.tables['sale.order']!.find((x) => x.id === sale)!.fs_crew_delivered_at).toBeTruthy();
    expect(odoo.tables['mail.message']!.filter((m) => String(m.body).includes('food-app-delivered'))).toHaveLength(0);
    expect((await loadBoard(c))[0]!.step).toBe('delivered');
    expect(deliveredChange({ ...o!, pickup: true }).kwargs).toMatchObject({ picked_up: true });
  });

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
