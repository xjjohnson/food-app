/**
 * Undo a finished batch with Odoo's own Unbuild (mrp.unbuild): the finished
 * jars come back out of stock and the ingredients go back in. For a batch
 * that was logged by mistake. Needs signal (it is not queued: whether it can
 * be undone depends on stock Odoo has right now). Kept free of React.
 */
import { m2oId, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export interface Unbuild {
  id: number;
  state: string;
  qty: number;
}

/** Unbuilds already made for a batch. Empty when this Odoo has none (or no Unbuild). */
export async function loadUnbuilds(c: Client, batchId: number): Promise<Unbuild[]> {
  try {
    const rows = (await c.call('mrp.unbuild', 'search_read', [[['mo_id', '=', batchId]]], { fields: ['state', 'product_qty'] })) as { id: number; state?: unknown; product_qty?: unknown }[];
    return rows.map((r) => ({ id: r.id, state: String(r.state ?? ''), qty: Number(r.product_qty ?? 0) }));
  } catch {
    return [];
  }
}

export const alreadyUndone = (u: Unbuild[]) => u.some((x) => x.state === 'done');

const NOT_ENOUGH = 'There is not enough of this in stock to take apart. Some of it may already be sold or used. Nothing was changed.';

/** Makes the unbuild for a finished batch and validates it. Throws plain words when Odoo can't. */
export async function undoBatch(c: Client, batchId: number): Promise<void> {
  const base = ['product_id', 'product_uom_id', 'bom_id', 'qty_produced', 'product_qty', 'state'];
  let r: Record<string, unknown> | undefined;
  try {
    [r] = (await c.call('mrp.production', 'read', [[batchId]], { fields: [...base, 'lot_producing_ids'] })) as Record<string, unknown>[];
  } catch {
    [r] = (await c.call('mrp.production', 'read', [[batchId]], { fields: base })) as Record<string, unknown>[];
  }
  if (!r) throw new Error('That batch was not found in Odoo.');
  if (r.state !== 'done') throw new Error('Only a finished batch can be undone.');
  if (alreadyUndone(await loadUnbuilds(c, batchId))) throw new Error('This batch was already undone.');
  const qty = Number(r.qty_produced) || Number(r.product_qty) || 0;
  if (!(qty > 0)) throw new Error('Odoo has no made amount for this batch.');
  const lot = Array.isArray(r.lot_producing_ids) ? (r.lot_producing_ids as number[])[0] : 0;
  const vals: Record<string, unknown> = {
    mo_id: batchId,
    product_id: m2oId(r.product_id),
    product_uom_id: m2oId(r.product_uom_id),
    product_qty: qty,
    ...(m2oId(r.bom_id) ? { bom_id: m2oId(r.bom_id) } : {}),
    ...(lot ? { lot_id: lot } : {}),
  };
  const id = (await c.call('mrp.unbuild', 'create', [vals], {})) as number;
  let res: unknown;
  try {
    res = await c.call('mrp.unbuild', 'action_validate', [[id]], {});
  } catch (e) {
    await c.call('mrp.unbuild', 'unlink', [[id]], {}).catch(() => undefined);
    throw e;
  }
  // Odoo answers with a question screen (not enough stock) instead of doing it.
  if (res && typeof res === 'object' && 'res_model' in res) {
    await c.call('mrp.unbuild', 'unlink', [[id]], {}).catch(() => undefined);
    throw new Error(NOT_ENOUGH);
  }
}
