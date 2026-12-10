/**
 * How Odoo works out what things cost. With "Average Cost" on a product
 * category, Odoo sets a product's cost itself from what was paid for each
 * delivery and each batch, so the app shows Cost as read-only there. The app
 * only reads this. It never changes a costing method.
 *
 * Kept free of React; the client is passed in.
 */
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export const COST_METHODS: Record<string, string> = { standard: 'Standard Price', average: 'Average Cost (AVCO)', fifo: 'First In First Out (FIFO)' };

export interface CategoryCosting {
  id: number;
  name: string;
  method: string;
  /** "Automated" or "Manual", as Odoo says. Empty when this Odoo doesn't say. */
  valuation: string;
}

/** The costing method of one product category, or '' when unreadable. */
export async function categoryCostMethod(c: Client, categoryId: number): Promise<string> {
  try {
    const [r] = (await c.call('product.category', 'read', [[categoryId]], { fields: ['property_cost_method'] })) as { property_cost_method?: unknown }[];
    return typeof r?.property_cost_method === 'string' ? r.property_cost_method : '';
  } catch {
    return '';
  }
}

/** Every product category with its costing method and stock valuation. */
export async function loadCosting(c: Client): Promise<CategoryCosting[]> {
  const rows = (await c.call('product.category', 'search_read', [[]], { fields: ['complete_name', 'name', 'property_cost_method', 'property_valuation'], order: 'complete_name asc', limit: 100 })) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as number,
    name: String(r.complete_name || r.name || ''),
    method: typeof r.property_cost_method === 'string' ? r.property_cost_method : '',
    valuation: r.property_valuation === 'real_time' ? 'Automated' : r.property_valuation === 'periodic' || r.property_valuation === 'manual_periodic' ? 'Manual' : typeof r.property_valuation === 'string' ? r.property_valuation : '',
  }));
}

/** The categories not on Average Cost yet. */
export const notAverage = (rows: CategoryCosting[]) => rows.filter((r) => r.method && r.method !== 'average');

/**
 * Switches categories to Average Cost, so a finished batch gets its cost from
 * the ingredients by itself. Odoo does the working out. Only on the owner's tap.
 */
export async function setAverageCost(c: Client, categoryIds: number[]): Promise<void> {
  if (!categoryIds.length) return;
  await c.call('product.category', 'write', [categoryIds, { property_cost_method: 'average' }], {});
}

/**
 * Plain-words lines for the Developer screen. Raw material categories should
 * be on Average Cost; if not, it says so and what to change in Odoo.
 */
export function costingLines(rows: CategoryCosting[]): { label: string; ok: boolean; note: string }[] {
  return rows
    .filter((r) => r.method)
    .map((r) => {
      const raw = /raw/i.test(r.name);
      const ok = !raw || r.method === 'average';
      return {
        label: `Costing: ${r.name}`,
        ok,
        note: `${COST_METHODS[r.method] ?? r.method}${r.valuation ? `, stock value ${r.valuation}` : ''}${ok ? '' : '. Raw materials should be on Average Cost. Change it in Odoo: Inventory, Configuration, Product Categories.'}`,
      };
    });
}

/**
 * "Compute Price from BoM": Odoo's own button, run for each size of a product.
 * Odoo works out the cost from the recipe; the app works out nothing. Odoo
 * versions name the method differently, so the second name is the fallback.
 * Needs signal, and Odoo skips a size that has no recipe.
 */
export async function computeCostFromRecipe(c: Client, variantIds: number[]): Promise<void> {
  if (!variantIds.length) return;
  try {
    await c.call('product.product', 'action_bom_cost', [variantIds]);
  } catch (e) {
    if (!/action_bom_cost|has no attribute|not exist|Private methods/i.test(String((e as Error)?.message ?? e))) throw e;
    await c.call('product.product', 'button_bom_cost', [variantIds]);
  }
}
