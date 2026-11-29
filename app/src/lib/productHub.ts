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

export type ProductFilter = 'all' | 'sold' | 'ingredients' | 'archived';

export const PRODUCT_FILTERS: { id: ProductFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sold', label: 'Sold' },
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
}

/** The Odoo search for the list: what the filter and the typed text ask for. */
export function productDomain(filter: ProductFilter, text: string): unknown[] {
  const d: unknown[] = [];
  if (filter === 'archived') d.push(['active', '=', false]);
  if (filter === 'sold') d.push(['sale_ok', '=', true]);
  if (filter === 'ingredients') d.push(['purchase_ok', '=', true], ['sale_ok', '=', false]);
  const q = text.trim();
  if (q) d.push('|', '|', ['name', 'ilike', q], ['default_code', 'ilike', q], ['barcode', 'ilike', q]);
  return d;
}

export async function loadProductList(c: Client, filter: ProductFilter, text: string): Promise<ProductItem[]> {
  const rows = (await c.call('product.template', 'search_read', [productDomain(filter, text)], {
    fields: ['name', 'categ_id', 'list_price', 'qty_available', 'uom_id', 'is_storable'],
    order: 'name asc',
    limit: 100,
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
  }));
}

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
