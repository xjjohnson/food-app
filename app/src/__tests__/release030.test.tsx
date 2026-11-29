import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadHistory } from '../lib/history';
import { OdooClient } from '../lib/odoo';
import { dbName, plainReason, stepsOf } from '../lib/queueCenter';
import { enqueue, sendQueue, loadQueue } from '../lib/queue';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');

describe('history and queue words', () => {
  test('history lists messages newest first', async () => {
    const { odoo } = bakery();
    odoo.create('mail.message', { model: 'res.partner', res_id: 5, body: '<p>Changed phone</p>', date: '2026-11-01 10:00:00', author_id: [1, 'Justin'] });
    odoo.create('mail.message', { model: 'res.partner', res_id: 5, body: '<p>Newer</p>', date: '2026-11-02 10:00:00' });
    const c = await client(odoo);
    const h = await loadHistory(c, 'res.partner', 5);
    expect(h.map((x) => x.text)).toEqual(['Newer', 'Changed phone']);
    expect(h[1]!.who).toBe('Justin');
  });

  test('queue words', async () => {
    expect(dbName(DB)).toBe('food-test');
    expect(plainReason('You are not allowed to modify this')).toMatch(/permission/);
    expect(plainReason(undefined)).toMatch(/no reason/);
    await AsyncStorage.clear();
    const x = await enqueue(AsyncStorage, DB, 1, { label: 'Bought', model: 'purchase.order', method: 'create', args: [{}], step: { kind: 'bill', token: 't', date: '2026-01-01', journalId: null } });
    expect(stepsOf(x)).toEqual(['Make the bill']);
    expect((await loadQueue(AsyncStorage)).length).toBe(1);
  });
});
