import { toJson2 } from '../lib/json2';
import { OdooClient } from '../lib/odoo';
import { setForceOldConnection, resetDevFlags } from '../lib/devFlags';
import { bakery, URL } from '../testing/fakeOdoo';

afterEach(() => resetDevFlags());

describe('turning the app’s calls into /json/2 calls', () => {
  test('reads', () => {
    expect(toJson2('res.partner', 'search_read', [[['name', 'ilike', 'a']]], { fields: ['name'], limit: 5, order: 'name asc', context: { active_test: false } })).toEqual({
      path: 'res.partner/search_read',
      body: { domain: [['name', 'ilike', 'a']], fields: ['name'], limit: 5, order: 'name asc', context: { active_test: false } },
    });
    expect(toJson2('res.partner', 'read', [[1, 2]], { fields: ['name'] })).toEqual({ path: 'res.partner/read', body: { ids: [1, 2], fields: ['name'] } });
    expect(toJson2('res.partner', 'search_count', [[]], {})?.body).toEqual({ domain: [] });
    expect(toJson2('res.partner', 'fields_get', [], { attributes: ['string'] })?.body).toEqual({ attributes: ['string'] });
    expect(toJson2('res.partner', 'name_search', [], { name: 'a', domain: [], limit: 30 })?.body).toEqual({ name: 'a', domain: [], limit: 30 });
  });

  test('writes: one create gives one id back, write and actions take ids', () => {
    expect(toJson2('res.partner', 'create', [{ name: 'A' }], {})).toEqual({ path: 'res.partner/create', body: { vals_list: [{ name: 'A' }] }, unwrapFirst: true });
    expect(toJson2('res.partner', 'create', [[{ name: 'A' }, { name: 'B' }]], {})).toEqual({ path: 'res.partner/create', body: { vals_list: [{ name: 'A' }, { name: 'B' }] } });
    expect(toJson2('res.partner', 'write', [[7], { name: 'B' }], {})).toEqual({ path: 'res.partner/write', body: { ids: [7], vals: { name: 'B' } } });
    expect(toJson2('res.partner', 'copy', [[7], { code: 'X' }], {})?.body).toEqual({ ids: [7], default: { code: 'X' } });
    expect(toJson2('mrp.production', 'button_mark_done', [[3]], { context: { skip_backorder: true } })).toEqual({ path: 'mrp.production/button_mark_done', body: { ids: [3], context: { skip_backorder: true } } });
    expect(toJson2('mrp.production', 'message_post', [[3]], { body: 'hi', message_type: 'comment' })?.body).toEqual({ ids: [3], body: 'hi', message_type: 'comment' });
    expect(toJson2('res.users', 'has_group', [[2], 'base.group_system'], {})?.body).toEqual({ ids: [2], group_ext_id: 'base.group_system' });
    expect(toJson2('mrp.production', 'unlink', [[3]], {})?.body).toEqual({ ids: [3] });
  });

  test('a call whose argument names are not known stays the old way', () => {
    expect(toJson2('food.test.reset', 'run', [['a'], 'db'], {})).toBeNull();
    expect(toJson2('fs_crew.push.device', 'fs_crew_register_device', ['tok', 'android', 'food'], {})).toBeNull();
  });
});

describe('talking to Odoo 19 the new way', () => {
  async function newOdoo() {
    const f = bakery();
    f.odoo.json2 = true;
    f.owner.key = 'owner-key';
    f.baker.key = 'baker-key';
    return f;
  }

  test('signs in with the key alone, then every call goes to /json/2', async () => {
    const { odoo, baker } = await newOdoo();
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: baker.login }, 'baker-key');
    expect(c.mode).toBe('json2');
    expect(c.session).toMatchObject({ uid: baker.id, name: 'Bea Baker', serverVersion: odoo.version });
    const id = (await c.call('res.partner', 'create', [{ name: 'Anna' }])) as number;
    expect(typeof id).toBe('number');
    expect(await c.call('res.partner', 'write', [[id], { name: 'Anna B' }])).toBe(true);
    const rows = (await c.call('res.partner', 'search_read', [[['id', '=', id]]], { fields: ['name'] })) as { name: string }[];
    expect(rows[0]!.name).toBe('Anna B');
    expect(odoo.json2Calls).toEqual(expect.arrayContaining(['res.users/search_read', 'res.partner/create', 'res.partner/write', 'res.partner/search_read']));
    expect(odoo.calls.some((x) => x.model === 'res.partner' && x.method === 'create')).toBe(true);
  });

  test('a wrong key, wrong email or wrong database is refused in plain words', async () => {
    const { odoo, owner } = await newOdoo();
    await expect(OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'nope')).rejects.toMatchObject({ kind: 'login', message: 'Wrong email, password or API key.' });
    await expect(OdooClient.signIn(odoo.fetch, { url: URL, db: 'nope', login: owner.login }, 'owner-key')).rejects.toMatchObject({ kind: 'login' });
  });

  test('an Odoo with no /json/2 route uses the old way, with the same results', async () => {
    const { odoo, owner } = bakery();
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'key');
    expect(c.mode).toBe('jsonrpc');
    const id = (await c.call('res.partner', 'create', [{ name: 'Anna' }])) as number;
    expect(typeof id).toBe('number');
  });

  test('a password (which only the old way takes) still signs in, on the old way', async () => {
    const { odoo, owner } = await newOdoo();
    odoo.json2Keys = new Set(['owner-key']);
    owner.key = 'a-password';
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'a-password');
    expect(c.mode).toBe('jsonrpc');
    expect(await c.call('res.partner', 'search_count', [[]])).toEqual(expect.any(Number));
  });

  test('the Developer switch forces the old way', async () => {
    const { odoo, owner } = await newOdoo();
    setForceOldConnection(true);
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'owner-key');
    expect(c.mode).toBe('jsonrpc');
    expect(odoo.json2Calls).toEqual([]);
  });

  test('a revoked key is noticed the new way too', async () => {
    const { odoo, owner } = await newOdoo();
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'owner-key');
    const expired = jest.fn();
    c.onKeyExpired = expired;
    owner.key = 'new-key';
    await expect(c.call('res.partner', 'search_count', [[]])).rejects.toMatchObject({ kind: 'login' });
    expect(expired).toHaveBeenCalledTimes(1);
  });

  test('no signal is still no signal', async () => {
    const { odoo, owner } = await newOdoo();
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: owner.login }, 'owner-key');
    odoo.offline = true;
    await expect(c.call('res.partner', 'search_count', [[]])).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('a JSON null answer', () => {
  test('is a good empty result, not "not an Odoo server"', async () => {
    const fetchFn = async (url: string) => ({ ok: true, status: 200, json: async () => (url.includes('/json/2/') ? null : { result: [] }) });
    const c = new OdooClient(fetchFn as never, { url: 'https://x.example', db: 'd', login: 'a@b.c', uid: 2, name: 'a', companyId: 1, partnerId: 1, serverVersion: '' }, 'key', 'json2');
    await expect(c.call('stock.quant', 'action_apply_inventory', [[1]], {})).resolves.toBeNull();
  });
  test('an unreadable answer is still "not an Odoo server"', async () => {
    const fetchFn = async () => ({ ok: true, status: 200, json: async () => Promise.reject(new Error('html')) });
    const c = new OdooClient(fetchFn as never, { url: 'https://x.example', db: 'd', login: 'a@b.c', uid: 2, name: 'a', companyId: 1, partnerId: 1, serverVersion: '' }, 'key', 'json2');
    await expect(c.call('stock.quant', 'action_apply_inventory', [[1]], {})).rejects.toThrow(/doesn't look like an Odoo server/);
  });
});
