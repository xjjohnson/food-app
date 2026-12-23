/**
 * The pull list: every product to take off the shelf for the orders that can
 * be packed now, added up across orders. Read only. What is needed and what is
 * on the shelf come from Odoo; the ticks stay on this phone.
 *
 * Kept free of React; the client is passed in.
 */
import { loadBoard } from './deliveryBoard';
import { m2oId, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export type PullFilter = 'all' | 'due' | 'pickup';

export interface PullOrder {
  /** The delivery's id in Odoo. */
  id: number;
  pickup: boolean;
  /** Due after today. */
  later: boolean;
}

export interface PullData {
  orders: PullOrder[];
  /** One line per product on each order. */
  lines: { orderId: number; productId: number; name: string; qty: number }[];
  /** How many are on the shelf, by product. Only products Odoo counts stock for. */
  shelf: Record<number, number>;
}

export interface PullRow {
  productId: number;
  name: string;
  qty: number;
  orders: number;
  /** Null when Odoo doesn't count stock for it. */
  onShelf: number | null;
  /** How many of these were ticked as pulled. */
  pulled: number;
  done: boolean;
  /** Every tick this row stands for: one per order. */
  keys: string[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** The same orders as the To pack side of the board: waiting to be packed, with product to fill them. */
export async function loadPull(c: Client, now = new Date()): Promise<PullData> {
  const orders = (await loadBoard(c, now)).filter((o) => o.step === 'pack' && !o.short).map((o) => ({ id: o.id, pickup: !!o.pickup, later: !!o.later }));
  if (!orders.length) return { orders, lines: [], shelf: {} };
  const moves = (await c.call('stock.move', 'search_read', [[['picking_id', 'in', orders.map((o) => o.id)], ['state', '!=', 'cancel']]], { fields: ['picking_id', 'product_id', 'product_qty', 'product_uom_qty'] })) as Record<string, unknown>[];
  const by = new Map<string, PullData['lines'][number]>();
  for (const m of moves) {
    const orderId = m2oId(m.picking_id);
    const productId = m2oId(m.product_id);
    // product_qty is in the product's own unit, the same one the shelf is counted in.
    const qty = Number(m.product_qty || m.product_uom_qty || 0);
    if (!productId || qty <= 0) continue;
    const key = tickKey(orderId, productId);
    const cur = by.get(key);
    if (cur) cur.qty = r3(cur.qty + qty);
    else by.set(key, { orderId, productId, name: Array.isArray(m.product_id) ? String(m.product_id[1] ?? '') : '', qty });
  }
  const lines = [...by.values()];
  const ids = [...new Set(lines.map((l) => l.productId))];
  const prods = ids.length ? ((await c.call('product.product', 'read', [ids], { fields: ['qty_available', 'is_storable'] })) as Record<string, unknown>[]) : [];
  const shelf: Record<number, number> = {};
  for (const p of prods) if (p.is_storable === true) shelf[p.id as number] = Number(p.qty_available ?? 0);
  return { orders, lines, shelf };
}

/** A tick belongs to one product on one order, so a new order for the same jar shows as still to pull. */
export const tickKey = (orderId: number, productId: number) => `${orderId}:${productId}`;

/** Orders on each filter. Late orders count as due. */
export const pullOrders = (d: PullData, f: PullFilter) => d.orders.filter((o) => (f === 'pickup' ? o.pickup : f === 'due' ? !o.later : true));

/** One row per product for the orders on this filter, by name. */
export function pullRows(d: PullData, f: PullFilter, ticks: ReadonlySet<string>): PullRow[] {
  const on = new Set(pullOrders(d, f).map((o) => o.id));
  const rows = new Map<number, PullRow>();
  for (const l of d.lines) {
    if (!on.has(l.orderId)) continue;
    const row = rows.get(l.productId) ?? { productId: l.productId, name: l.name, qty: 0, orders: 0, onShelf: d.shelf[l.productId] ?? null, pulled: 0, done: true, keys: [] };
    const key = tickKey(l.orderId, l.productId);
    row.qty = r3(row.qty + l.qty);
    row.orders++;
    row.keys.push(key);
    if (ticks.has(key)) row.pulled = r3(row.pulled + l.qty);
    else row.done = false;
    rows.set(l.productId, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Ticks or unticks a row. Ticks for orders no longer waiting are dropped, so the list on the phone stays small. */
export function toggleRow(d: PullData, ticks: ReadonlySet<string>, row: PullRow): Set<string> {
  const live = new Set(d.lines.map((l) => tickKey(l.orderId, l.productId)));
  const next = new Set([...ticks].filter((k) => live.has(k)));
  for (const k of row.keys) {
    if (row.done) next.delete(k);
    else next.add(k);
  }
  return next;
}
