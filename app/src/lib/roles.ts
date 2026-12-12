/**
 * Who does what in the app: Owner, Production, Inventory, Sales, and
 * Shipping and packaging. One person can hold several.
 *
 * Roles live in Odoo, as tags on the person's Employee record (Employees app,
 * the "Tags" field, model hr.employee.category). The app reads them through
 * the Employee linked to the signed-in user. Odoo administrators (Settings
 * access) are always Owner, so the owner can never lock themselves out.
 *
 * A role only decides which screens the app shows. What a person may change
 * is still decided by their Odoo access rights; Odoo refuses anything else.
 *
 * The app never creates or changes tags by itself. In the management area the
 * owner can tick roles for a person, which adds or removes that tag on their
 * Employee in Odoo (and makes the tag the first time it's used).
 *
 * Kept free of React; the client is passed in, so tests use a fake.
 */
import { m2oId, OdooError, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call' | 'session' | 'hasGroup'>;

export type RoleId = 'owner' | 'production' | 'inventory' | 'sales' | 'shipping';

export const ROLES: { id: RoleId; label: string; tag: string; detail: string; also: string[] }[] = [
  { id: 'owner', label: 'Owner', tag: 'Owner', detail: 'Everything, plus the management area', also: [] },
  { id: 'production', label: 'Production', tag: 'Production', detail: "Today's batches, ingredients used, batch numbers and use-by dates", also: [] },
  { id: 'inventory', label: 'Inventory', tag: 'Inventory', detail: 'Stock counts, moving stock, low stock and close to use-by', also: [] },
  { id: 'sales', label: 'Sales', tag: 'Sales', detail: 'Market sales, customers and past orders', also: [] },
  { id: 'shipping', label: 'Shipping and packaging', tag: 'Shipping and packaging', detail: 'Packing website orders, delivery and pickup', also: ['Shipping', 'Packaging'] },
];

export const ROLE_IDS: RoleId[] = ROLES.map((r) => r.id);

export type Roles = Record<RoleId, boolean>;

export const NO_ROLES: Roles = { owner: false, production: false, inventory: false, sales: false, shipping: false };

const norm = (s: string) => s.trim().toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');

/** Which role a tag name means, if any. Case and "&" vs "and" don't matter. */
export function roleOfTag(name: string): RoleId | null {
  const n = norm(name);
  for (const r of ROLES) if (norm(r.tag) === n || r.also.some((a) => norm(a) === n)) return r.id;
  return null;
}

export function rolesFromTags(names: string[], admin: boolean): Roles {
  const out: Roles = { ...NO_ROLES };
  for (const n of names) {
    const r = roleOfTag(n);
    if (r) out[r] = true;
  }
  if (admin) out.owner = true;
  return out;
}

/** What the screens use: the owner sees everything. */
export function canSee(roles: Roles, area: RoleId): boolean {
  return roles.owner || roles[area];
}

export const hasAnyRole = (roles: Roles) => ROLE_IDS.some((r) => roles[r]);

/** "Production, Sales" for the screen. */
export function roleNames(roles: Roles): string {
  return ROLES.filter((r) => roles[r.id]).map((r) => r.label).join(', ');
}

export interface MyRoles {
  roles: Roles;
  /** An Odoo administrator: always Owner. */
  admin: boolean;
  /** False when this login has no Employee record, so roles can't be read from tags. */
  hasEmployee: boolean;
  /** False when the Employees app isn't there or this person can't read it. */
  employeesApp: boolean;
}

async function tagNames(c: Client, ids: number[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = (await c.call('hr.employee.category', 'read', [ids], { fields: ['name'] })) as { name?: unknown }[];
  return rows.map((r) => (typeof r.name === 'string' ? r.name : '')).filter(Boolean);
}

/**
 * The signed-in person's roles. Reads their own Employee (in their company)
 * through hr.employee.public when they can't read hr.employee, since staff
 * often can only see the public profile.
 */
export const readMyRoles = (c: Client): Promise<MyRoles> => readTagRoles(c);

async function readTagRoles(c: Client): Promise<MyRoles> {
  const admin = await c.hasGroup('base.group_system');
  for (const model of ['hr.employee', 'hr.employee.public']) {
    try {
      // The public profile has no tags field in Odoo, so only ask for them on the full Employee.
      const fields = model === 'hr.employee' ? ['category_ids', 'company_id'] : ['company_id'];
      const rows = (await c.call(model, 'search_read', [[['user_id', '=', c.session.uid]]], { fields, limit: 5 })) as { category_ids?: unknown; company_id?: unknown }[];
      const mine = rows.find((r) => !c.session.companyId || m2oId(r.company_id) === c.session.companyId) ?? rows[0];
      if (!mine) return { roles: rolesFromTags([], admin), admin, hasEmployee: false, employeesApp: true };
      if (model === 'hr.employee') {
        const ids = Array.isArray(mine.category_ids) ? (mine.category_ids as number[]) : [];
        return { roles: rolesFromTags(await tagNames(c, ids), admin), admin, hasEmployee: true, employeesApp: true };
      }
      // Staff can't read their own tags on the Employee (Odoo hides them), but can read the tags themselves: ask which tags list them.
      const tags = (await c.call('hr.employee.category', 'search_read', [[['employee_ids.user_id', '=', c.session.uid]]], { fields: ['name'] })) as { name?: unknown }[];
      const names = tags.map((t) => (typeof t.name === 'string' ? t.name : '')).filter(Boolean);
      return { roles: rolesFromTags(names, admin), admin, hasEmployee: true, employeesApp: true };
    } catch (e) {
      // A dropped connection is not "no roles": say so, so the phone keeps the roles it has saved.
      if (e instanceof OdooError && e.kind === 'network') throw e;
      // No rights on this model: try the public profile next.
    }
  }
  return { roles: rolesFromTags([], admin), admin, hasEmployee: false, employeesApp: false };
}

/* ------------------------------------------------ Owner: people and roles */

export interface Person {
  /** hr.employee id. */
  id: number;
  /** The Odoo user linked to this employee, 0 when none. */
  userId?: number;
  name: string;
  /** The Odoo login linked to this employee, '' when none (they can't sign in to the app). */
  login: string;
  roles: Roles;
}

/** Every active employee and the roles their tags give. Owner only (needs Employees rights). */
export async function listPeople(c: Client): Promise<Person[]> {
  const rows = (await c.call('hr.employee', 'search_read', [[['active', '=', true]]], { fields: ['name', 'category_ids', 'user_id'], order: 'name asc', limit: 300 })) as Record<string, unknown>[];
  const allTagIds = [...new Set(rows.flatMap((r) => (Array.isArray(r.category_ids) ? (r.category_ids as number[]) : [])))];
  const tags = allTagIds.length ? ((await c.call('hr.employee.category', 'read', [allTagIds], { fields: ['name'] })) as { id: number; name?: unknown }[]) : [];
  const tagName = new Map(tags.map((t) => [t.id, typeof t.name === 'string' ? t.name : '']));
  const userIds = [...new Set(rows.map((r) => m2oId(r.user_id)).filter(Boolean))];
  const users = userIds.length ? ((await c.call('res.users', 'read', [userIds], { fields: ['login'] })) as { id: number; login?: unknown }[]) : [];
  const loginOf = new Map(users.map((u) => [u.id, typeof u.login === 'string' ? u.login : '']));
  const people: Person[] = rows
    .map((r) => ({
      id: r.id as number,
      userId: m2oId(r.user_id),
      name: typeof r.name === 'string' ? r.name : '',
      login: loginOf.get(m2oId(r.user_id)) ?? '',
      roles: rolesFromTags((Array.isArray(r.category_ids) ? (r.category_ids as number[]) : []).map((id) => tagName.get(id) ?? ''), false),
    }))
    .filter((p) => p.name);
  return people;
}

/** The tag id for a role, making the tag in Odoo only when `create` is true and it isn't there. */
async function tagFor(c: Client, role: RoleId, create: boolean): Promise<number[]> {
  const info = ROLES.find((r) => r.id === role)!;
  const names = [info.tag, ...info.also];
  const found = (await c.call('hr.employee.category', 'search_read', [[['name', 'in', names]]], { fields: ['name'] })) as { id: number; name?: unknown }[];
  const ids = found.filter((t) => typeof t.name === 'string' && roleOfTag(t.name) === role).map((t) => t.id);
  if (ids.length || !create) return ids;
  const id = (await c.call('hr.employee.category', 'create', [{ name: info.tag }])) as number;
  return typeof id === 'number' ? [id] : [];
}

/**
 * Sets one person's roles by adding or removing their role tags in Odoo. Only
 * the roles that change are touched; other tags on the employee stay. Reads
 * the person back afterwards so a change Odoo quietly refused isn't reported
 * as saved. Returns the roles Odoo now shows.
 */
export async function saveRoles(c: Client, employeeId: number, want: Roles): Promise<Roles> {
  const [row] = (await c.call('hr.employee', 'read', [[employeeId]], { fields: ['category_ids'] })) as { category_ids?: unknown }[];
  const held = new Set(Array.isArray(row?.category_ids) ? (row!.category_ids as number[]) : []);
  const names = await tagNames(c, [...held]);
  const now = rolesFromTags(names, false);
  const cmds: [number, number][] = [];
  for (const id of ROLE_IDS) {
    if (want[id] === now[id]) continue;
    const tags = await tagFor(c, id, want[id]);
    if (want[id]) cmds.push([4, tags[0]!]);
    else for (const t of tags) if (held.has(t)) cmds.push([3, t]);
  }
  if (cmds.length) await c.call('hr.employee', 'write', [[employeeId], { category_ids: cmds }]);
  const [after] = (await c.call('hr.employee', 'read', [[employeeId]], { fields: ['category_ids'] })) as { category_ids?: unknown }[];
  const got = rolesFromTags(await tagNames(c, Array.isArray(after?.category_ids) ? (after!.category_ids as number[]) : []), false);
  for (const r of ROLES) if (got[r.id] !== want[r.id]) throw new Error(`Odoo did not keep the ${r.label} change. Check the employee's Tags in Odoo's Employees app.`);
  // The matching Odoo access, so the role works in Odoo too. Only when the employee has a login.
  const [who] = (await c.call('hr.employee', 'read', [[employeeId]], { fields: ['user_id'] })) as { user_id?: unknown }[];
  const userId = m2oId(who?.user_id);
  if (userId) await syncAccess(c, userId, want);
  return got;
}

/* ------------------------------------------------ Owner: add an employee */

export interface NewEmployee {
  name: string;
  jobTitle?: string;
  workEmail?: string;
  workPhone?: string;
  workMobile?: string;
  /** The sign-in email. Empty: the person gets no sign-in yet. */
  login?: string;
  roles: Roles;
}

const clean = (s?: string) => (s ?? '').trim();

/**
 * Finds the Odoo user with this sign-in email, or makes one (a normal staff
 * user, no admin rights). Refuses a user that already belongs to another employee.
 */
async function userForLogin(c: Client, login: string, exceptEmployee: number, name: string): Promise<number> {
  const found = (await c.call('res.users', 'search_read', [[['login', '=', login]]], { fields: ['login'], limit: 1 })) as { id: number }[];
  let uid = found[0]?.id;
  if (uid) {
    const taken = (await c.call('hr.employee', 'search_read', [[['user_id', '=', uid]]], { fields: ['name'], limit: 5 })) as { id: number; name?: unknown }[];
    const other = taken.find((e) => e.id !== exceptEmployee);
    if (other) throw new Error(`${login} already belongs to ${typeof other.name === 'string' ? other.name : 'another employee'}.`);
    return uid;
  }
  uid = (await c.call('res.users', 'create', [{ name, login, email: login }])) as number;
  if (typeof uid !== 'number') throw new Error('Odoo did not make the sign-in.');
  return uid;
}

/** True when the text looks like an email address. */
export const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

/**
 * Adds a person in Odoo: their Employee (the same basic fields as Odoo's
 * Employee form), a sign-in when an email is given (an existing Odoo user with
 * that email is linked; otherwise one is made), and their roles as tags.
 * Returns the person as Odoo now shows them.
 */
export async function createEmployee(c: Client, input: NewEmployee): Promise<Person> {
  const name = clean(input.name);
  if (!name) throw new Error('Type the person’s name.');
  const login = clean(input.login).toLowerCase();
  if (login && !looksLikeEmail(login)) throw new Error('The sign-in email doesn’t look right.');
  // Check the sign-in before making anything, so a refusal leaves nothing behind.
  let userId = 0;
  if (login) userId = await userForLogin(c, login, 0, name);
  const vals: Record<string, unknown> = { name };
  if (clean(input.jobTitle)) vals.job_title = clean(input.jobTitle);
  if (clean(input.workEmail)) vals.work_email = clean(input.workEmail);
  if (clean(input.workPhone)) vals.work_phone = clean(input.workPhone);
  if (clean(input.workMobile)) vals.mobile_phone = clean(input.workMobile);
  // Odoo may already have made an Employee for a brand new user; use it instead of making a second.
  let id = 0;
  if (userId) {
    const mine = (await c.call('hr.employee', 'search_read', [[['user_id', '=', userId]]], { fields: ['name'], limit: 1 })) as { id: number }[];
    if (mine[0]) {
      id = mine[0].id;
      await c.call('hr.employee', 'write', [[id], vals]);
    } else vals.user_id = userId;
  }
  if (!id) id = (await c.call('hr.employee', 'create', [vals])) as number;
  if (typeof id !== 'number') throw new Error('Odoo did not make the employee.');
  if (ROLE_IDS.some((r) => input.roles[r])) await saveRoles(c, id, input.roles);
  const person = (await listPeople(c)).find((p) => p.id === id);
  if (!person) throw new Error('Odoo made the employee but the app could not read it back. Tap Read again from Odoo.');
  return person;
}

/** Gives an Employee that has no sign-in one: links the Odoo user with this email, or makes it. */
export async function linkLogin(c: Client, employee: Person, login: string): Promise<Person> {
  const email = clean(login).toLowerCase();
  if (!looksLikeEmail(email)) throw new Error('The sign-in email doesn’t look right.');
  const userId = await userForLogin(c, email, employee.id, employee.name);
  await c.call('hr.employee', 'write', [[employee.id], { user_id: userId }]);
  const person = (await listPeople(c)).find((p) => p.id === employee.id);
  if (!person?.login) throw new Error('Odoo did not keep the link. Check the User on the Employee in Odoo.');
  return person;
}

/** Asks Odoo to email this person its invite, so they can pick a password. Odoo sends the email. */
export async function sendInvite(c: Client, userId: number): Promise<void> {
  await c.call('res.users', 'action_reset_password', [[userId]]);
}

/* ------------------------------------------------ Odoo access that goes with each role */

/**
 * The Odoo access groups each role gives, so the person can really do the work
 * in Odoo too (not only see the screens). A group whose app isn't installed is skipped.
 */
export const ROLE_ACCESS: Record<RoleId, { xmlid: string; label: string }[]> = {
  owner: [{ xmlid: 'base.group_system', label: 'Settings (administrator)' }],
  production: [{ xmlid: 'mrp.group_mrp_user', label: 'Manufacturing user' }],
  inventory: [{ xmlid: 'stock.group_stock_user', label: 'Inventory user' }],
  sales: [
    { xmlid: 'sales_team.group_sale_salesman_all_leads', label: 'Sales, all documents' },
    { xmlid: 'point_of_sale.group_pos_user', label: 'Point of Sale user' },
  ],
  shipping: [
    { xmlid: 'stock.group_stock_user', label: 'Inventory user' },
    { xmlid: 'sales_team.group_sale_salesman', label: 'Sales user' },
  ],
};

/** The access groups (by name) that saving these roles would add or take away, for the "are you sure" line. */
export function accessSummary(want: Roles, had: Roles): string {
  const names = (r: Roles) => new Set(ROLE_IDS.filter((id) => r[id]).flatMap((id) => ROLE_ACCESS[id].map((g) => g.label)));
  const w = names(want);
  const h = names(had);
  const add = [...w].filter((x) => !h.has(x));
  const drop = [...h].filter((x) => !w.has(x));
  return [add.length ? `Gives Odoo access: ${add.join(', ')}.` : '', drop.length ? `Takes away Odoo access: ${drop.join(', ')}.` : ''].filter(Boolean).join(' ');
}

async function groupIds(c: Client, xmlids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const x of xmlids) {
    const [module, name] = x.split('.');
    const rows = (await c.call('ir.model.data', 'search_read', [[['model', '=', 'res.groups'], ['module', '=', module], ['name', '=', name]]], { fields: ['res_id'], limit: 1 })) as { res_id?: number }[];
    if (typeof rows[0]?.res_id === 'number') out.set(x, rows[0].res_id);
  }
  return out;
}

/**
 * Makes the person's Odoo user hold the access groups their roles need, and
 * drops the ones only a removed role needed. Groups outside this list are left
 * alone. Never takes administrator rights from the signed-in person or from the
 * last administrator. Reads back so a refused change isn't reported as saved.
 */
export async function syncAccess(c: Client, userId: number, want: Roles): Promise<void> {
  const managed = [...new Set(ROLE_IDS.flatMap((r) => ROLE_ACCESS[r].map((g) => g.xmlid)))];
  const needed = new Set(ROLE_IDS.filter((r) => want[r]).flatMap((r) => ROLE_ACCESS[r].map((g) => g.xmlid)));
  const ids = await groupIds(c, managed);
  const [row] = (await c.call('res.users', 'read', [[userId]], { fields: ['group_ids'] })) as { group_ids?: unknown }[];
  const held = new Set(Array.isArray(row?.group_ids) ? (row!.group_ids as number[]) : []);
  const cmds: [number, number][] = [];
  for (const x of managed) {
    const gid = ids.get(x);
    if (!gid) continue;
    if (needed.has(x) && !held.has(gid)) cmds.push([4, gid]);
    if (!needed.has(x) && held.has(gid)) {
      if (x === 'base.group_system') {
        if (userId === c.session.uid) continue;
        const admins = (await c.call('res.users', 'search_count', [[['group_ids', 'in', [gid]], ['active', '=', true]]])) as number;
        if (admins <= 1) continue;
      }
      cmds.push([3, gid]);
    }
  }
  if (!cmds.length) return;
  await c.call('res.users', 'write', [[userId], { group_ids: cmds }]);
  const [after] = (await c.call('res.users', 'read', [[userId]], { fields: ['group_ids'] })) as { group_ids?: unknown }[];
  const now = new Set(Array.isArray(after?.group_ids) ? (after!.group_ids as number[]) : []);
  for (const [op, gid] of cmds) if (op === 4 && !now.has(gid)) throw new Error('Odoo did not give the access. The roles are saved as tags; set the access on the user in Odoo (Settings, Users).');
}
