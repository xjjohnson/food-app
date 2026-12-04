import { parseStatus, setActiveAddon } from '../lib/addon';
import { OdooClient } from '../lib/odoo';
import { listPeople, readMyRoles, rolesFromAddon, saveRoles } from '../lib/roles';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo, features: string[]) => {
  odoo.addon = fsCrewAddon(features);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

describe('roles from the add-on', () => {
  test('keys become roles, from text or rows', () => {
    expect(rolesFromAddon(['food_production', 'food_sales'], false)).toMatchObject({ production: true, sales: true, owner: false, shipping: false });
    expect(rolesFromAddon([{ key: 'owner' }], false).owner).toBe(true);
    expect(rolesFromAddon('nope', true).owner).toBe(true);
  });

  test('without the add-on roles still come from Employee tags', async () => {
    const { odoo } = bakery();
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.source).toBeUndefined();
    expect(r.roles.production).toBe(true);
  });

  test('with the add-on its roles win; with none given the tags still decide', async () => {
    const { odoo, baker } = bakery();
    on(odoo, ['access']);
    expect((await readMyRoles(await client(odoo, 'baker@example.com'))).source).toBeUndefined();
    baker.groups.push('fs_crew.group_food_sales');
    const r = await readMyRoles(await client(odoo, 'baker@example.com'));
    expect(r.source).toBe('addon');
    expect(r.roles).toMatchObject({ sales: true, production: false });
  });

  test('the owner sets roles through the add-on and reads them back', async () => {
    const { odoo, baker } = bakery();
    on(odoo, ['access', 'set_roles']);
    const c = await client(odoo, 'justin@example.com');
    const bea = (await listPeople(c)).find((p) => p.name === 'Bea Baker')!;
    expect(bea.userId).toBe(baker.id);
    const got = await saveRoles(c, bea.id, { owner: false, production: true, inventory: true, sales: false, shipping: false });
    expect(got).toMatchObject({ production: true, inventory: true });
    expect(baker.groups).toEqual(expect.arrayContaining(['fs_crew.group_food_production', 'fs_crew.group_food_inventory']));
    expect((await listPeople(c)).find((p) => p.name === 'Bea Baker')!.roles.inventory).toBe(true);
  });

  test('a helper cannot set roles', async () => {
    const { odoo } = bakery();
    on(odoo, ['access', 'set_roles']);
    const c = await client(odoo, 'baker@example.com');
    await expect(c.call('res.users', 'fs_crew_set_roles', [2, ['owner']], {})).rejects.toThrow(/Owner/);
  });
});
