import { parseStatus, setActiveAddon } from '../lib/addon';
import { OdooClient } from '../lib/odoo';
import { readMyRoles } from '../lib/roles';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo) => {
  odoo.addon = fsCrewAddon(['status', 'access']);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

describe('roles and the add-on', () => {
  test('without the add-on roles come from Employee tags', async () => {
    const { odoo } = bakery();
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.roles.production).toBe(true);
    expect(r.roles.owner).toBe(false);
  });

  test('with the add-on the other roles still come from tags', async () => {
    const { odoo, baker } = bakery();
    on(odoo);
    baker.groups.push('fs_crew.group_sales');
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.roles).toMatchObject({ production: true, owner: false });
  });

  test('the add-on can make a person an Owner', async () => {
    const { odoo, baker } = bakery();
    on(odoo);
    baker.groups.push('fs_crew.group_owner');
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.roles.owner).toBe(true);
    expect(r.roles.production).toBe(true);
  });

  test('if the add-on will not answer the tags decide', async () => {
    const { odoo } = bakery();
    on(odoo);
    odoo.refuse['res.users.fs_crew_my_access'] = 'No.';
    expect((await readMyRoles(await client(odoo, 'baker@example.com'))).roles.production).toBe(true);
  });
});
