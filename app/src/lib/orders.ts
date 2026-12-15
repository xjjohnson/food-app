/**
 * Website orders: see what is waiting to be packed, pack it taking the batch
 * that expires first, and hand it over (delivered or picked up).
 *
 * In Odoo a website order is a sale order, and what gets packed is its
 * delivery (stock.picking). Handing over is validating that delivery, which
 * takes the stock off the batches used. Nothing about prices or taxes is read
 * or worked out here. Every save is a change for the offline queue.
 *
 * Kept free of React; the client is passed in, so tests use a fake.
 */
import { m2oId, type OdooClient } from './odoo';
import { planBatchChange } from './plan';
import type { NewChange } from './queue';
import { loadRecipes } from './production';

type Client = Pick<OdooClient, 'call'>;

export interface Order {
  id: number;
  /** The delivery's name, for example WH/OUT/00012. */
  name: string;
  /** The sale order it came from, for example S00012. */
  origin: string;
  customer: string;
  /** assigned = ready to pack, confirmed/waiting = Odoo is waiting for stock. */
  state: string;
  date: string;
  /** The order's delivery method in Odoo is a pickup. */
  pickup?: boolean;
  /** Needs product: Odoo is waiting for stock, or a stocked line has less on hand than the order asks for. */
  short?: boolean;
}

export interface PackLine {
  moveId: number;
  productId: number;
  name: string;
  qty: number;
  /** Where it comes from and where it goes, kept to put on the lines we write. */
  from: number;
  to: number;
  /** What Odoo has set aside now. */
  current: { lotId: number; lot: string; qty: number }[];
}

export interface LotStock {
  lotId: number;
  lot: string;
  useBy: string;
  qty: number;
}

export interface LotPick {
  lotId: number;
  lot: string;
  useBy: string;
  qty: number;
  /** True when the use-by date has already passed. */
  expired?: boolean;
}

const nameOf = (v: unknown): string => (Array.isArray(v) && typeof v[1] === 'string' ? v[1] : '');

export const readyToPack = (o: Order) => o.state === 'assigned' && !o.short;

export function stateWords(state: string): string {
  return state === 'assigned' ? 'Ready to pack' : 'Waiting for stock';
}

/** Website deliveries not yet handed over, oldest first. With allSales, every outgoing delivery (the same ones the board and the Waiting for stock card count). */
export async function loadOrders(c: Client, allSales = false): Promise<Order[]> {
  const rows = (await c.call('stock.picking', 'search_read', [[['picking_type_code', '=', 'outgoing'], ['state', 'in', ['assigned', 'confirmed', 'waiting']], ...(allSales ? [] : [['sale_id.website_id', '!=', false]])]], {
    fields: ['name', 'origin', 'partner_id', 'state', 'scheduled_date', 'sale_id'],
    order: 'scheduled_date asc, id asc',
    limit: 100,
  })) as Record<string, unknown>[];
  const pickups = await pickupSales(c, rows.map((r) => m2oId(r.sale_id)).filter(Boolean));
  const short = await needsProduct(c, rows.map((r) => ({ id: r.id as number, state: String(r.state) })));
  return rows.map((r) => ({ id: r.id as number, name: String(r.name ?? ''), origin: String(r.origin || ''), customer: nameOf(r.partner_id), state: String(r.state), date: typeof r.scheduled_date === 'string' ? r.scheduled_date.slice(0, 10) : '', ...(pickups.has(m2oId(r.sale_id)) ? { pickup: true } : {}), ...(short.has(r.id as number) ? { short: true } : {}) }));
}

export async function loadPackLines(c: Client, pickingId: number): Promise<PackLine[]> {
  const moves = (await c.call('stock.move', 'search_read', [[['picking_id', '=', pickingId]]], { fields: ['product_id', 'product_uom_qty', 'location_id', 'location_dest_id', 'move_line_ids'] })) as Record<string, unknown>[];
  const lineIds = moves.flatMap((m) => (m.move_line_ids as number[]) ?? []);
  const lines = lineIds.length ? ((await c.call('stock.move.line', 'read', [lineIds], { fields: ['move_id', 'lot_id', 'quantity'] })) as Record<string, unknown>[]) : [];
  return moves.map((m) => ({
    moveId: m.id as number,
    productId: m2oId(m.product_id),
    name: nameOf(m.product_id),
    qty: Number(m.product_uom_qty ?? 0),
    from: m2oId(m.location_id),
    to: m2oId(m.location_dest_id),
    current: lines.filter((l) => m2oId(l.move_id) === m.id && m2oId(l.lot_id)).map((l) => ({ lotId: m2oId(l.lot_id), lot: nameOf(l.lot_id), qty: Number(l.quantity ?? 0) })),
  }));
}

/** The batches on the shelves for a product, with their use-by dates. Products with no batch numbers give an empty list. */
export async function loadLotStock(c: Client, productId: number | number[]): Promise<LotStock[]> {
  const quants = (await c.call('stock.quant', 'search_read', [[Array.isArray(productId) ? ['product_id', 'in', productId] : ['product_id', '=', productId], ['location_id.usage', '=', 'internal'], ['quantity', '>', 0], ['lot_id', '!=', false]]], { fields: ['lot_id', 'quantity'] })) as Record<string, unknown>[];
  const byLot = new Map<number, number>();
  for (const q of quants) byLot.set(m2oId(q.lot_id), (byLot.get(m2oId(q.lot_id)) ?? 0) + Number(q.quantity ?? 0));
  if (!byLot.size) return [];
  const lots = (await c.call('stock.lot', 'read', [[...byLot.keys()]], { fields: ['name', 'expiration_date'] })) as Record<string, unknown>[];
  return lots.map((l) => ({ lotId: l.id as number, lot: String(l.name), useBy: typeof l.expiration_date === 'string' ? l.expiration_date.slice(0, 10) : '', qty: byLot.get(l.id as number) ?? 0 }));
}

/**
 * Takes the amount needed from the batches that expire first. Batches with no
 * use-by date come after those, and batches already past their use-by come
 * last, so they are only used when nothing else can fill the order (and are
 * marked expired). Returns what it could cover and how much is still short.
 */
export function oldestFirst(stock: LotStock[], qty: number, today = new Date().toISOString().slice(0, 10)): { picks: LotPick[]; short: number } {
  const past = (s: LotStock) => !!s.useBy && s.useBy < today;
  const order = [...stock].sort((a, b) => Number(past(a)) - Number(past(b)) || (a.useBy || '9999-99-99').localeCompare(b.useBy || '9999-99-99') || a.lot.localeCompare(b.lot));
  const picks: LotPick[] = [];
  let left = qty;
  for (const s of order) {
    if (left <= 0) break;
    const take = Math.min(left, s.qty);
    if (take > 0) picks.push({ lotId: s.lotId, lot: s.lot, useBy: s.useBy, qty: take, ...(past(s) ? { expired: true } : {}) });
    left -= take;
  }
  return { picks, short: Math.max(0, Math.round(left * 1000) / 1000) };
}

/**
 * Turns the amounts chosen per batch into picks (batches left at zero are
 * dropped). Each batch is held to what is on the shelf, and the total is held
 * to what the order needs, so nothing over-takes.
 */
export function picksFromAmounts(stock: LotStock[], amounts: Record<number, number>, need: number, today = new Date().toISOString().slice(0, 10)): { picks: LotPick[]; short: number } {
  const picks: LotPick[] = [];
  let left = need;
  for (const s of stock) {
    const want = Math.max(0, Math.min(Number(amounts[s.lotId] ?? 0), s.qty, left));
    if (want <= 0) continue;
    picks.push({ lotId: s.lotId, lot: s.lot, useBy: s.useBy, qty: want, ...(s.useBy && s.useBy < today ? { expired: true } : {}) });
    left -= want;
  }
  return { picks, short: Math.max(0, Math.round(left * 1000) / 1000) };
}

/** True when what Odoo set aside is already the same batches. */
export const samePicks = (current: PackLine['current'], picks: LotPick[]) =>
  current.length === picks.length && picks.every((p) => current.some((c) => c.lotId === p.lotId && Math.abs(c.qty - p.qty) < 0.0001));

export type Handover = 'delivery' | 'pickup';

/** True when a delivery method is a pickup: Odoo's "on site" type, or a name like "Pick up". */
export const carrierIsPickup = (label: string, deliveryType?: unknown) => deliveryType === 'onsite' || /pick\s?-?up/i.test(label);

/**
 * The changes that pack one delivery, in order: switch each line to the
 * batches picked (only where they differ from what Odoo set aside), leave a
 * note saying packed, then validate the delivery. Each is skipped if the
 * delivery is already done in Odoo. Delivered or picked up is a later step on
 * the sold board; whether it is a delivery or a pickup comes from Odoo.
 */
export function handOverChanges(order: Order, lines: { line: PackLine; picks: LotPick[] }[]): NewChange[] {
  const already = { model: 'stock.picking', domain: [['id', '=', order.id], ['state', '=', 'done']] };
  const out: NewChange[] = [];
  for (const { line, picks } of lines) {
    if (!picks.length || samePicks(line.current, picks)) continue;
    out.push({
      label: `Batches for ${line.name} on ${order.name}`,
      model: 'stock.move',
      method: 'write',
      args: [[line.moveId], { move_line_ids: [[5, 0, 0], ...picks.map((p) => [0, 0, { product_id: line.productId, lot_id: p.lotId, quantity: p.qty, location_id: line.from, location_dest_id: line.to, picked: true }])] }],
      already,
    });
  }
  out.push({
    label: `Note on ${order.name}: packed`,
    model: 'stock.picking',
    method: 'message_post',
    args: [[order.id]],
    kwargs: { body: 'Packed (food app).', message_type: 'comment', subtype_xmlid: 'mail.mt_note' },
    already,
  });
  out.push({ label: `Pack ${order.name}`, model: 'stock.picking', method: 'button_validate', args: [[order.id]], kwargs: { context: { skip_backorder: true, skip_sms: true, skip_immediate: true } }, already });
  return out;
}


export interface Checkout {
  /** The delivery method chosen at checkout, as Odoo has it (for example "Local delivery"). */
  label: string;
  how: Handover;
}

/** The delivery method on the sale order behind this delivery, or null when there is none (or no Delivery app). */
export async function loadCheckout(c: Client, pickingId: number): Promise<Checkout | null> {
  try {
    const [p] = (await c.call('stock.picking', 'read', [[pickingId]], { fields: ['sale_id'] })) as Record<string, unknown>[];
    const saleId = m2oId(p?.sale_id);
    if (!saleId) return null;
    const [o] = (await c.call('sale.order', 'read', [[saleId]], { fields: ['carrier_id'] })) as Record<string, unknown>[];
    const carrierId = m2oId(o?.carrier_id);
    if (!carrierId) return null;
    const [car] = (await c.call('delivery.carrier', 'read', [[carrierId]], { fields: ['name', 'delivery_type'] })) as Record<string, unknown>[];
    const label = nameOf(o?.carrier_id) || String(car?.name ?? '');
    return { label, how: carrierIsPickup(label, car?.delivery_type) ? 'pickup' : 'delivery' };
  } catch {
    return null;
  }
}

/** Sale orders whose delivery method in Odoo is a pickup. Empty if Odoo has no delivery methods. */
export async function pickupSales(c: Client, saleIds: number[]): Promise<Set<number>> {
  const out = new Set<number>();
  if (!saleIds.length) return out;
  try {
    const sales = (await c.call('sale.order', 'read', [saleIds], { fields: ['carrier_id'] })) as Record<string, unknown>[];
    const carrierIds = [...new Set(sales.map((s) => m2oId(s.carrier_id)).filter(Boolean))];
    if (!carrierIds.length) return out;
    const cars = (await c.call('delivery.carrier', 'read', [carrierIds], { fields: ['name', 'delivery_type'] })) as Record<string, unknown>[];
    const isPickup = new Set(cars.filter((x) => carrierIsPickup(String(x.name ?? ''), x.delivery_type)).map((x) => x.id as number));
    for (const s of sales) if (isPickup.has(m2oId(s.carrier_id))) out.add(s.id as number);
  } catch {
    // No delivery methods: everything is a delivery.
  }
  return out;
}

/**
 * Which deliveries need product. A delivery Odoo is still waiting on does. So
 * does one Odoo calls ready when a line is for a stocked product and there is
 * less on hand than the order asks for. Products Odoo does not count stock
 * for are never called short, and a part Odoo cannot answer is skipped.
 */
export async function needsProduct(c: Client, pickings: { id: number; state: string }[]): Promise<Set<number>> {
  const out = new Set<number>(pickings.filter((p) => p.state !== 'assigned' && p.state !== 'done').map((p) => p.id));
  const ready = pickings.filter((p) => p.state === 'assigned').map((p) => p.id);
  if (!ready.length) return out;
  try {
    const moves = (await c.call('stock.move', 'search_read', [[['picking_id', 'in', ready]]], { fields: ['picking_id', 'product_id', 'product_uom_qty'] })) as Record<string, unknown>[];
    const productIds = [...new Set(moves.map((m) => m2oId(m.product_id)).filter(Boolean))];
    if (!productIds.length) return out;
    const prods = (await c.call('product.product', 'read', [productIds], { fields: ['qty_available', 'is_storable'] })) as Record<string, unknown>[];
    const onHand = new Map<number, number>();
    for (const p of prods) if (p.is_storable === true) onHand.set(p.id as number, Number(p.qty_available ?? 0));
    const need = new Map<string, number>();
    for (const m of moves) {
      const key = `${m2oId(m.picking_id)}:${m2oId(m.product_id)}`;
      need.set(key, (need.get(key) ?? 0) + Number(m.product_uom_qty ?? 0));
    }
    for (const [key, qty] of need) {
      const [pick, prod] = key.split(':').map(Number);
      const have = onHand.get(prod!);
      if (have !== undefined && have < qty) out.add(pick!);
    }
  } catch {
    // Not readable: trust Odoo's own step.
  }
  return out;
}

/** How many of each product Odoo has free to promise right now. */
export async function loadFree(c: Client, productIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (!productIds.length) return out;
  try {
    const rows = (await c.call('product.product', 'read', [productIds], { fields: ['free_qty'] })) as { id: number; free_qty?: number }[];
    for (const r of rows) out.set(r.id, Number(r.free_qty ?? 0));
  } catch {
    // Not known.
  }
  return out;
}

/** "Short by 2: need 3, 1 free. Finish a batch or count stock." for a line Odoo is waiting on, or '' when stock is enough or unknown. */
export function shortWords(need: number, free: number | undefined): string {
  if (free === undefined || free >= need) return '';
  const short = Math.round((need - Math.max(0, free)) * 1000) / 1000;
  return `Short by ${short}: need ${need}, ${Math.max(0, free)} free. Finish a batch or count stock, then Odoo sets it aside.`;
}

/** How many more to make so an order line is covered, or 0 when stock is enough or unknown. */
export function makeShort(need: number, free: number | undefined): number {
  if (free === undefined || free >= need) return 0;
  return Math.round((need - Math.max(0, free)) * 1000) / 1000;
}

/** The link to Start a batch for a product, with the amount filled in. */
export const makeLink = (productId: number, qty: number) => `/area/production?go=make:${productId}:${qty}`;

export interface ToMake {
  productId: number;
  name: string;
  /** What the waiting orders ask for in all. */
  need: number;
  free: number;
  /** How many more to make, after what is already planned. */
  short: number;
  /** Already planned in Odoo (open batches), not yet made. */
  planned: number;
}

/**
 * What to make for the orders Odoo is waiting on: the product lines of those
 * orders added up, against what is free now. Only products that are short.
 */
export async function loadToMake(c: Client, waiting: Order[]): Promise<ToMake[]> {
  const need = new Map<number, { name: string; qty: number }>();
  for (const o of waiting) {
    for (const l of await loadPackLines(c, o.id)) {
      const cur = need.get(l.productId);
      need.set(l.productId, { name: l.name, qty: (cur?.qty ?? 0) + l.qty });
    }
  }
  const free = await loadFree(c, [...need.keys()]);
  // Batches already planned or running in Odoo count toward what is short.
  const planned = new Map<number, number>();
  if (need.size) {
    try {
      const rows = (await c.call('mrp.production', 'search_read', [[['state', 'in', ['draft', 'confirmed', 'progress']], ['product_id', 'in', [...need.keys()]]]], { fields: ['product_id', 'product_qty'], limit: 200 })) as Record<string, unknown>[];
      for (const r of rows) {
        const id = Array.isArray(r.product_id) ? Number(r.product_id[0]) : 0;
        planned.set(id, (planned.get(id) ?? 0) + Number(r.product_qty ?? 0));
      }
    } catch {
      // Not known: show the full amount.
    }
  }
  const out: ToMake[] = [];
  for (const [productId, n] of need) {
    const f = free.get(productId);
    const short = makeShort(n.qty, f);
    if (short <= 0) continue;
    const have = Math.min(short, planned.get(productId) ?? 0);
    out.push({ productId, name: n.name, need: n.qty, free: Math.max(0, f ?? 0), short: Math.round((short - have) * 1000) / 1000, planned: have });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Plans a batch for something short: a draft batch from the product's recipe, like the Plan page saves. Null when the product has no recipe. */
export async function planMakeChange(c: Client, productId: number, qty: number): Promise<NewChange | null> {
  const recipe = (await loadRecipes(c)).find((r) => r.productId === productId);
  return recipe ? planBatchChange(recipe, qty) : null;
}
