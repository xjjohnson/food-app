import { OdooClient } from '../lib/odoo';
import { accessSummary, canSee, createEmployee, linkLogin, listPeople, NO_ROLES, sendInvite, readMyRoles, roleOfTag, rolesFromTags, saveRoles } from '../lib/roles';
import { bakery, URL } from '../testing/fakeOdoo';

const signIn = (odoo: ReturnType<typeof bakery>['odoo'], login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');

describe('roles', () => {
  test('tag names are matched loosely, and other tags are ignored', () => {
    expect(roleOfTag('Shipping & Packaging')).toBe('shipping');
    expect(roleOfTag(' packaging ')).toBe('shipping');
    expect(roleOfTag('production')).toBe('production');
    expect(roleOfTag('Regular hours')).toBeNull();
    expect(rolesFromTags(['Sales', 'Regular hours'], false)).toEqual({ owner: false, production: false, inventory: false, sales: true, shipping: false });
  });

  test('an Odoo administrator is always Owner, and the owner sees every area', () => {
    const r = rolesFromTags([], true);
    expect(r.owner).toBe(true);
    expect(canSee(r, 'production')).toBe(true);
    expect(canSee(rolesFromTags(['Production'], false), 'sales')).toBe(false);
  });

  test('staff roles are read from their own Employee, through the public profile when that is all they can read', async () => {
    const { odoo, baker } = bakery();
    const mine = await readMyRoles(await signIn(odoo, baker.login));
    expect(mine).toMatchObject({ admin: false, hasEmployee: true });
    expect(mine.roles).toMatchObject({ production: true, owner: false, sales: false });
    expect(odoo.calls.some((c) => c.model === 'hr.employee.public')).toBe(true);
  });

  test('a login with no Employee has no role, and says why', async () => {
    const { odoo } = bakery();
    const u = odoo.addUser({ login: 'new@example.com' });
    const mine = await readMyRoles(await signIn(odoo, u.login));
    expect(mine.hasEmployee).toBe(false);
    expect(Object.values(mine.roles).some(Boolean)).toBe(false);
  });

  test('the owner sets roles as Employee tags, keeps other tags, and makes a tag only when first needed', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const bea = (await listPeople(c)).find((p) => p.name === 'Bea Baker')!;
    expect(bea.login).toBe('baker@example.com');
    const tagsBefore = odoo.tables['hr.employee.category']!.length;
    const got = await saveRoles(c, bea.id, { ...bea.roles, production: false, shipping: true });
    expect(got).toMatchObject({ production: false, shipping: true });
    const row = odoo.tables['hr.employee']!.find((e) => e.id === bea.id)!;
    const names = (row.category_ids as number[]).map((id) => odoo.tables['hr.employee.category']!.find((t) => t.id === id)!.name);
    expect(names.sort()).toEqual(['Regular hours', 'Shipping and packaging']);
    expect(odoo.tables['hr.employee.category']!.length).toBe(tagsBefore + 1);
    // Taking a role off never deletes the tag itself.
    await saveRoles(c, bea.id, { ...got, shipping: false });
    expect(odoo.tables['hr.employee.category']!.some((t) => t.name === 'Shipping and packaging')).toBe(true);
  });

  test('nothing is written when nothing changed', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const bea = (await listPeople(c)).find((p) => p.name === 'Bea Baker')!;
    await saveRoles(c, bea.id, bea.roles);
    expect(odoo.calls.filter((x) => x.method === 'write' || x.method === 'create')).toEqual([]);
  });
});

describe('adding employees', () => {
  test('the owner adds a person with a new sign-in and roles in one go', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const p = await createEmployee(c, { name: 'Cam Cook', jobTitle: 'Baker', workEmail: 'cam@work.com', workPhone: '555', workMobile: '556', login: ' Cam@Example.com ', roles: { ...NO_ROLES, production: true, sales: true } });
    expect(p).toMatchObject({ name: 'Cam Cook', login: 'cam@example.com' });
    expect(p.roles).toMatchObject({ production: true, sales: true, owner: false });
    const row = odoo.tables['hr.employee']!.find((e) => e.id === p.id)!;
    expect(row).toMatchObject({ job_title: 'Baker', work_email: 'cam@work.com', work_phone: '555', mobile_phone: '556' });
    expect(odoo.users.some((u) => u.login === 'cam@example.com' && u.groups.includes('mrp.group_mrp_user') && !u.groups.includes('base.group_system'))).toBe(true);
  });

  test('no sign-in email makes just the employee; a blank name or bad email is refused before anything is made', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const before = odoo.tables['hr.employee']!.length;
    await expect(createEmployee(c, { name: ' ', roles: NO_ROLES })).rejects.toThrow(/name/);
    await expect(createEmployee(c, { name: 'X', login: 'nope', roles: NO_ROLES })).rejects.toThrow(/email/);
    expect(odoo.tables['hr.employee']!.length).toBe(before);
    const p = await createEmployee(c, { name: 'Dee Driver', roles: NO_ROLES });
    expect(p.login).toBe('');
  });

  test('an existing Odoo user is linked, but one that already has an employee is refused', async () => {
    const { odoo, owner, baker } = bakery();
    const c = await signIn(odoo, owner.login);
    const u = odoo.addUser({ login: 'eve@example.com' });
    const users = odoo.users.length;
    const p = await createEmployee(c, { name: 'Eve', login: 'eve@example.com', roles: NO_ROLES });
    expect(p.login).toBe('eve@example.com');
    expect(odoo.users.length).toBe(users);
    await expect(createEmployee(c, { name: 'Other', login: baker.login, roles: NO_ROLES })).rejects.toThrow(/already belongs to/);
    expect(u.id).toBeGreaterThan(0);
  });

  test('a login is linked to an employee that has none, and an invite can be sent', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const none = await createEmployee(c, { name: 'Fay', roles: NO_ROLES });
    const linked = await linkLogin(c, none, 'fay@example.com');
    expect(linked.login).toBe('fay@example.com');
    await sendInvite(c, linked.userId!);
    expect(odoo.calls.some((x) => x.model === 'res.users' && x.method === 'action_reset_password')).toBe(true);
  });
});

describe('a dropped connection is not "no roles"', () => {
  test('reading roles fails loudly when the network drops, instead of answering none', async () => {
    const { odoo, baker } = bakery();
    const flaky: typeof odoo.fetch = (async (url: string, init: any) => {
      if (String(init?.body).includes('hr.employee.public')) throw new Error('offline');
      return odoo.fetch(url, init);
    }) as never;
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: baker.login }, 'key');
    const bad = new OdooClient(flaky, c.session, 'key', 'jsonrpc');
    await expect(readMyRoles(bad)).rejects.toThrow(/reach Odoo/);
  });
});

describe('roles give Odoo access too', () => {
  test('saving roles adds and removes the matching Odoo groups, and leaves other groups alone', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const p = await createEmployee(c, { name: 'Gus', login: 'gus@example.com', roles: { ...NO_ROLES, production: true, sales: true } });
    const u = odoo.users.find((x) => x.login === 'gus@example.com')!;
    u.groups.push('some.other_group');
    expect(u.groups).toEqual(expect.arrayContaining(['mrp.group_mrp_user', 'sales_team.group_sale_salesman_all_leads', 'point_of_sale.group_pos_user']));
    await saveRoles(c, p.id, { ...NO_ROLES, inventory: true, shipping: true });
    expect(u.groups.sort()).toEqual(['sales_team.group_sale_salesman', 'some.other_group', 'stock.group_stock_user']);
  });

  test('Owner gives the administrator group, but the signed-in owner and the last administrator keep theirs', async () => {
    const { odoo, owner } = bakery();
    const c = await signIn(odoo, owner.login);
    const me = (await listPeople(c)).find((x) => x.login === owner.login);
    if (me) {
      await saveRoles(c, me.id, NO_ROLES);
      expect(owner.groups).toContain('base.group_system');
    }
    const p = await createEmployee(c, { name: 'Hal', login: 'hal@example.com', roles: { ...NO_ROLES, owner: true } });
    const hal = odoo.users.find((x) => x.login === 'hal@example.com')!;
    expect(hal.groups).toContain('base.group_system');
    await saveRoles(c, p.id, NO_ROLES);
    expect(hal.groups).not.toContain('base.group_system');
  });

  test('the confirm line says what changes', () => {
    expect(accessSummary({ ...NO_ROLES, production: true }, NO_ROLES)).toBe('Gives Odoo access: Manufacturing user.');
    expect(accessSummary(NO_ROLES, { ...NO_ROLES, inventory: true })).toBe('Takes away Odoo access: Inventory user.');
  });
});
