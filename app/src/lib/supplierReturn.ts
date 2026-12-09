/**
 * Send goods back to a supplier with Odoo's own Return wizard
 * (stock.return.picking): Odoo makes the return transfer, the app validates it
 * so the stock comes off. The supplier's credit note is made in Odoo. Needs
 * signal: whether goods can go back depends on stock Odoo has right now.
 * Kept free of React.
 */
import { m2oId, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export interface Returnable {
  pickingId: number;
  pickingName: string;
  moveId: number;
  productId: number;
  name: string;
  /** What arrived on that delivery. */
  qty: number;
}

/** What came on the order's finished deliveries, line by line. */
export async function loadReturnable(c: Client, orderId: number): Promise<Returnable[]> {
  const [o] = (await c.call('purchase.order', 'read', [[orderId]], { fields: ['picking_ids'] })) as { picking_ids?: number[] }[];
  const ids = o?.picking_ids ?? [];
  if (!ids.length) return [];
  const picks = (await c.call('stock.picking', 'search_read', [[['id', 'in', ids], ['state', '=', 'done'], ['picking_type_code', '=', 'incoming']]], { fields: ['name'] })) as { id: number; name?: string }[];
  if (!picks.length) return [];
  const moves = (await c.call('stock.move', 'search_read', [[['picking_id', 'in', picks.map((p) => p.id)], ['state', '=', 'done']]], { fields: ['picking_id', 'product_id', 'quantity'] })) as Record<string, unknown>[];
  return moves
    .map((m) => ({
      pickingId: m2oId(m.picking_id),
      pickingName: String(picks.find((p) => p.id === m2oId(m.picking_id))?.name ?? ''),
      moveId: m.id as number,
      productId: m2oId(m.product_id),
      name: Array.isArray(m.product_id) ? String(m.product_id[1] ?? '') : '',
      qty: Number(m.quantity ?? 0),
    }))
    .filter((r) => r.qty > 0);
}

/**
 * Returns the chosen amounts of one delivery and validates the return, so the
 * stock comes off. Throws plain words if Odoo can't.
 */
export async function returnToSupplier(c: Client, pickingId: number, wanted: { moveId: number; qty: number }[]): Promise<void> {
  const chosen = wanted.filter((w) => w.qty > 0);
  if (!chosen.length) throw new Error('Type how many to send back.');
  const ctx = { active_id: pickingId, active_ids: [pickingId], active_model: 'stock.picking' };
  const wiz = (await c.call('stock.return.picking', 'create', [{ picking_id: pickingId }], { context: ctx })) as number;
  const lines = (await c.call('stock.return.picking.line', 'search_read', [[['wizard_id', '=', wiz]]], { fields: ['move_id', 'quantity'], context: ctx })) as { id: number; move_id?: unknown; quantity?: number }[];
  for (const l of lines) {
    const want = chosen.find((w) => w.moveId === m2oId(l.move_id));
    await c.call('stock.return.picking.line', 'write', [[l.id], { quantity: want ? want.qty : 0 }], { context: ctx });
  }
  const res = (await c.call('stock.return.picking', 'action_create_returns', [[wiz]], { context: ctx })) as { res_id?: number } | null;
  const returnId = typeof res?.res_id === 'number' ? res.res_id : 0;
  if (!returnId) throw new Error('Odoo made no return. Nothing was changed.');
  await c.call('stock.picking', 'button_validate', [[returnId]], { context: { skip_backorder: true, skip_sms: true, skip_immediate: true } });
}
