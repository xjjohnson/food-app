import AsyncStorage from '@react-native-async-storage/async-storage';
import { isInsecureUrl, OdooClient, OdooError } from '../lib/odoo';
import { adoptChange, enqueue, loadQueue, saveOrQueue, sendQueue } from '../lib/queue';
import { bakery, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const note = (name: string) => ({ label: name, model: 'res.partner', method: 'create', args: [{ name }] });

async function setup() {
  await AsyncStorage.clear();
  const f = bakery();
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.baker.login }, 'key');
  const expired = jest.fn();
  c.onKeyExpired = expired;
  return { ...f, c, expired };
}
const created = (odoo: ReturnType<typeof bakery>['odoo']) => odoo.calls.filter((x) => x.method === 'create').map((x) => (x.args[0] as { name: string }).name);

describe('a key Odoo no longer accepts', () => {
  test('a save is kept, not lost, and the app is told to sign in again', async () => {
    const { odoo, baker, c, expired } = await setup();
    baker.key = 'revoked';
    const r = await saveOrQueue(c, AsyncStorage, DB, baker.id, note('A'));
    expect(r).toMatchObject({ status: 'queued', needsSignIn: true });
    expect(expired).toHaveBeenCalledTimes(1);
    expect((await loadQueue(AsyncStorage)).map((x) => [x.label, x.state])).toEqual([['A', 'waiting']]);
    expect(created(odoo)).toEqual([]);
  });

  test('sending the queue pauses without marking anything as needing a look, then goes after a new key', async () => {
    const { odoo, baker, c, expired } = await setup();
    await enqueue(AsyncStorage, DB, baker.id, note('A'));
    await enqueue(AsyncStorage, DB, baker.id, note('B'));
    baker.key = 'revoked';
    const r = await sendQueue(c, AsyncStorage, DB);
    expect(r).toMatchObject({ sent: 0, loginNeeded: true, left: 2 });
    expect(expired).toHaveBeenCalled();
    expect((await loadQueue(AsyncStorage)).map((x) => [x.label, x.state])).toEqual([['A', 'waiting'], ['B', 'waiting']]);
    baker.key = 'new';
    const c2 = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: baker.login }, 'new');
    expect(await sendQueue(c2, AsyncStorage, DB)).toMatchObject({ sent: 2, left: 0 });
    expect(created(odoo)).toEqual(['A', 'B']);
  });

  test('"access denied" while the key still works is a permission message, not a sign-out', async () => {
    const { odoo, baker, c, expired } = await setup();
    // Odoo refuses this one call, but signing in with the same key still works.
    const denied = { ok: true, status: 200, json: async () => ({ error: { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessDenied', message: 'Access Denied' } } }) };
    const flaky = new OdooClient(async (u, init) => (JSON.parse(init.body ?? '{}').params.service === 'object' ? denied : odoo.fetch(u, init)), c.session, 'key', 'jsonrpc');
    flaky.onKeyExpired = expired;
    await expect(flaky.call('res.partner', 'search_read', [[]])).rejects.toMatchObject({ kind: 'server', message: expect.stringMatching(/permission/) });
    expect(expired).not.toHaveBeenCalled();
    expect(baker.key).toBe('key');
  });

  test('no signal while checking leaves the change queued without signing out', async () => {
    const { odoo, baker, c, expired } = await setup();
    baker.key = 'revoked';
    // Drop signal only for the check that follows the refusal.
    const original = odoo.fetch;
    let n = 0;
    (odoo as unknown as { fetch: typeof original }).fetch = async (...a) => {
      if (++n > 1) throw new TypeError('Network request failed');
      return original(...a);
    };
    const c2 = new OdooClient(odoo.fetch, c.session, 'key', 'jsonrpc');
    c2.onKeyExpired = expired;
    const r = await saveOrQueue(c2, AsyncStorage, DB, baker.id, note('A'));
    expect(r.status).toBe('queued');
    expect(expired).not.toHaveBeenCalled();
  });
});

describe('changes made by another person', () => {
  test('are held, not sent as the person signed in now, until they choose to send them', async () => {
    const { odoo, baker, c } = await setup();
    await enqueue(AsyncStorage, DB, baker.id + 50, note('Theirs'));
    const held = await sendQueue(c, AsyncStorage, DB, Date.now(), true);
    expect(held).toMatchObject({ sent: 0, heldForOther: { label: 'Theirs' } });
    expect(created(odoo)).toEqual([]);
    const [item] = await loadQueue(AsyncStorage);
    await adoptChange(AsyncStorage, item!.id, baker.id);
    expect(await sendQueue(c, AsyncStorage, DB, Date.now(), true)).toMatchObject({ sent: 1, left: 0 });
  });
});

describe('addresses', () => {
  test('plain http is refused except on this phone or a home network', async () => {
    expect(isInsecureUrl('http://food.example.com')).toBe(true);
    expect(isInsecureUrl('https://food.example.com')).toBe(false);
    expect(isInsecureUrl('food.example.com')).toBe(false);
    expect(isInsecureUrl('http://192.168.1.5:8069')).toBe(false);
    expect(isInsecureUrl('http://10.0.2.2:8069')).toBe(false);
    const { odoo } = bakery();
    await expect(OdooClient.signIn(odoo.fetch, { url: 'http://food.example.com', db: 'food-test', login: 'baker@example.com' }, 'key')).rejects.toThrow(/https/);
  });
});
