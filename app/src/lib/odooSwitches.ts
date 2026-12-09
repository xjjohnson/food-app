/**
 * Odoo settings the owner may switch on from the app (Management, Odoo
 * setup). Each one says in plain words what it changes, asks the owner to
 * confirm, then does what Odoo's own Settings screen would do. Nothing here
 * runs by itself: it is only called from the owner's button.
 *
 * Kept free of React; the client is passed in.
 */
import { m2oId, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call' | 'hasGroup'>;

export interface OdooSwitch {
  id: 'lots' | 'expiry' | 'fefo' | 'workorders' | 'locations';
  label: string;
  /** What it changes in Odoo, in plain words, shown before the owner confirms. */
  does: string;
}

export const SWITCHES: OdooSwitch[] = [
  { id: 'lots', label: 'Batch numbers (lots)', does: 'Turns on Odoo Inventory, Settings, Lots & Serial Numbers, so each batch can have its own number.' },
  { id: 'expiry', label: 'Use-by dates', does: 'Turns on Odoo Inventory, Settings, Expiration Dates. Odoo installs its Expiry module, which can take a minute.' },
  { id: 'fefo', label: 'Oldest use-by first', does: 'Sets the removal rule of your top product category to First Expiry, First Out, so Odoo takes the batch that expires first. Needs Use-by dates.' },
  { id: 'workorders', label: 'Recipe steps (Work Orders)', does: 'Turns on Odoo Manufacturing, Settings, Work Orders, so recipes can have steps.' },
  { id: 'locations', label: 'Storage places', does: 'Turns on Odoo Inventory, Settings, Storage Locations, so stock can be kept in different places.' },
];

export type SwitchState = { on: boolean; note?: string } | { on: null; note: string };

const GROUP: Record<string, string> = {
  lots: 'stock.group_production_lot',
  workorders: 'mrp.group_mrp_routings',
  locations: 'stock.group_stock_multi_locations',
};
const FIELD: Record<string, string> = {
  lots: 'group_stock_production_lot',
  expiry: 'module_product_expiry',
  workorders: 'group_mrp_routings',
  locations: 'group_stock_multi_locations',
};

async function expiryOn(c: Client): Promise<boolean> {
  const rows = (await c.call('ir.module.module', 'search_read', [[['name', '=', 'product_expiry'], ['state', '=', 'installed']]], { fields: ['name'], limit: 1 })) as unknown[];
  return rows.length > 0;
}

/** The First Expiry, First Out rule record (it exists once the Expiry module is installed), or 0. */
async function fefoRuleId(c: Client): Promise<number> {
  const rows = (await c.call('ir.model.data', 'search_read', [[['module', '=', 'product_expiry'], ['name', '=', 'removal_fefo']]], { fields: ['res_id'], limit: 1 })) as { res_id?: number }[];
  return typeof rows[0]?.res_id === 'number' ? rows[0].res_id : 0;
}

/** The top product categories: a removal rule set on one covers everything under it. */
async function rootCategories(c: Client): Promise<{ id: number; removal_strategy_id?: unknown }[]> {
  return (await c.call('product.category', 'search_read', [[['parent_id', '=', false]]], { fields: ['removal_strategy_id'] })) as { id: number; removal_strategy_id?: unknown }[];
}

/** Where each switch stands now. Only reads. */
export async function switchStates(c: Client): Promise<Record<string, SwitchState>> {
  const out: Record<string, SwitchState> = {};
  for (const s of SWITCHES) {
    try {
      if (s.id === 'expiry') out[s.id] = { on: await expiryOn(c) };
      else if (s.id === 'fefo') {
        const fields = (await c.call('product.category', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
        if (!('removal_strategy_id' in fields)) {
          out[s.id] = { on: null, note: 'This Odoo has no removal rule on categories.' };
          continue;
        }
        const rule = await fefoRuleId(c);
        if (!rule) {
          out[s.id] = { on: false, note: 'Turn on Use-by dates first.' };
          continue;
        }
        const roots = await rootCategories(c);
        out[s.id] = { on: roots.length > 0 && roots.every((r) => m2oId(r.removal_strategy_id) === rule) };
      } else out[s.id] = { on: await c.hasGroup(GROUP[s.id]!) };
    } catch {
      out[s.id] = { on: null, note: 'Couldn’t read this from Odoo.' };
    }
  }
  return out;
}

/** Switches one setting on, as Odoo's Settings screen does. Safe to run again. */
export async function turnOn(c: Client, id: OdooSwitch['id']): Promise<void> {
  if (id === 'fefo') {
    const rule = await fefoRuleId(c);
    if (!rule) throw new Error('Turn on Use-by dates first. Odoo has no First Expiry rule until then.');
    const roots = await rootCategories(c);
    const todo = roots.filter((r) => m2oId(r.removal_strategy_id) !== rule).map((r) => r.id);
    if (todo.length) await c.call('product.category', 'write', [todo, { removal_strategy_id: rule }], {});
    return;
  }
  const settings = (await c.call('res.config.settings', 'create', [{ [FIELD[id]!]: true }], {})) as number;
  await c.call('res.config.settings', 'execute', [[settings]], {});
}
