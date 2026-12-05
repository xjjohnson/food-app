import { parseStatus, setActiveAddon } from '../lib/addon';
import { OdooClient } from '../lib/odoo';
import { readMyRoles } from '../lib/roles';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
afterEach(() => setActiveAddon(parseStatus(null)));

describe('roles', () => {
  test('roles come from Employee tags', async () => {
    const { odoo } = bakery();
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.roles.production).toBe(true);
    expect(r.roles.owner).toBe(false);
  });

  test('the add-on is not asked who is an Owner, even when it lists access', async () => {
    const { odoo, baker } = bakery();
    odoo.addon = fsCrewAddon(['status', 'access']);
    setActiveAddon(parseStatus(odoo.addon));
    baker.groups.push('fs_crew.group_owner');
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.roles.owner).toBe(false);
    expect(odoo.calls.some((x) => x.method === 'fs_crew_my_access')).toBe(false);
  });

  test('an Odoo administrator is an Owner', async () => {
    const { odoo } = bakery();
    expect((await readMyRoles(await client(odoo, 'justin@example.com'))).roles.owner).toBe(true);
  });
});
