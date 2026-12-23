/**
 * The Today card on the home screen: for each of the person's roles, what
 * needs doing now, counted from Odoo. Only counts; nothing is saved.
 *
 * Kept free of React; the client is passed in, so tests use a fake.
 */
import { dayStart, ymd } from './dates';
import { loadRules } from './ingredients';
import { isNoSignal, type OdooClient } from './odoo';
import { loadAlerting } from './stock';
import type { RoleId, Roles } from './roles';
import { loadBoard } from './deliveryBoard';
import { loadOrderStatus } from './sellStatus';

type Client = Pick<OdooClient, 'call' | 'session'>;

export interface TodayItem {
  id: string;
  title: string;
  count: number;
  /** The area this opens. */
  area: string;
  /** Where in that area it opens (for example the Pack side of the Sold board). */
  go?: string;
  role: RoleId | 'any';
}

const count = async (c: Client, model: string, domain: unknown[]) => Number(await c.call(model, 'search_count', [domain])) || 0;

/** The things waiting for this person. A count that can't be read (an app not installed, no access) is left out. */
const inFlight = new WeakMap<object, Map<string, Promise<TodayItem[]>>>();

/** The same as loadToday, but while one read is under way, another asking for the same thing (Home and the tab dots) shares it. */
export function loadTodayShared(c: Client, roles: Roles): Promise<TodayItem[]> {
  let m = inFlight.get(c);
  if (!m) inFlight.set(c, (m = new Map()));
  const k = JSON.stringify(roles);
  let p = m.get(k);
  if (!p) {
    p = loadToday(c, roles).finally(() => m!.delete(k));
    m.set(k, p);
  }
  return p;
}

export async function loadToday(c: Client, roles: Roles): Promise<TodayItem[]> {
  // All the counts are asked at the same time (not one after another), and the settings are read once.
  const jobs: Promise<TodayItem | null>[] = [];
  const add = async (item: Omit<TodayItem, 'count'>, get: () => Promise<number>) => {
    if (!(item.role === 'any' || roles.owner || roles[item.role])) return;
    jobs.push(
      (async () => {
        try {
          return { ...item, count: await get() };
        } catch (e) {
          // No signal is not "nothing waiting": let the caller keep the last numbers.
          if (isNoSignal(e)) throw e;
          // Not readable for this person: skip it.
          return null;
        }
      })(),
    );
  };
  await add({ id: 'batches', title: 'Batches to make or finish', area: 'production', role: 'production' }, async () => {
    return count(c, 'mrp.production', [['state', 'in', ['confirmed', 'progress', 'to_close']]]);
  });
  // The same count as the To pack button on Sell: every delivery not packed yet, due today or later.
  await add({ id: 'orders', title: 'Orders to pack', area: 'orders', go: 'board:pack', role: 'shipping' }, async () => (await loadOrderStatus(c)).toPack);
  await add({ id: 'expiring', title: 'Batches close to their use-by date', area: 'stock', role: 'inventory' }, async () => (await loadAlerting(c)).length);
  await add({ id: 'low', title: 'Ingredients running low', area: 'ingredients', go: 'low', role: 'inventory' }, async () => (await loadRules(c, true)).length);
  await add({ id: 'deliveries', title: 'Deliveries to check in', area: 'ingredients', go: 'receipts', role: 'inventory' }, () => count(c, 'stock.picking', [['picking_type_code', '=', 'incoming'], ['state', '=', 'assigned']]));
  await add({ id: 'web-new', title: 'New website orders (last 3 days)', area: 'orders', role: 'shipping' }, () => count(c, 'sale.order', [['website_id', '!=', false], ['state', '=', 'sale'], ['date_order', '>=', dayStart(ymd(new Date(Date.now() - 3 * 86400000)))]]));
  await add({ id: 'owed', title: 'Invoices not paid yet', area: 'invoices', role: 'sales' }, async () => {
    return count(c, 'account.move', [['move_type', '=', 'out_invoice'], ['state', '=', 'posted'], ['payment_state', 'in', ['not_paid', 'partial']]]);
  });
  // The same list the delivery board shows on its To pack side: due today or earlier, not packed, and not waiting on product.
  await add({ id: 'out-today', title: 'Deliveries and pickups due today', area: 'orders', go: 'board:pack', role: 'shipping' }, async () => (await loadBoard(c)).filter((r) => r.step === 'pack' && !r.later && !r.short).length);
  return (await Promise.all(jobs)).filter((x): x is TodayItem => x !== null);
}
