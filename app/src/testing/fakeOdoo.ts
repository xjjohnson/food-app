/**
 * A small pretend Odoo 19 for tests: answers /jsonrpc like the real one for
 * sign-in, version and the model calls the app makes (search_read, read,
 * search_count, create, write, has_group, message_post, fields_get), over
 * plain in-memory tables. `offline = true` makes every call fail like no signal.
 */
import { MODEL_ARGS, RECORD_ARGS } from '../lib/json2';
import type { Fetch } from '../lib/odoo';

type Rec = Record<string, unknown> & { id: number };

export interface FakeUser {
  id: number;
  login: string;
  key: string;
  name: string;
  groups: string[];
  company: number;
  partner: number;
}

export class FakeOdoo {
  db = 'food-test';
  offline = false;
  version = '19.0';
  /** Called for every model call, to look at what the app sent. */
  calls: { model: string; method: string; args: unknown[]; kwargs: Record<string, unknown>; uid: number }[] = [];
  /** Model calls Odoo refuses with this message: "model.method" -> message. */
  refuse: Record<string, string> = {};
  users: FakeUser[] = [];
  tables: Record<string, Rec[]> = {
    'res.company': [{ id: 1, name: 'Hivemind Bakery', logo_web: 'iVBORw0KGgoAAAANSUhEUg==', currency_id: [1, 'USD'], primary_color: '#C2185B', secondary_color: '#FFC107' }],
    'res.currency': [{ id: 1, name: 'USD', symbol: '$' }],
    'res.partner': [],
    'hr.employee': [],
    'mail.activity': [],
    'hr.employee.category': [],
    'mail.message': [],
    'mrp.bom': [],
    'mrp.bom.line': [],
    'mrp.production': [],
    'stock.move': [],
    'stock.lot': [],
    'stock.picking': [],
    'stock.move.line': [],
    'stock.quant': [],
    'stock.scrap': [],
    'product.template': [],
    'product.category': [],
    'uom.uom': [],
    'account.tax': [],
    'pos.config': [],
    'pos.payment.method': [],
    'stock.warehouse.orderpoint': [],
    'purchase.order': [],
    'product.supplierinfo': [],
    'product.product': [],
    'ir.module.module': ['mrp', 'stock', 'sale_management', 'website_sale', 'purchase', 'point_of_sale', 'hr', 'contacts', 'product_expiry'].map((name, i) => ({ id: i + 1, name, state: 'installed' })),
  };
  /** Which of these fields this pretend Odoo has (to test an Odoo that lacks one). */
  batchFields = ['lot_producing_ids', 'qty_producing', 'move_raw_ids'];
  /** Fields a test says Odoo has, for models whose fields_get is built from rows. */
  declared: Record<string, string[]> = {};
  /** True to behave like Odoo 18 and older, whose name search takes `args` instead of `domain`. */
  oldNameSearch = false;
  /** Field details (label, type, relation) for fields_get with attributes, by model and field. */
  fieldInfo: Record<string, Record<string, { string?: string; type?: string; relation?: string }>> = {};
  productFields = ['expiration_time', 'free_qty'];
  templateFields = ['expiration_time', 'list_price'];
  private nextId = 100;
  /**
   * The FS Crew add-on's status answer, or null for an Odoo without it. Set
   * `addon = fsCrewAddon(['settings', ...])` to switch features on.
   */
  addon: Record<string, unknown> | null = null;
  /** True to refuse System Parameters to anyone but an administrator, as real Odoo does. */
  paramsAdminOnly = false;
  private addonRequests = new Map<string, unknown>();
  /** False to behave like an Odoo without the food_test_reset addon. */
  cleanupAddon = true;
  /** Cleanup mode (switched on by typing the database name) and what the last clean-up removed. */
  cleanupArmed = false;
  cleanedAreas: string[] = [];

  /** The food_test_reset addon: counts, cleanup mode, and deleting by area. */
  private cleanup(user: FakeUser, method: string, args: unknown[]): unknown {
    const fail = (message: string) => { throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message } }; };
    if (!this.cleanupAddon) throw { message: 'Odoo Server Error', data: { name: 'KeyError', message: "Object food.test.reset doesn't exist" } };
    if (!user.groups.includes('base.group_system')) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessError', message: 'Only an Odoo administrator can clean up data.' } };
    const areas: Record<string, { label: string; model: string }[]> = {
      pos: [{ label: 'Orders', model: 'pos.order' }],
      sales: [{ label: 'Sales orders', model: 'sale.order' }],
      purchases: [{ label: 'Purchase orders', model: 'purchase.order' }],
      accounting: [{ label: 'Invoices, bills and entries', model: 'account.move' }],
      stock: [{ label: 'Batches (MOs)', model: 'mrp.production' }, { label: 'Lots', model: 'stock.lot' }],
    };
    const names: Record<string, string> = { pos: 'Point of Sale', sales: 'Sales', purchases: 'Purchases', accounting: 'Invoices and payments', stock: 'Batches and stock' };
    if (method === 'preview')
      return { database: this.db, armed: this.cleanupArmed, seconds_left: this.cleanupArmed ? 900 : 0, last_run: '', areas: Object.entries(areas).map(([id, rows]) => ({ id, label: names[id], counts: rows.map((r) => ({ label: r.label, count: (this.tables[r.model] ?? []).length })) })) };
    if (method === 'arm') {
      if (args[0] !== this.db) fail('The database name you typed does not match. Nothing was changed.');
      this.cleanupArmed = true;
      return { armed: true, seconds_left: 900 };
    }
    if (method === 'disarm') {
      this.cleanupArmed = false;
      return { armed: false };
    }
    if (method === 'run') {
      if (args[1] !== this.db) fail('The database name you typed does not match. Nothing was changed.');
      if (!this.cleanupArmed) fail('Cleanup mode is off. Switch it on first.');
      this.cleanupArmed = false;
      for (const a of args[0] as string[]) {
        this.cleanedAreas.push(a);
        for (const r of areas[a] ?? []) this.tables[r.model] = [];
      }
      return { done: args[0], removed: {} };
    }
    throw { message: 'Odoo Server Error', data: { name: 'AttributeError', message: `The method ${method} does not exist on food.test.reset` } };
  }

  /** A batch (manufacturing order) made from a recipe: draft, with one ingredient line per recipe line. */
  private createBatch(vals: Record<string, unknown>): number {
    const bom = this.tables['mrp.bom']!.find((b) => b.id === vals.bom_id);
    const n = this.tables['mrp.production']!.length + 1;
    const id = this.create('mrp.production', { name: `WH/MO/${String(n).padStart(5, '0')}`, state: 'draft', ...vals, product_id: [vals.product_id, 'Product'] });
    const mo = this.tables['mrp.production']!.find((r) => r.id === id)!;
    const scale = (vals.product_qty as number) / ((bom?.product_qty as number) || 1);
    const moves: number[] = [];
    for (const l of this.tables['mrp.bom.line']!.filter((x) => x.bom_id === bom?.id))
      moves.push(this.create('stock.move', { raw_material_production_id: id, product_id: l.product_id, product_uom_qty: (l.product_qty as number) * scale, state: 'draft' }));
    mo.move_raw_ids = moves;
    return id;
  }

  addUser(u: Partial<FakeUser> & { login: string }): FakeUser {
    const id = u.id ?? this.nextId++;
    const partner = this.create('res.partner', { name: u.name ?? u.login });
    const user: FakeUser = { id, key: 'key', name: u.login, groups: [], company: 1, partner, ...u };
    this.users.push(user);
    return user;
  }

  /** An employee linked to the user, with these tag names (made if missing). */
  addEmployee(name: string, userId: number | false, tags: string[] = []): number {
    const ids = tags.map((t) => this.tables['hr.employee.category']!.find((x) => x.name === t)?.id ?? this.create('hr.employee.category', { name: t }));
    return this.create('hr.employee', { name, user_id: userId ? [userId, name] : false, category_ids: ids, company_id: [1, 'Hivemind Bakery'], active: true });
  }

  create(model: string, vals: Record<string, unknown>): number {
    const id = this.nextId++;
    (this.tables[model] ??= []).push({ id, ...vals });
    return id;
  }

  private match(r: Rec, domain: unknown[]): boolean {
    // Odoo's prefix operators: '|' (or), '&' (and); terms with none are and-ed.
    const pos = { i: 0 };
    const term = (): boolean => {
      const d = domain[pos.i++];
      if (d === '|') {
        const a = term();
        const b = term();
        return a || b;
      }
      if (d === '&') {
        const a = term();
        const b = term();
        return a && b;
      }
      return this.matchTerm(r, d);
    };
    let ok = true;
    while (pos.i < domain.length) ok = term() && ok;
    return ok;
  }

  private matchTerm(r: Rec, d: unknown): boolean {
    return [d].every((d) => {
      if (!Array.isArray(d)) return true;
      const [f, op, v] = d as [string, string, unknown];
      if (f.includes('.')) return true; // paths through other tables aren't pretended
      const raw = r[f];
      const many = ['category_id', 'category_ids', 'lot_producing_ids', 'move_line_ids', 'move_raw_ids'].includes(f);
      const val = Array.isArray(raw) && typeof raw[0] === 'number' && !many ? raw[0] : raw;
      if (op === '=') return v === false ? !val : val === v;
      if (op === '!=') return v === false ? !!val && !(Array.isArray(val) && !val.length) : val !== v;
      if (op === 'child_of') return Array.isArray(v) ? (v as number[]).includes(val as number) : val === v;
      if (op === 'not in') return !(v as unknown[]).includes(val);
      if (op === 'in') return many && Array.isArray(val) ? (val as unknown[]).some((x) => (v as unknown[]).includes(x)) : (v as unknown[]).includes(val);
      if (op === '<=' || op === '<' || op === '>' || op === '>=') {
        if (val === false || val === undefined || val === null) return false;
        const a = val as string | number;
        const b = v as string | number;
        return op === '<=' ? a <= b : op === '<' ? a < b : op === '>' ? a > b : a >= b;
      }
      if (op === '=like') return typeof val === 'string' && val.startsWith(String(v).replace(/%$/, ''));
      if (op === '=ilike') return typeof val === 'string' && val.toLowerCase() === String(v).toLowerCase();
      if (op === 'ilike') return typeof val === 'string' && val.toLowerCase().includes(String(v).toLowerCase());
      return true;
    });
  }

  private pick(r: Rec, fields?: string[]) {
    if (!fields) return { ...r };
    const out: Rec = { id: r.id };
    for (const f of fields) out[f] = r[f] ?? false;
    return out;
  }

  /** Turns plain ids in product and unit fields into the [id, name] pairs Odoo sends back. */
  private pairs(vals: Record<string, unknown>): Record<string, unknown> {
    const out = { ...vals };
    if (typeof out.product_id === 'number') out.product_id = [out.product_id, String(this.tables['product.product']!.find((x) => x.id === out.product_id)?.name ?? '')];
    for (const f of ['product_uom_id', 'product_uom'])
      if (typeof out[f] === 'number') out[f] = [out[f], String((this.tables['uom.uom'] ?? []).find((x) => x.id === out[f])?.name ?? '')];
    return out;
  }

  private createBomLine(model: string, vals: Record<string, unknown>): number {
    const prod = this.tables['product.product']!.find((x) => x.id === vals.product_id);
    const uom = (this.tables['uom.uom'] ?? []).find((x) => x.id === vals.product_uom_id);
    const id = this.create(model, { ...vals, product_id: [vals.product_id, prod?.name ?? ''], ...(vals.product_uom_id ? { product_uom_id: [vals.product_uom_id, String(uom?.name ?? '')] } : {}) });
    const bom = this.tables['mrp.bom']!.find((b) => b.id === vals.bom_id);
    const field = model === 'mrp.bom.line' ? 'bom_line_ids' : 'byproduct_ids';
    if (bom) bom[field] = [...((bom[field] as number[]) ?? []), id];
    return id;
  }

  /** What the add-on's one-call actions did, for tests. */
  receivedByAddon: { product_id: number; qty: number; lot?: string; use_by?: string }[] = [];
  movedByAddon: { product: number; qty: number; from: number; to: number; lot: number | null }[] = [];
  /** Every add-on save as [model, method, request id]. */
  addonCalls: { model: string; method: string; requestId: string }[] = [];

  /** The food add-on's record calls. Undefined when the call is not one of them. */
  private foodAddon(user: FakeUser, model: string, method: string, args: unknown[], kw: Record<string, unknown>): unknown {
    const rid = typeof kw.request_id === 'string' ? kw.request_id : '';
    const once = (fn: () => unknown, key = `${model}.${method}`) => {
      if (rid && this.addonRequests.has(`${key}:${rid}`)) return this.addonRequests.get(`${key}:${rid}`);
      const out = fn();
      this.addonCalls.push({ model, method, requestId: rid });
      if (rid) this.addonRequests.set(`${key}:${rid}`, out);
      return out;
    };
    const need = () => {
      if (!this.addon) throw { message: 'Odoo Server Error', data: { name: 'KeyError', message: `Object ${model} doesn't exist` } };
    };
    if (model === 'fs_crew.request.once' && method === 'fs_crew_create_once') {
      need();
      const [id, target, vals] = args as [string, string, Record<string, unknown>];
      const key = `once:${id}`;
      if (this.addonRequests.has(key)) return { id: this.addonRequests.get(key), created: false };
      const made = this.create(target, vals);
      this.addonRequests.set(key, made);
      this.addonCalls.push({ model: target, method: 'create', requestId: id });
      return { id: made, created: true };
    }
    if (model === 'fs_crew.food.batch.step') {
      need();
      const t = (this.tables[model] ??= []);
      if (method === 'food_batch_steps') return t.filter((r) => r.production_id === args[0]).map((r) => ({ step: r.step, sequence: r.sequence, doneBy: r.by, doneAt: '2026-12-04 10:00:00' }));
      if (method === 'food_tick_step')
        return once(() => {
          const [pid, step] = args as [number, string];
          if (kw.done !== false && !t.some((r) => r.production_id === pid && r.step === step)) this.create(model, { production_id: pid, step, sequence: kw.sequence ?? 10, by: user.name });
          return t.filter((r) => r.production_id === pid);
        });
    }
    if (model === 'sale.order' && method === 'food_mark_delivered') {
      need();
      return once(() => {
        const id = (args[0] as number[])[0]!;
        const order = this.tables['sale.order']!.find((o) => o.id === id)!;
        if (!order.fs_crew_delivered_at) {
          for (const p of this.tables['stock.picking']!.filter((x) => x.origin === order.name && x.state !== 'done')) p.state = 'done';
          Object.assign(order, { fs_crew_delivered_at: '2026-12-04 10:00:00', fs_crew_delivered_by_id: [user.id, user.name], fs_crew_picked_up: !!kw.picked_up });
        }
        return { id, deliveredAt: order.fs_crew_delivered_at, deliveredBy: user.name, pickedUp: !!order.fs_crew_picked_up };
      }, 'sale.order.food_mark_delivered');
    }
    if (model === 'fs_crew.food.order.feedback' && method === 'food_save_feedback') {
      need();
      return once(() => {
        const t = (this.tables[model] ??= []);
        const [oid, stars, comment] = args as [number, number, string];
        const old = t.find((r) => r.sale_order_id === oid);
        if (old) Object.assign(old, { stars, comment });
        else this.create(model, { sale_order_id: oid, stars, comment });
        return { stars, comment };
      });
    }
    if (model === 'fs_crew.food.actions') {
      need();
      if (!rid) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'A request id is needed, so a resend never does this twice.' } };
      const T = (m: string) => (this.tables[m] ??= []);
      return once(() => {
        if (method === 'food_receive_and_bill') {
          const [poId, lines, journal] = args as [number, { product_id: number; qty: number; lot?: string; use_by?: string }[], number | null, string];
          const po = T('purchase.order').find((x) => x.id === poId);
          if (!po) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'This purchase order was not found.' } };
          for (const p of T('stock.picking').filter((x) => x.origin === po.name || (po.picking_ids as number[] | undefined)?.includes(x.id))) p.state = 'done';
          const bill = this.create('account.move', { name: `BILL/${poId}`, move_type: 'in_invoice', state: 'posted', payment_state: journal ? 'paid' : 'not_paid', invoice_origin: po.name });
          po.invoice_ids = [...((po.invoice_ids as number[] | undefined) ?? []), bill];
          this.receivedByAddon.push(...lines);
          return { pickingIds: [], bill: { id: bill, name: `BILL/${poId}`, state: 'posted', paymentState: journal ? 'paid' : 'not_paid' }, paymentIds: [] };
        }
        if (method === 'food_deliver_and_pay') {
          const [soId, journal] = args as [number, number | null];
          const so = T('sale.order').find((x) => x.id === soId)!;
          if (!so.fs_crew_delivered_at) Object.assign(so, { fs_crew_delivered_at: '2026-12-04 10:00:00', fs_crew_delivered_by_id: [1, 'x'], fs_crew_picked_up: false });
          let inv = T('account.move').find((m) => m.invoice_origin === so.name && m.move_type === 'out_invoice');
          if (!inv) {
            const id = this.create('account.move', { name: `INV/${soId}`, move_type: 'out_invoice', state: 'posted', payment_state: 'not_paid', invoice_origin: so.name });
            so.invoice_ids = [...((so.invoice_ids as number[] | undefined) ?? []), id];
            inv = T('account.move').find((m) => m.id === id)!;
          }
          if (journal && inv.payment_state !== 'paid') {
            inv.payment_state = 'paid';
            this.create('account.payment', { journal_id: [journal, 'J'], move_id: inv.id });
          }
          return { delivered: {}, invoice: { id: inv.id, paymentState: inv.payment_state }, paymentIds: [] };
        }
        if (method === 'food_apply_count') {
          const q = T('stock.quant').find((x) => x.id === args[0])!;
          q.quantity = args[1];
          return { id: q.id, quantity: q.quantity };
        }
        if (method === 'food_move_stock') {
          const id = this.create('stock.picking', { name: 'WH/INT/1', state: 'done', origin: rid, picking_type_code: 'internal' });
          this.movedByAddon.push({ product: args[0] as number, qty: args[1] as number, from: args[2] as number, to: args[3] as number, lot: (args[4] as number | null) ?? null });
          return { pickingId: id };
        }
        if (method === 'food_set_photo') {
          const [m, id, name, data] = args as [string, number, string, string];
          const rec = T(m).find((x) => x.id === id);
          if (rec && (m === 'product.template' || m === 'product.product' || m === 'res.partner')) {
            rec.image_1920 = data;
            return { model: m, id, attachmentId: false };
          }
          const att = this.create('ir.attachment', { name, res_model: m, res_id: id, datas: data, mimetype: 'image/jpeg' });
          return { model: m, id, attachmentId: att };
        }
        throw { message: 'Odoo Server Error', data: { name: 'AttributeError', message: `The method ${method} does not exist on fs_crew.food.actions` } };
      });
    }
    if (model === 'fs_crew.food.reports' && method === 'food_badge_counts') {
      need();
      this.addonCalls.push({ model, method, requestId: '' });
      const n = (m: string, f: (r: Rec) => boolean) => (this.tables[m] ?? []).filter(f).length;
      return {
        batchesOpen: n('mrp.production', (r) => ['confirmed', 'progress', 'to_close'].includes(String(r.state))),
        toPack: 0,
        toDeliver: 0,
        unpaidInvoices: n('account.move', (r) => r.move_type === 'out_invoice' && r.state === 'posted' && ['not_paid', 'partial'].includes(String(r.payment_state))),
        toReceive: 0,
        kitchenCheckToday: false,
      };
    }
    if (model === 'fs_crew.food.checklist.step' && method === 'food_checklist_template') {
      need();
      return (this.tables[model] ??= []).map((r) => ({ id: r.id, name: r.name }));
    }
    if (model === 'fs_crew.food.event.note') {
      need();
      const t = (this.tables[model] ??= []);
      const notes = (event: string) => {
        const out: Record<string, string> = {};
        for (const r of [...t].reverse()) if (r.event === event) out[r.key as string] ??= r.value as string;
        return out;
      };
      if (method === 'food_event_notes') return notes(args[0] as string);
      if (method === 'food_save_event_note')
        return once(() => {
          this.create(model, { event: args[0], key: args[1], value: args[2] });
          return notes(args[0] as string);
        });
    }
    return undefined;
  }

  private groupNames: string[] = [];
  groupId(xmlid: string): number {
    let i = this.groupNames.indexOf(xmlid);
    if (i < 0) i = this.groupNames.push(xmlid) - 1;
    return 5000 + i;
  }
  groupXmlid(id: number): string {
    return this.groupNames[id - 5000] ?? '';
  }

  private model(uid: number, model: string, method: string, args: unknown[], kw: Record<string, unknown>): unknown {
    this.calls.push({ model, method, args, kwargs: kw, uid });
    const why = this.refuse[`${model}.${method}`];
    if (why) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: why } };
    const user = this.users.find((u) => u.id === uid)!;
    if (model === 'ir.model.data' && method === 'search_read' && JSON.stringify(args[0]).includes('res.groups')) {
      const dom = args[0] as [string, string, string][];
      const mod = dom.find((d) => d[0] === 'module')![2];
      const name = dom.find((d) => d[0] === 'name')![2];
      return [{ id: 1, res_id: this.groupId(`${mod}.${name}`) }];
    }
    if (model === 'res.users') {
      if (method === 'has_group') return user.groups.includes(args[1] as string);
      if (method === 'read' && (kw.fields as string[] | undefined)?.includes('group_ids')) return (args[0] as number[]).map((id) => ({ id, group_ids: (this.users.find((x) => x.id === id)?.groups ?? []).map((g) => this.groupId(g)) }));
      if (method === 'write' && (args[1] as { group_ids?: unknown }).group_ids) {
        const u = this.users.find((x) => x.id === (args[0] as number[])[0])!;
        for (const [op, gid] of (args[1] as { group_ids: [number, number][] }).group_ids) {
          const x = this.groupXmlid(gid);
          if (op === 4 && !u.groups.includes(x)) u.groups.push(x);
          if (op === 3) u.groups = u.groups.filter((g) => g !== x);
        }
        return true;
      }
      if (method === 'search_count' && (args[0] as [string][])[0]?.[0] === 'group_ids') {
        const gid = ((args[0] as [string, string, number[]][])[0]![2] ?? [])[0]!;
        return this.users.filter((x) => x.groups.includes(this.groupXmlid(gid!))).length;
      }
      if (method === 'create') {
        const v = args[0] as { name?: string; login: string };
        if (this.users.some((x) => x.login.toLowerCase() === v.login.toLowerCase())) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.ValidationError', message: 'The login must be unique.' } };
        return this.addUser({ login: v.login, name: v.name }).id;
      }
      if (method === 'action_reset_password') return true;
      if (method === 'search_read') {
        const dom = ((args[0] as [string, string, unknown][]) ?? [])[0];
        const found = this.users.filter((x) => (dom?.[0] === 'id' ? x.id === dom[2] : dom?.[0] === 'login' ? x.login.toLowerCase() === String(dom[2]).toLowerCase() : false));
        return found.slice(0, 1).map((u) => ({ id: u.id, name: u.name, login: u.login, company_id: [u.company, 'Hivemind Bakery'], partner_id: [u.partner, u.name] }));
      }
      if (method === 'read')
        return (args[0] as number[]).map((id) => {
          const u = this.users.find((x) => x.id === id)!;
          return { id, name: u.name, login: u.login, company_id: [u.company, 'Hivemind Bakery'], partner_id: [u.partner, u.name] };
        });
    }
    if (model === 'purchase.order' && method === 'action_rfq_send') {
      const id = (args[0] as number[])[0]!;
      return { type: 'ir.actions.act_window', res_model: 'mail.compose.message', context: { default_model: 'purchase.order', default_res_ids: [id], default_composition_mode: 'comment', mark_rfq_as_sent: true } };
    }
    if (model === 'sale.order' && method === 'action_quotation_send') {
      const id = (args[0] as number[])[0]!;
      return { type: 'ir.actions.act_window', res_model: 'mail.compose.message', context: { default_model: 'sale.order', default_res_ids: [id], default_composition_mode: 'comment' } };
    }
    if (model === 'mail.compose.message') {
      if (method === 'create') return this.create(model, { ctx: (kw.context ?? {}) as Record<string, unknown> });
      if (method === 'action_send_mail') {
        const wiz = (this.tables[model] ?? []).find((r) => r.id === (args[0] as number[])[0])!;
        const ctx = wiz.ctx as { default_res_ids?: number[]; default_model?: string };
        this.mailsSent.push({ model: ctx.default_model ?? 'purchase.order', ids: ctx.default_res_ids ?? [] });
        for (const po of (this.tables['purchase.order'] ?? []).filter((r) => ctx.default_res_ids?.includes(r.id as number))) if (po.state === 'draft') po.state = 'sent';
        return true;
      }
    }
    if (model === 'stock.return.picking') {
      if (method === 'create') {
        const pid = (args[0] as { picking_id: number }).picking_id;
        const wiz = this.create(model, { picking_id: pid });
        for (const m of (this.tables['stock.move'] ?? []).filter((x) => x.picking_id === pid))
          this.create('stock.return.picking.line', { wizard_id: wiz, move_id: [m.id as number, 'move'], quantity: Number(m.quantity ?? 0) });
        return wiz;
      }
      if (method === 'action_create_returns') {
        const wiz = (this.tables[model] ?? []).find((r) => r.id === (args[0] as number[])[0])!;
        const lines = (this.tables['stock.return.picking.line'] ?? []).filter((l) => l.wizard_id === wiz.id && Number(l.quantity) > 0);
        const ret = this.create('stock.picking', { name: `WH/RET/${wiz.id}`, state: 'assigned', picking_type_code: 'outgoing', origin: `Return of ${wiz.picking_id}` });
        this.returned.push({ pickingId: ret, from: wiz.picking_id as number, lines: lines.map((l) => ({ move: (l.move_id as number[])[0]!, qty: Number(l.quantity) })) });
        return { type: 'ir.actions.act_window', res_model: 'stock.picking', res_id: ret };
      }
    }
    if (model === 'res.config.settings') {
      if (!user.groups.includes('base.group_system')) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessError', message: 'Only an administrator can change settings.' } };
      if (method === 'create') return this.create(model, { ...(args[0] as Record<string, unknown>) });
      if (method === 'execute') {
        const row = (this.tables[model] ?? []).find((r) => r.id === (args[0] as number[])[0])!;
        const groups: Record<string, string> = { group_stock_production_lot: 'stock.group_production_lot', group_mrp_routings: 'mrp.group_mrp_routings', group_stock_multi_locations: 'stock.group_stock_multi_locations' };
        for (const [f, g] of Object.entries(groups)) if (row[f] === true && !user.groups.includes(g)) user.groups.push(g);
        if (row.module_product_expiry === true) {
          const mods = (this.tables['ir.module.module'] ??= []);
          if (!mods.some((m) => m.name === 'product_expiry' && m.state === 'installed')) mods.push({ id: 900, name: 'product_expiry', state: 'installed' });
          const data = (this.tables['ir.model.data'] ??= []);
          if (!data.some((d) => d.name === 'removal_fefo')) data.push({ id: 901, module: 'product_expiry', name: 'removal_fefo', model: 'product.removal', res_id: 77 });
        }
        return true;
      }
    }
    if (model === 'hr.employee' && !user.groups.includes('hr.group_hr_user') && !user.groups.includes('base.group_system')) {
      throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessError', message: 'You are not allowed to access Employee.' } };
    }
    // Like Odoo: with paramsAdminOnly on, System Parameters can only be read or written by an administrator.
    if (this.paramsAdminOnly && model === 'ir.config_parameter' && !user.groups.includes('base.group_system')) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessError', message: 'You are not allowed to access System Parameter.' } };
    if (model === 'food.test.reset') return this.cleanup(user, method, args);
    const food = this.foodAddon(user, model, method, args, kw);
    if (food !== undefined) return food;
    if (model === 'fs_crew.status') {
      if (!this.addon) throw { message: 'Odoo Server Error', data: { name: 'KeyError', message: "Object fs_crew.status doesn't exist" } };
      if (method === 'get_status') return this.addon;
      // Read only, for any signed-in person: the food_app.* system parameters.
      if (method === 'fs_crew_food_settings') return Object.fromEntries((this.tables['ir.config_parameter'] ?? []).filter((p) => String(p.key).startsWith('food_app.')).map((p) => [String(p.key), String(p.value ?? '')]));
    }
    // Like Odoo: the public employee profile has no tags field, and the tags can be found from the person's user.
    if (model === 'hr.employee.public' && Array.isArray(kw.fields) && (kw.fields as string[]).includes('category_ids')) {
      throw { message: 'Odoo Server Error', data: { name: 'builtins.ValueError', message: "Invalid field 'category_ids' on 'hr.employee.public'" } };
    }
    if (model === 'hr.employee.category' && method === 'search_read') {
      const cond = ((args[0] as unknown[]) ?? []).find((d) => Array.isArray(d) && d[0] === 'employee_ids.user_id') as [string, string, number] | undefined;
      if (cond) {
        const mine = (this.tables['hr.employee'] ?? []).filter((e) => (Array.isArray(e.user_id) ? e.user_id[0] : e.user_id) === cond[2]);
        const ids = new Set(mine.flatMap((e) => (e.category_ids as number[]) ?? []));
        return (this.tables['hr.employee.category'] ?? []).filter((t) => ids.has(t.id as number)).map((t) => this.pick(t, kw.fields as string[]));
      }
    }
    const table = model === 'hr.employee.public' ? this.tables['hr.employee']! : (this.tables[model] ??= []);
    switch (method) {
      case 'search_read':
        return table.filter((r) => this.match(r, (args[0] as unknown[]) ?? [])).sort((a, b) => (kw.order === 'id desc' ? (b.id as number) - (a.id as number) : 0)).slice(0, (kw.limit as number) ?? 1e9).map((r) => this.pick(r, kw.fields as string[]));
      case 'search':
        return table.filter((r) => this.match(r, (args[0] as unknown[]) ?? [])).map((r) => r.id);
      case 'name_search': {
        // Odoo 19 takes `domain`; older Odoo takes `args`. Like Odoo, refuse the one it doesn't know.
        const wrong = this.oldNameSearch ? 'domain' : 'args';
        if (wrong in kw) throw { message: 'Odoo Server Error', data: { name: 'builtins.TypeError', message: `BaseModel.name_search() got an unexpected keyword argument '${wrong}'` } };
        const t = String(kw.name ?? '').toLowerCase();
        const dom = ((this.oldNameSearch ? kw.args : kw.domain) as unknown[] | undefined) ?? [];
        return table.filter((r) => this.match(r, dom)).filter((r) => String(r.display_name ?? r.name ?? '').toLowerCase().includes(t)).slice(0, (kw.limit as number) ?? 30).map((r) => [r.id, String(r.display_name ?? r.name ?? '')]);
      }
      case 'search_count':
        return table.filter((r) => this.match(r, (args[0] as unknown[]) ?? [])).length;
      case 'read':
        return (args[0] as number[]).map((id) => table.find((r) => r.id === id)).filter(Boolean).map((r) => this.pick(r!, kw.fields as string[]));
      case 'create': {
        const vals = { ...(args[0] as Record<string, unknown>) };
        if (model === 'mrp.production') return this.createBatch(vals);
        if (model === 'hr.employee') return this.create(model, { active: true, category_ids: [], company_id: [1, 'Hivemind Bakery'], ...vals, user_id: typeof vals.user_id === 'number' ? [vals.user_id, String(vals.name)] : vals.user_id ?? false });
        if (model === 'uom.uom' && typeof vals.relative_uom_id === 'number') {
          const ref = (this.tables['uom.uom'] ?? []).find((x) => x.id === vals.relative_uom_id);
          vals.relative_uom_id = [vals.relative_uom_id, String(ref?.name ?? '')];
        }
        if (model === 'survey.user_input' || model === 'survey.survey') {
          // One2many commands [0, 0, vals] make their own rows, like Odoo.
          const lines = ((vals.input_line_ids ?? vals.question_ids) as [number, number, Record<string, unknown>][] | undefined) ?? [];
          const childModel = model === 'survey.user_input' ? 'survey.user_input.line' : 'survey.question';
          const parentField = model === 'survey.user_input' ? 'user_input_id' : 'survey_id';
          delete vals.input_line_ids;
          delete vals.question_ids;
          const id = this.create(model, vals);
          for (const l of lines) this.create(childModel, { ...l[2], [parentField]: id });
          return id;
        }
        if (model === 'product.supplierinfo') {
          const id = this.create(model, { ...vals, partner_id: [vals.partner_id, String(this.tables['res.partner']!.find((x) => x.id === vals.partner_id)?.name ?? '')] });
          const t = this.tables['product.template']!.find((x) => x.id === vals.product_tmpl_id);
          if (t) t.seller_ids = [...((t.seller_ids as number[]) ?? []), id];
          return id;
        }
        if (model === 'mrp.bom.line' || model === 'mrp.bom.byproduct') return this.createBomLine(model, vals);
        if (model === 'purchase.order.line' || model === 'stock.move' || model === 'product.packaging') return this.create(model, this.pairs(vals));
        if (model === 'mrp.bom' && (vals.bom_line_ids || vals.byproduct_ids)) {
          const lines = (vals.bom_line_ids as [number, number, Record<string, unknown>][]) ?? [];
          const by = (vals.byproduct_ids as [number, number, Record<string, unknown>][]) ?? [];
          delete vals.bom_line_ids;
          delete vals.byproduct_ids;
          const id = this.create(model, { ...vals, bom_line_ids: [], byproduct_ids: [] });
          for (const l of lines) this.createBomLine('mrp.bom.line', { ...l[2], bom_id: id });
          for (const l of by) this.createBomLine('mrp.bom.byproduct', { ...l[2], bom_id: id });
          return id;
        }
        if (model === 'account.payment.register') return this.create(model, { ...vals, active_ids: ((kw.context as { active_ids?: number[] } | undefined)?.active_ids) ?? [] });
        if (model === 'purchase.order') {
          const lines = (vals.order_line as [number, number, Record<string, unknown>][] | undefined) ?? [];
          delete vals.order_line;
          const id = this.create(model, { state: 'draft', picking_ids: [], invoice_ids: [], order_line: [], ...vals });
          const po = this.tables[model]!.find((x) => x.id === id)!;
          po.name = po.name ?? `P${String(id).padStart(5, '0')}`;
          po.order_line = lines.map((l) => this.create('purchase.order.line', { ...this.pairs(l[2]), order_id: id, state: 'draft' }));
          return id;
        }
        return this.create(model, model === 'stock.scrap' ? { state: 'draft', ...vals } : vals);
      }
      case 'unlink': {
        const ids = args[0] as number[];
        this.tables[model] = table.filter((x) => !ids.includes(x.id));
        if (model === 'product.supplierinfo') for (const t of this.tables['product.template']!) t.seller_ids = ((t.seller_ids as number[]) ?? []).filter((x) => !ids.includes(x));
        if (model === 'mrp.bom.line') for (const b of this.tables['mrp.bom']!) b.bom_line_ids = ((b.bom_line_ids as number[]) ?? []).filter((x) => !ids.includes(x));
        if (model === 'mrp.bom.byproduct') for (const b of this.tables['mrp.bom']!) b.byproduct_ids = ((b.byproduct_ids as number[]) ?? []).filter((x) => !ids.includes(x));
        return true;
      }
      case 'copy': {
        const [ids, defaults] = args as [number[], Record<string, unknown>?];
        const src = table.find((x) => x.id === ids[0]);
        if (!src) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.MissingError', message: 'Record does not exist' } };
        const { id: _id, ...rest } = src;
        void _id;
        return this.create(model, { ...rest, state: 'draft', ...(defaults ?? {}) });
      }
      case 'create_invoices': {
        const ctx = (kw.context ?? {}) as { active_ids?: number[] };
        for (const oid of ctx.active_ids ?? []) {
          const o = (this.tables['sale.order'] ??= []).find((x) => x.id === oid);
          if (!o) continue;
          const inv = this.create('account.move', { move_type: 'out_invoice', state: 'draft', payment_state: 'not_paid', invoice_date: new Date().toISOString().slice(0, 10), partner_id: o.partner_id, invoice_origin: o.name, amount_total: o.amount_total ?? 0 });
          o.invoice_ids = [...((o.invoice_ids as number[]) ?? []), inv];
        }
        return true;
      }
      case 'action_bom_cost':
        for (const id of args[0] as number[]) {
          const r = table.find((x) => x.id === id);
          if (r) r.standard_price = 4.5;
        }
        return true;
      case 'action_send_mail':
        return true;
      case 'action_launch':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) r.state = 'in_queue';
        return true;
      case 'action_confirm':
        if (model === 'sale.order') {
          for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
            if (r.state !== 'draft' && r.state !== 'sent') throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: `${r.name} is already confirmed.` } };
            r.state = 'sale';
          }
          return true;
        }
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          if (r.state !== 'draft') throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: `${r.name} is already confirmed.` } };
          r.state = 'confirmed';
          for (const m of this.tables['stock.move']!.filter((x) => x.raw_material_production_id === r.id)) {
            const p = this.tables['product.product']!.find((x) => x.id === (Array.isArray(m.product_id) ? m.product_id[0] : m.product_id))!;
            m.state = ((p.free_qty as number) ?? 0) >= (m.product_uom_qty as number) ? 'assigned' : 'confirmed';
          }
        }
        return true;
      case 'button_confirm':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          r.state = 'purchase';
          if (model === 'purchase.order') {
            const lines = this.tables['purchase.order.line']!.filter((l) => l.order_id === r.id);
            for (const l of lines) l.state = 'purchase';
            if (lines.length) {
              const pick = this.create('stock.picking', { name: `WH/IN/${String(r.id).padStart(5, '0')}`, origin: r.name, partner_id: r.partner_id, picking_type_code: 'incoming', state: 'assigned' });
              for (const l of lines) this.create('stock.move', { picking_id: pick, product_id: l.product_id, product_uom_qty: l.product_qty, purchase_line_id: [l.id, 'line'], location_id: [4, 'Vendors'], location_dest_id: [8, 'Stock'], move_line_ids: [] });
              r.picking_ids = [...((r.picking_ids as number[]) ?? []), pick];
            }
          }
        }
        return true;
      case 'action_create_invoice': {
        const out: number[] = [];
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          const done = (r.picking_ids as number[]).some((p) => this.tables['stock.picking']!.find((x) => x.id === p)?.state === 'done');
          if (!done) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'There is nothing to invoice: receive the products first.' } };
          const total = this.tables['purchase.order.line']!.filter((l) => l.order_id === r.id).reduce((a, l) => a + (l.product_qty as number) * (l.price_unit as number ?? 0), 0);
          const id = this.create('account.move', { move_type: 'in_invoice', state: 'draft', payment_state: 'not_paid', partner_id: r.partner_id, invoice_origin: r.name, amount_total: total });
          r.invoice_ids = [...((r.invoice_ids as number[]) ?? []), id];
          out.push(id);
        }
        return { res_id: out[0] };
      }
      case 'action_post':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          if (!r.invoice_date) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'The Bill/Refund date is required to validate this document.' } };
          r.state = 'posted';
        }
        return true;
      case 'action_create_payments': {
        const w = table.find((x) => x.id === (args[0] as number[])[0])!;
        for (const mid of w.active_ids as number[]) {
          const m = this.tables['account.move']!.find((x) => x.id === mid)!;
          m.payment_state = 'paid';
          const pid = this.create('account.payment', { move_id: mid, journal_id: [w.journal_id as number, this.tables['account.journal']?.find((j) => j.id === w.journal_id)?.name ?? 'Cash'], amount: m.amount_total, date: w.payment_date });
          m.matched_payment_ids = [...((m.matched_payment_ids as number[]) ?? []), pid];
        }
        return true;
      }
      case 'action_apply_inventory':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          r.quantity = r.inventory_quantity;
          r.inventory_quantity_set = false;
          // Odoo names the stock move after the count's name (inventory_name), which the app uses to tell a count is already applied.
          const name = (kw.context as { inventory_name?: string } | undefined)?.inventory_name;
          if (name) this.create('stock.move', { reference: name, product_id: r.product_id });
        }
        return true;
      case 'action_validate':
        if (model === 'mrp.unbuild') {
          if (this.unbuildShort) return { type: 'ir.actions.act_window', res_model: 'stock.warn.insufficient.qty.unbuild' };
          for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) r.state = 'done';
          return true;
        }
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          r.state = 'done';
          const q = this.tables['stock.quant']!.find((x) => (Array.isArray(x.lot_id) ? x.lot_id[0] : x.lot_id) === (Array.isArray(r.lot_id) ? r.lot_id[0] : r.lot_id));
          if (q) q.quantity = (q.quantity as number) - (r.scrap_qty as number);
        }
        return true;
      case 'button_validate':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          if (r.state === 'done') throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: `${r.name} is already done.` } };
          r.state = 'done';
          for (const m of this.tables['stock.move']!.filter((x) => x.picking_id === r.id))
            for (const l of this.tables['stock.move.line']!.filter((x) => (m.move_line_ids as number[] | undefined)?.includes(x.id))) {
              const q = this.tables['stock.quant']!.find((x) => (Array.isArray(x.lot_id) ? x.lot_id[0] : x.lot_id) === (Array.isArray(l.lot_id) ? l.lot_id[0] : l.lot_id));
              if (q) q.quantity = (q.quantity as number) - (l.quantity as number);
            }
        }
        return true;
      case 'button_mark_done':
        for (const r of table.filter((x) => (args[0] as number[]).includes(x.id))) {
          if (!(r.lot_producing_ids as number[] | undefined)?.length) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'Please enter a lot or serial number for the product.' } };
          r.state = 'done';
        }
        return true;
      case 'write': {
        const [ids, vals] = args as [number[], Record<string, unknown>];
        for (const r of table.filter((x) => ids.includes(x.id))) {
          for (const [k, v] of Object.entries(vals)) {
            if (k === 'category_ids' && Array.isArray(v)) {
              let cur = new Set((r.category_ids as number[]) ?? []);
              for (const [op, id] of v as [number, number][]) {
                if (op === 4) cur.add(id);
                if (op === 3) cur.delete(id);
              }
              r.category_ids = [...cur];
            } else if (k === 'supplier_taxes_id' && Array.isArray(v)) {
              for (const [op, , ids] of v as [number, number, number[]][]) if (op === 6) r.supplier_taxes_id = ids;
            } else if (k === 'move_line_ids' && Array.isArray(v)) {
              let cur = (r.move_line_ids as number[]) ?? [];
              for (const [op, a, vals] of v as [number, number, Record<string, unknown>][]) {
                if (op === 5) cur = [];
                if (op === 0) cur = [...cur, this.create('stock.move.line', { ...vals, move_id: [r.id, 'Move'], lot_id: [vals.lot_id, 'Lot'] })];
              }
              r.move_line_ids = cur;
            } else if (k === 'move_raw_ids' && Array.isArray(v)) {
              for (const [op, , vals] of v as [number, number, Record<string, unknown>][]) if (op === 0) this.create('stock.move', { ...this.pairs(vals), raw_material_production_id: r.id, state: 'draft' });
            } else if (k === 'lot_producing_ids' && Array.isArray(v)) {
              const cur = new Set((r.lot_producing_ids as number[]) ?? []);
              for (const [op, a, vals] of v as [number, number, Record<string, unknown>][]) {
                if (op === 0) cur.add(this.create('stock.lot', vals));
                if (op === 4) cur.add(a);
                if (op === 5) cur.clear();
                if (op === 6) {
                  cur.clear();
                  for (const x of (vals as unknown as number[]) ?? []) cur.add(x);
                }
              }
              if (cur.size > 1) throw { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.UserError', message: 'You cannot set more than 1 lot' } };
              r.lot_producing_ids = [...cur];
            } else if (k === 'category_id' && Array.isArray(v) && Array.isArray(v[0]) && (v[0] as unknown[])[0] === 4) {
              r[k] = [...new Set([...(Array.isArray(r[k]) ? (r[k] as number[]) : []), ...(v as [number, number][]).filter((x) => x[0] === 4).map((x) => x[1])])];
            } else if (Array.isArray(v) && Array.isArray(v[0]) && (v[0] as unknown[])[0] === 6) r[k] = (v[0] as unknown[])[2];
            else r[k] = v;
          }
        }
        return true;
      }
      case 'action_feedback': {
        const [ids] = args as [number[]];
        this.tables[model] = (this.tables[model] ?? []).filter((r) => !ids.includes(r.id));
        return true;
      }
      case 'action_recovery_email_send': {
        const [ids] = args as [number[]];
        for (const r of table.filter((x) => ids.includes(x.id))) r.cart_recovery_email_sent = true;
        this.mailsSent.push({ model, ids });
        return true;
      }
      case 'message_post': {
        const [ids] = args as [number[]];
        return this.create('mail.message', { model, res_id: ids[0], body: kw.body });
      }
      case 'fields_get': {
        if (model === 'mrp.production') return Object.fromEntries(this.batchFields.map((f) => [f, {}]));
        if (model === 'product.product') return Object.fromEntries([...this.productFields, ...(this.declared[model] ?? [])].map((f) => [f, {}]));
        if (model === 'product.template') return Object.fromEntries([...this.templateFields, ...(this.declared[model] ?? []), ...table.flatMap((r) => Object.keys(r))].map((f) => [f, this.fieldInfo[model]?.[f] ?? {}]));
        return Object.fromEntries([...(this.declared[model] ?? []), ...table.flatMap((r) => Object.keys(r)), ...Object.keys(this.fieldInfo[model] ?? {})].map((f) => [f, this.fieldInfo[model]?.[f] ?? {}]));
      }
    }
    throw { message: 'Odoo Server Error', data: { name: 'AttributeError', message: `The method ${method} does not exist on ${model}` } };
  }

  /** Off: this Odoo has no /json/2 route (an older server), so the app falls back to /jsonrpc. On: it answers /json/2 like Odoo 19 (each user needs their own key). */
  json2 = false;
  /** Emails sent through Odoo's mail screen, for tests. */
  mailsSent: { model: string; ids: number[] }[] = [];
  /** Returns made through the Return wizard, for tests. */
  returned: { pickingId: number; from: number; lines: { move: number; qty: number }[] }[] = [];
  /** Unbuild answers with Odoo's "not enough stock" question screen. */
  unbuildShort = false;
  /** When set, only these keys work on /json/2 (the others are passwords, which only the old way takes). */
  json2Keys: Set<string> | null = null;
  /** Every /json/2 path asked, for tests. */
  json2Calls: string[] = [];

  /** Odoo 19's /json/2: the API key picks the user, arguments are named. Turned back into the old call the fake already understands. */
  private json2Fetch(url: string, init: { headers: Record<string, string>; body?: string }) {
    const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
    const m = url.match(/\/json\/2\/([^/]+)\/([^/]+)$/);
    if (!m) return { ok: false, status: 404, json: async () => Promise.reject(new Error('not json')) };
    const [, model, method] = m as unknown as [string, string, string];
    this.json2Calls.push(`${model}/${method}`);
    const key = /^bearer (.+)$/i.exec(init.headers.Authorization ?? '')?.[1];
    const u = this.users.find((x) => x.key === key && (!this.json2Keys || this.json2Keys.has(x.key)));
    if (!u) return reply(401, { name: 'odoo.exceptions.AccessDenied', message: 'Invalid apikey' });
    if (init.headers['X-Odoo-Database'] !== this.db) return reply(404, { name: 'builtins.KeyError', message: 'database does not exist' });
    const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
    const { ids, context, ...named } = body as { ids?: number[]; context?: unknown } & Record<string, unknown>;
    const kwargs: Record<string, unknown> = context ? { context } : {};
    let args: unknown[] = [];
    try {
      const names = (MODEL_ARGS as Record<string, string[]>)[method] ?? (RECORD_ARGS as Record<string, string[]>)[method] ?? [];
      const positional: unknown[] = [];
      for (const n of names) if (n in named) positional.push(named[n]);
      for (const [k, v] of Object.entries(named)) if (!names.includes(k)) kwargs[k] = v;
      args = ids ? [ids, ...positional] : positional;
      if (method === 'create') args = [Array.isArray(named.vals_list) ? (named.vals_list as unknown[])[0] : named.vals_list];
      if (method === 'read' && 'fields' in named) {
        kwargs.fields = named.fields;
        args = [ids];
      }
      let result = this.model(u.id, model, method, args, kwargs);
      if (method === 'create') result = [result];
      return reply(200, result);
    } catch (e) {
      return reply(400, { name: 'odoo.exceptions.UserError', message: String((e as { data?: { message?: string }; message?: string })?.data?.message ?? (e as Error)?.message ?? e) });
    }
  }

  fetch: Fetch = async (url, init) => {
    if (this.offline) throw new TypeError('Network request failed');
    if (url.includes('/json/2/')) return this.json2 ? this.json2Fetch(url, init) : { ok: false, status: 404, json: async () => Promise.reject(new Error('not json')) };
    if (url.endsWith('/web/version')) return { ok: true, status: 200, json: async () => ({ version: this.version }) };
    const { params } = JSON.parse(init.body ?? '{}') as { params: { service: string; method: string; args: unknown[] } };
    const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    try {
      if (params.service === 'common' && params.method === 'version') return reply({ result: { server_version: this.version } });
      if (params.service === 'common' && params.method === 'authenticate') {
        const [db, login, key] = params.args as string[];
        if (db !== this.db) return reply({ error: { message: 'Odoo Server Error', data: { message: `database "${db}" does not exist` } } });
        const u = this.users.find((x) => x.login === login && x.key === key);
        return reply({ result: u ? u.id : false });
      }
      const [db, uid, key, model, method, args, kwargs] = params.args as [string, number, string, string, string, unknown[], Record<string, unknown>];
      const u = this.users.find((x) => x.id === uid && x.key === key);
      if (db !== this.db || !u) return reply({ error: { message: 'Odoo Server Error', data: { name: 'odoo.exceptions.AccessDenied', message: 'Access Denied' } } });
      return reply({ result: this.model(uid, model, method, args ?? [], kwargs ?? {}) });
    } catch (e) {
      return reply({ error: e });
    }
  };
}

/** A fake Odoo with an owner (Odoo administrator, also an Employee) and a production worker. */
export function bakery() {
  const odoo = new FakeOdoo();
  const owner = odoo.addUser({ login: 'justin@example.com', name: 'Justin Owner', groups: ['base.group_system', 'stock.group_production_lot'] });
  const baker = odoo.addUser({ login: 'baker@example.com', name: 'Bea Baker', groups: ['mrp.group_mrp_user'] });
  odoo.addEmployee('Justin Owner', owner.id, ['Owner']);
  odoo.addEmployee('Bea Baker', baker.id, ['Production', 'Regular hours']);
  odoo.addEmployee('Sam Seller', false, []);
  return { odoo, owner, baker };
}

export const URL = 'https://test.food.example.com';

/** What the add-on's status call answers, with these features on. */
export function fsCrewAddon(features: string[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { addon: 'fs_crew', version: '0.11.1', compatible: 1, features: ['status', ...features], modules: { fs_crew: '0.11.1' }, restart_pending: false, ...extra };
}
