/**
 * What the product hub and the Products list read from Odoo. Only reads:
 * every change still goes through the queue from the Edit tab.
 *
 * The app works out no price, tax, cost or margin. Cost fields are read only
 * for the owner (`owner` true); other roles never ask Odoo for them.
 */
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const name2 = (v: unknown) => (Array.isArray(v) ? String(v[1] ?? '') : '');
const day = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '');

export type ProductFilter = 'all' | 'sellall' | 'sold' | 'pos' | 'off' | 'ingredients' | 'archived';

/** The tabs on Sell, Products to sell. "All" there leaves out plain ingredients. */
export const SELL_FILTERS: { id: ProductFilter; label: string }[] = [
  { id: 'sellall', label: 'All' },
  { id: 'sold', label: 'For sale' },
  { id: 'pos', label: 'POS' },
  { id: 'off', label: 'Turned off' },
  { id: 'archived', label: 'Archived' },
];

export const PRODUCT_FILTERS: { id: ProductFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sold', label: 'Sold' },
  { id: 'off', label: 'Turned off' },
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'archived', label: 'Archived' },
];

export interface ProductItem {
  id: number;
  name: string;
  category: string;
  price: number;
  onHand: number;
  unit: string;
  tracked: boolean;
  canSell: boolean;
  inPos: boolean;
}

/** The Odoo search for the list: what the filter and the typed text ask for. */
export function productDomain(filter: ProductFilter, text: string): unknown[] {
  const d: unknown[] = [];
  if (filter === 'archived') d.push(['active', '=', false]);
  if (filter === 'sellall') d.push('|', ['sale_ok', '=', true], ['purchase_ok', '=', false]);
  if (filter === 'sold') d.push(['sale_ok', '=', true]);
  if (filter === 'pos') d.push(['available_in_pos', '=', true]);
  // Not for sale and not bought either: a finished product that was turned off (ingredients are bought).
  if (filter === 'off') d.push(['sale_ok', '=', false], ['purchase_ok', '=', false]);
  if (filter === 'ingredients') d.push(['purchase_ok', '=', true], ['sale_ok', '=', false]);
  const q = text.trim();
  if (q) d.push('|', '|', ['name', 'ilike', q], ['default_code', 'ilike', q], ['barcode', 'ilike', q]);
  return d;
}

/** Odoo's own discount items (POS and loyalty rewards): they are not products a person makes or sells. */
export async function discountItemIds(c: Client): Promise<number[]> {
  try {
    const rows = (await c.call('loyalty.reward', 'search_read', [[]], { fields: ['discount_line_product_id'], limit: 500, context: { active_test: false } })) as Record<string, unknown>[];
    const ids = new Set<number>();
    for (const r of rows) {
      const v = r.discount_line_product_id;
      if (Array.isArray(v) && typeof v[0] === 'number') ids.add(v[0]);
    }
    return [...ids];
  } catch {
    return [];
  }
}

export async function loadProductList(c: Client, filter: ProductFilter, text: string): Promise<ProductItem[]> {
  // Point of Sale may not be installed, so its field is asked for only when Odoo has it.
  const have = (await c.call('product.template', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
  const hasPos = 'available_in_pos' in have;
  const skip = filter === 'archived' ? [] : await discountItemIds(c);
  const base: unknown[] = hasPos || filter !== 'pos' ? productDomain(filter, text) : [['id', '=', 0]];
  if (skip.length) base.push(['product_variant_ids', 'not in', skip]);
  const rows = (await c.call('product.template', 'search_read', [base], {
    fields: ['name', 'categ_id', 'list_price', 'qty_available', 'uom_id', 'is_storable', 'sale_ok', ...(hasPos ? ['available_in_pos'] : [])],
    order: 'name asc',
    limit: 2000,
    context: { active_test: filter !== 'archived' },
  })) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: r.id as number,
    name: String(r.name),
    category: name2(r.categ_id),
    price: num(r.list_price),
    onHand: num(r.qty_available),
    unit: name2(r.uom_id),
    tracked: r.is_storable === true,
    canSell: r.sale_ok === true,
    inPos: r.available_in_pos === true,
  }));
}

/** A category name as people read it: Odoo's "All / " start is dropped. */
export const categoryLabel = (name: string) => name.replace(/^All\s*\/\s*/i, '').trim() || 'No category';

export interface CategoryGroup {
  name: string;
  items: ProductItem[];
}

/** Products grouped by category, A to Z. Categories with nothing in them still show when listed in `extra`. */
export function groupByCategory(items: ProductItem[], extra: string[] = []): CategoryGroup[] {
  const map = new Map<string, ProductItem[]>();
  for (const e of extra) if (!map.has(categoryLabel(e))) map.set(categoryLabel(e), []);
  for (const p of items) {
    const k = categoryLabel(p.category);
    map.set(k, [...(map.get(k) ?? []), p]);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, list]) => ({ name, items: list }));
}

/** Odoo category names a person can sell from: not the "All" root and not raw materials. */
export const sellableCategoryNames = (names: string[]) => names.filter((n) => !/^all$/i.test(n.trim()) && !/raw material/i.test(n));

export interface HubSummary {
  name: string;
  price: number;
  onHand: number;
  forecast: number;
  unit: string;
  category: string;
  reference: string;
  barcode: string;
  canSell: boolean;
  canBuy: boolean;
  inPos: boolean;
  /** Owner only. null for everyone else, never read for them. */
  cost: number | null;
}

export async function loadSummary(c: Client, templateId: number, owner: boolean): Promise<HubSummary | null> {
  const f = (await c.call('product.template', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
  const want = ['name', 'list_price', 'qty_available', 'virtual_available', 'uom_id', 'categ_id', 'default_code', 'barcode', 'sale_ok', 'purchase_ok', 'available_in_pos', ...(owner ? ['standard_price'] : [])].filter((n) => n in f);
  const [r] = (await c.call('product.template', 'read', [[templateId]], { fields: want })) as Record<string, unknown>[];
  if (!r) return null;
  return {
    name: String(r.name ?? ''),
    price: num(r.list_price),
    onHand: num(r.qty_available),
    forecast: num(r.virtual_available),
    unit: name2(r.uom_id),
    category: name2(r.categ_id),
    reference: typeof r.default_code === 'string' ? r.default_code : '',
    barcode: typeof r.barcode === 'string' ? r.barcode : '',
    canSell: r.sale_ok === true,
    canBuy: r.purchase_ok === true,
    inPos: r.available_in_pos === true,
    cost: owner && 'standard_price' in r ? num(r.standard_price) : null,
  };
}

export interface StockPlace {
  place: string;
  lot: string;
  onHand: number;
  reserved: number;
}

export interface ReorderRule {
  id: number;
  min: number;
  max: number;
}

export interface StockInfo {
  places: StockPlace[];
  rule: ReorderRule | null;
}

export async function loadStockInfo(c: Client, variantIds: number[]): Promise<StockInfo> {
  if (!variantIds.length) return { places: [], rule: null };
  const quants = (await c.call('stock.quant', 'search_read', [[['product_id', 'in', variantIds], ['location_id.usage', '=', 'internal']]], { fields: ['location_id', 'lot_id', 'quantity', 'reserved_quantity'], limit: 200 }).catch(() => [])) as Record<string, unknown>[];
  const rules = (await c.call('stock.warehouse.orderpoint', 'search_read', [[['product_id', 'in', variantIds]]], { fields: ['product_min_qty', 'product_max_qty'], limit: 1 }).catch(() => [])) as Record<string, unknown>[];
  const rule = rules[0];
  return {
    places: quants.map((q) => ({ place: name2(q.location_id), lot: name2(q.lot_id), onHand: num(q.quantity), reserved: num(q.reserved_quantity) })),
    rule: rule ? { id: rule.id as number, min: num(rule.product_min_qty), max: num(rule.product_max_qty) } : null,
  };
}

export interface MadeBatch {
  id: number;
  name: string;
  state: string;
  qty: number;
  date: string;
}

export async function loadMadeBatches(c: Client, variantIds: number[]): Promise<MadeBatch[]> {
  if (!variantIds.length) return [];
  const rows = (await c.call('mrp.production', 'search_read', [[['product_id', 'in', variantIds]]], { fields: ['name', 'state', 'product_qty', 'date_start'], order: 'id desc', limit: 10 }).catch(() => [])) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), state: String(r.state ?? ''), qty: num(r.product_qty), date: day(r.date_start) }));
}

export const STATE_WORDS: Record<string, string> = { draft: 'Planned', confirmed: 'Ready to start', progress: 'Making', to_close: 'Ready to finish', done: 'Done', cancel: 'Cancelled' };

/** Ids of the product's variants, for the stock and batch reads. */
export async function variantIdsOf(c: Client, templateId: number): Promise<number[]> {
  const rows = (await c.call('product.product', 'search_read', [[['product_tmpl_id', '=', templateId]]], { fields: ['id'], limit: 100 })) as Record<string, unknown>[];
  return rows.map((r) => r.id as number);
}

export interface UsedIn {
  id: number;
  recipe: string;
  qty: number;
  unit: string;
}

/** The recipes (bills of materials) that use these products as an ingredient, with the amount in each. */
export async function loadUsedIn(c: Client, variantIds: number[]): Promise<UsedIn[]> {
  if (!variantIds.length) return [];
  const rows = (await c.call('mrp.bom.line', 'search_read', [[['product_id', 'in', variantIds]]], { fields: ['bom_id', 'product_qty', 'product_uom_id'], limit: 100 }).catch(() => [])) as Record<string, unknown>[];
  return rows.map((r) => ({ id: Array.isArray(r.bom_id) ? Number(r.bom_id[0]) : 0, recipe: name2(r.bom_id), qty: num(r.product_qty), unit: name2(r.product_uom_id) })).filter((r) => r.id);
}

export interface Bought {
  id: number;
  order: string;
  vendor: string;
  date: string;
  qty: number;
  received: number;
  price: number;
  state: string;
}

/** Past and open purchase order lines for these products, newest first. Price is read only for the owner. */
export async function loadPurchaseHistory(c: Client, variantIds: number[], owner: boolean): Promise<Bought[]> {
  if (!variantIds.length) return [];
  const rows = (await c.call('purchase.order.line', 'search_read', [[['product_id', 'in', variantIds]]], {
    fields: ['order_id', 'partner_id', 'product_qty', 'qty_received', 'date_order', 'state', ...(owner ? ['price_unit'] : [])],
    order: 'id desc',
    limit: 20,
  }).catch(() => [])) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, order: name2(r.order_id), vendor: name2(r.partner_id), date: day(r.date_order), qty: num(r.product_qty), received: num(r.qty_received), price: num(r.price_unit), state: String(r.state ?? '') }));
}

export const PO_WORDS: Record<string, string> = { draft: 'Draft', sent: 'Sent', 'to approve': 'To approve', purchase: 'Ordered', done: 'Done', cancel: 'Cancelled' };

/** The attribute values of a size, like "8 oz" and "Quilted". Read only; changing them adds or removes sizes in Odoo. */
export async function loadSizeValues(c: Client, variantId: number): Promise<string[]> {
  try {
    const [p] = (await c.call('product.product', 'read', [[variantId]], { fields: ['product_template_variant_value_ids'] })) as Record<string, unknown>[];
    const ids = (p?.product_template_variant_value_ids as number[]) ?? [];
    if (!ids.length) return [];
    const vals = (await c.call('product.template.attribute.value', 'read', [ids], { fields: ['display_name', 'name'] })) as Record<string, unknown>[];
    return vals.map((v) => String(v.name ?? v.display_name ?? ''));
  } catch {
    return [];
  }
}

export interface SizeSummary {
  name: string;
  price: number;
  extra: number;
  onHand: number;
  forecast: number;
  reference: string;
  barcode: string;
  weight: number;
  volume: number;
  active: boolean;
  cost: number | null;
}

export async function loadSizeSummary(c: Client, variantId: number, owner: boolean): Promise<SizeSummary | null> {
  const f = (await c.call('product.product', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
  const want = ['display_name', 'lst_price', 'price_extra', 'qty_available', 'virtual_available', 'default_code', 'barcode', 'weight', 'volume', 'active', ...(owner ? ['standard_price'] : [])].filter((n) => n in f);
  const [r] = (await c.call('product.product', 'read', [[variantId]], { fields: want, context: { active_test: false } })) as Record<string, unknown>[];
  if (!r) return null;
  return {
    name: String(r.display_name ?? ''),
    price: num(r.lst_price),
    extra: num(r.price_extra),
    onHand: num(r.qty_available),
    forecast: num(r.virtual_available),
    reference: typeof r.default_code === 'string' ? r.default_code : '',
    barcode: typeof r.barcode === 'string' ? r.barcode : '',
    weight: num(r.weight),
    volume: num(r.volume),
    active: r.active !== false,
    cost: owner && 'standard_price' in r ? num(r.standard_price) : null,
  };
}
