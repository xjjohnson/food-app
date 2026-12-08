/**
 * A product's attribute lines, like Odoo's "Attributes & Variants" tab: each
 * line is an attribute (Jar size, Jar type) with the values this product
 * uses. Odoo makes and archives the sizes (variants) itself when a value or a
 * line is added or removed; the app only sends those changes.
 */
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
const nameOf = (v: unknown) => (Array.isArray(v) ? String(v[1] ?? '') : '');
const idOf = (v: unknown) => (Array.isArray(v) ? Number(v[0]) : typeof v === 'number' ? v : 0);

export interface AttrValue {
  /** The product.template.attribute.value row (holds the extra price). */
  ptavId: number;
  /** The product.attribute.value row. */
  valueId: number;
  name: string;
  extra: number;
  /** Odoo's Default Extra on the value. A product uses it unless it has its own price. */
  defaultExtra: number;
}

export interface AttrLine {
  id: number;
  attributeId: number;
  attribute: string;
  valueIds: number[];
  values: AttrValue[];
}

export async function loadAttributeLines(c: Client, templateId: number): Promise<AttrLine[]> {
  const [t] = (await c.call('product.template', 'read', [[templateId]], { fields: ['attribute_line_ids'] })) as Record<string, unknown>[];
  const lineIds = (t?.attribute_line_ids as number[]) ?? [];
  if (!lineIds.length) return [];
  const lines = (await c.call('product.template.attribute.line', 'read', [lineIds], { fields: ['attribute_id', 'value_ids', 'product_template_value_ids'] })) as Record<string, unknown>[];
  const ptavIds = lines.flatMap((l) => (l.product_template_value_ids as number[]) ?? []);
  const ptavs = ptavIds.length ? ((await c.call('product.template.attribute.value', 'read', [ptavIds], { fields: ['product_attribute_value_id', 'price_extra', 'name'] })) as Record<string, unknown>[]) : [];
  const byValue = new Map(ptavs.map((p) => [idOf(p.product_attribute_value_id), p]));
  const allValueIds = lines.flatMap((l) => (l.value_ids as number[]) ?? []);
  const defs = allValueIds.length ? ((await c.call('product.attribute.value', 'read', [allValueIds], { fields: ['default_extra_price'] })) as Record<string, unknown>[]) : [];
  const defaults = new Map(defs.map((d) => [d.id as number, num(d.default_extra_price)]));
  return lines.map((l) => {
    const valueIds = ((l.value_ids as number[]) ?? []).slice();
    return {
      id: l.id as number,
      attributeId: idOf(l.attribute_id),
      attribute: nameOf(l.attribute_id),
      valueIds,
      values: valueIds.map((vid) => {
        const p = byValue.get(vid);
        return { ptavId: p ? (p.id as number) : 0, valueId: vid, name: p ? String(p.name ?? '') : '', extra: p ? num(p.price_extra) : 0, defaultExtra: defaults.get(vid) ?? 0 };
      }),
    };
  });
}

export interface Named {
  id: number;
  name: string;
}

export async function loadAttributes(c: Client): Promise<Named[]> {
  const rows = (await c.call('product.attribute', 'search_read', [[]], { fields: ['name'], order: 'name asc', limit: 200 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name) }));
}

export async function loadAttributeValues(c: Client, attributeId: number): Promise<Named[]> {
  const rows = (await c.call('product.attribute.value', 'search_read', [[['attribute_id', '=', attributeId]]], { fields: ['name'], order: 'sequence asc, name asc', limit: 200 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name) }));
}

/** Names of the values in a line that Odoo does not yet know, shown as "already there" checks. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const addExistingValue = (product: string, line: AttrLine, v: Named): NewChange => ({
  label: `${product}: add ${line.attribute} ${v.name}`,
  model: 'product.template.attribute.line',
  method: 'write',
  args: [[line.id], { value_ids: [[4, v.id]] }],
});

/** A value Odoo does not have yet: made and added in one write. */
export const addNewValue = (product: string, line: AttrLine, name: string): NewChange => ({
  label: `${product}: add ${line.attribute} ${name.trim()}`,
  model: 'product.template.attribute.line',
  method: 'write',
  args: [[line.id], { value_ids: [[0, 0, { name: name.trim(), attribute_id: line.attributeId }]] }],
});

export const removeValue = (product: string, line: AttrLine, v: AttrValue): NewChange => ({
  label: `${product}: remove ${line.attribute} ${v.name}`,
  model: 'product.template.attribute.line',
  method: 'write',
  args: [[line.id], { value_ids: [[3, v.valueId]] }],
});

export const setExtraPrice = (product: string, line: AttrLine, v: AttrValue, extra: number): NewChange => ({
  label: `${product}: ${line.attribute} ${v.name} extra price`,
  model: 'product.template.attribute.value',
  method: 'write',
  args: [[v.ptavId], { price_extra: extra }],
});

/** A new attribute line with its first value (Odoo needs at least one). */
export const addLine = (templateId: number, product: string, attribute: Named, firstValue: Named | string): NewChange => ({
  label: `${product}: add ${attribute.name}`,
  model: 'product.template.attribute.line',
  method: 'create',
  args: [{ product_tmpl_id: templateId, attribute_id: attribute.id, value_ids: [typeof firstValue === 'string' ? [0, 0, { name: firstValue.trim(), attribute_id: attribute.id }] : [4, firstValue.id]] }],
  already: { model: 'product.template.attribute.line', domain: [['product_tmpl_id', '=', templateId], ['attribute_id', '=', attribute.id]] },
});

export const removeLine = (product: string, line: AttrLine): NewChange => ({
  label: `${product}: remove ${line.attribute}`,
  model: 'product.template.attribute.line',
  method: 'unlink',
  args: [[line.id]],
});

/** A brand new attribute, like "Lid color". Always made with variants created Instantly (Odoo's own choice, set on purpose so it can't be Dynamically or Never). Needs a signal, because the line that uses it needs its id. */
export const newAttribute = (name: string): NewChange => ({
  label: `New attribute: ${name.trim()}`,
  model: 'product.attribute',
  method: 'create',
  args: [{ name: name.trim(), create_variant: 'always' }],
  already: { model: 'product.attribute', domain: [['name', '=', name.trim()]] },
});

/** Several values at once: ones Odoo already has, and new names, in one write. */
export const addValues = (product: string, line: AttrLine, existing: Named[], newNames: string[]): NewChange => ({
  label: `${product}: add ${line.attribute} ${[...existing.map((e) => e.name), ...newNames.map((n) => n.trim())].join(', ')}`,
  model: 'product.template.attribute.line',
  method: 'write',
  args: [[line.id], { value_ids: [...existing.map((e) => [4, e.id]), ...newNames.map((n) => [0, 0, { name: n.trim(), attribute_id: line.attributeId }])] }],
});

/** A new attribute line with several first values. */
export const addLineWith = (templateId: number, product: string, attribute: Named, existing: Named[], newNames: string[]): NewChange => ({
  label: `${product}: add ${attribute.name}`,
  model: 'product.template.attribute.line',
  method: 'create',
  args: [{ product_tmpl_id: templateId, attribute_id: attribute.id, value_ids: [...existing.map((e) => [4, e.id]), ...newNames.map((n) => [0, 0, { name: n.trim(), attribute_id: attribute.id }])] }],
  already: { model: 'product.template.attribute.line', domain: [['product_tmpl_id', '=', templateId], ['attribute_id', '=', attribute.id]] },
});

/** How many sizes Odoo makes: one per mix of a value from each line. */
export const sizeCount = (lines: { values: unknown[] }[], extraLine?: number) => lines.reduce((n, l) => n * Math.max(1, l.values.length), 1) * (extraLine ?? 1);

/** Whether a value's price is its own for this product (not the default). */
export const hasOwnPrice = (v: AttrValue) => Math.abs(v.extra - v.defaultExtra) > 0.0001;

// ---- Management: the attributes themselves (Odoo's Attribute form) ----

export type DisplayType = 'radio' | 'pills' | 'select' | 'color' | 'multi' | 'image';
export const DISPLAY_TYPES: { id: DisplayType; label: string }[] = [
  { id: 'radio', label: 'Radio' },
  { id: 'pills', label: 'Pills' },
  { id: 'select', label: 'Select' },
  { id: 'color', label: 'Color' },
  { id: 'multi', label: 'Multi' },
  { id: 'image', label: 'Image' },
];
export type CreateVariant = 'always' | 'dynamic' | 'no_variant';
export const CREATE_VARIANTS: { id: CreateVariant; label: string }[] = [
  { id: 'always', label: 'Instantly' },
  { id: 'dynamic', label: 'Dynamically' },
  { id: 'no_variant', label: 'Never' },
];

export interface AttrDef {
  id: number;
  name: string;
  displayType: DisplayType;
  createVariant: CreateVariant;
  /** eCommerce filter: 'visible' or 'hidden'. Null when the shop app is not installed. */
  visibility: 'visible' | 'hidden' | null;
  /** How many products use it. */
  used: number;
}

export interface AttrDefValue {
  id: number;
  name: string;
  isCustom: boolean;
  defaultExtra: number;
  sequence: number;
}

const toDef = (r: Record<string, unknown>, used: number): AttrDef => ({
  id: r.id as number,
  name: String(r.name ?? ''),
  displayType: ((r.display_type as DisplayType) || 'radio'),
  createVariant: ((r.create_variant as CreateVariant) || 'always'),
  visibility: r.visibility === 'hidden' ? 'hidden' : r.visibility === 'visible' ? 'visible' : null,
  used,
});

export async function loadAttributeDefs(c: Client): Promise<AttrDef[]> {
  const base = ['name', 'display_type', 'create_variant'];
  let rows: Record<string, unknown>[];
  try {
    rows = (await c.call('product.attribute', 'search_read', [[]], { fields: [...base, 'visibility'], order: 'sequence asc, name asc', limit: 200 })) as Record<string, unknown>[];
  } catch {
    rows = (await c.call('product.attribute', 'search_read', [[]], { fields: base, order: 'sequence asc, name asc', limit: 200 })) as Record<string, unknown>[];
  }
  const out: AttrDef[] = [];
  for (const r of rows) {
    const used = Number(await c.call('product.template.attribute.line', 'search_count', [[['attribute_id', '=', r.id]]], {})) || 0;
    out.push(toDef(r, used));
  }
  return out;
}

export async function loadAttributeDefValues(c: Client, attributeId: number): Promise<AttrDefValue[]> {
  const rows = (await c.call('product.attribute.value', 'search_read', [[['attribute_id', '=', attributeId]]], { fields: ['name', 'is_custom', 'default_extra_price', 'sequence'], order: 'sequence asc, name asc', limit: 300 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), isCustom: !!r.is_custom, defaultExtra: num(r.default_extra_price), sequence: num(r.sequence) }));
}

export const saveAttributeDef = (id: number, name: string, vals: Record<string, unknown>): NewChange => ({
  label: `Option ${name}: save`,
  model: 'product.attribute',
  method: 'write',
  args: [[id], vals],
});

export const saveValueDef = (v: AttrDefValue, attribute: string, vals: Partial<{ name: string; is_custom: boolean; default_extra_price: number; sequence: number }>): NewChange => ({
  label: `${attribute} ${v.name}: save`,
  model: 'product.attribute.value',
  method: 'write',
  args: [[v.id], vals],
});

export const newValueDef = (attributeId: number, attribute: string, name: string, sequence: number): NewChange => ({
  label: `${attribute}: new value ${name.trim()}`,
  model: 'product.attribute.value',
  method: 'create',
  args: [{ name: name.trim(), attribute_id: attributeId, sequence }],
  already: { model: 'product.attribute.value', domain: [['attribute_id', '=', attributeId], ['name', '=', name.trim()]] },
});

/**
 * Which products use a value, and which of them follow its default price (their
 * price equals the old default) or keep their own. Odoo only copies the default
 * when a product gets the value, so following products are updated on purpose.
 */
export async function defaultPriceReach(c: Client, valueId: number, oldDefault: number): Promise<{ products: number; followIds: number[]; ownNames: string[] }> {
  const rows = (await c.call('product.template.attribute.value', 'search_read', [[['product_attribute_value_id', '=', valueId]]], { fields: ['price_extra', 'product_tmpl_id'], limit: 500 })) as Record<string, unknown>[];
  const same = (r: Record<string, unknown>) => Math.abs(num(r.price_extra) - oldDefault) <= 0.0001;
  return { products: rows.length, followIds: rows.filter(same).map((r) => r.id as number), ownNames: rows.filter((r) => !same(r)).map((r) => nameOf(r.product_tmpl_id)).filter(Boolean) };
}

/** Moves the products that follow the default to the new default (only when the owner taps for it). */
export const followNewDefault = (attribute: string, valueName: string, ptavIds: number[], price: number): NewChange => ({
  label: `${attribute} ${valueName}: update ${ptavIds.length} product price${ptavIds.length === 1 ? '' : 's'} to ${price}`,
  model: 'product.template.attribute.value',
  method: 'write',
  args: [ptavIds, { price_extra: price }],
});

// ---- eCommerce category of an attribute (the shop groups filters by it) ----

export interface CategoryField {
  /** The field on product.attribute, found by asking Odoo. */
  field: string;
  /** The model it points at, whose records are the categories. */
  relation: string;
}

/**
 * Finds the shop category field on product.attribute by asking Odoo what fields
 * it has, so it only shows where the shop app has it. Null when there is none.
 */
export async function loadCategoryField(c: Client): Promise<CategoryField | null> {
  try {
    const f = (await c.call('product.attribute', 'fields_get', [], { attributes: ['string', 'type', 'relation'] })) as Record<string, { string?: string; type?: string; relation?: string }>;
    const found = Object.entries(f).find(([name, d]) => d.type === 'many2one' && !!d.relation && (name === 'category_id' || /categor/i.test(d.string ?? '')));
    return found ? { field: found[0], relation: found[1].relation! } : null;
  } catch {
    return null;
  }
}

export async function loadCategories(c: Client, cf: CategoryField): Promise<Named[]> {
  const rows = (await c.call(cf.relation, 'search_read', [[]], { fields: ['name'], order: 'name asc', limit: 200 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name) }));
}

/** The category an attribute is in now (0 for none). */
export async function loadAttributeCategory(c: Client, cf: CategoryField, attributeId: number): Promise<number> {
  const [r] = (await c.call('product.attribute', 'read', [[attributeId]], { fields: [cf.field] })) as Record<string, unknown>[];
  return idOf(r?.[cf.field]);
}

export const newCategory = (cf: CategoryField, name: string): NewChange => ({
  label: `New category: ${name.trim()}`,
  model: cf.relation,
  method: 'create',
  args: [{ name: name.trim() }],
  already: { model: cf.relation, domain: [['name', '=', name.trim()]] },
});

// ---- Variant codes: each size needs its own Internal reference ----

/** Short code piece from value names: "regular" gives "REG", "Large", "Red" gives "LAR-RED". */
export function codeSuffix(names: string[]): string {
  const parts = names.map((n) => n.replace(/[^A-Za-z0-9]+/g, '').slice(0, 3).toUpperCase()).filter(Boolean);
  return parts.join('-') || 'V';
}

/** Codes for variants that have none: the first size keeps the product's code, new ones get CODE-SUFFIX (a number is added if that is taken). */
export function planVariantCodes(base: string, rows: { id: number; code: string; names: string[] }[], keep: number[], taken: string[]): { id: number; code: string }[] {
  const used = new Set([...taken, ...rows.map((r) => r.code)].map((c) => c.toLowerCase()));
  const out: { id: number; code: string }[] = [];
  for (const r of rows) {
    if (r.code) continue;
    let code = keep.includes(r.id) && !used.has(base.toLowerCase()) ? base : `${base}-${codeSuffix(r.names)}`;
    for (let n = 2; used.has(code.toLowerCase()); n++) code = `${base}-${codeSuffix(r.names)}${n}`;
    used.add(code.toLowerCase());
    out.push({ id: r.id, code });
  }
  return out;
}

export interface CodePlan {
  base: string;
  /** Variant ids that existed before the add (the first keeps the product's code). */
  keep: number[];
}

/** The product's single code and its current sizes, or null when there is nothing to move. */
export async function readCodePlan(c: Client, templateId: number): Promise<CodePlan | null> {
  const rows = (await c.call('product.product', 'search_read', [[['product_tmpl_id', '=', templateId]]], { fields: ['default_code'], context: { active_test: false } })) as Record<string, unknown>[];
  const base = rows.map((r) => (typeof r.default_code === 'string' ? r.default_code.trim() : '')).find(Boolean) ?? '';
  if (!base) return null;
  return { base, keep: rows.map((r) => r.id as number).slice(0, 1) };
}

/** After the add: every size with no code gets one. Returns the writes to send. */
export async function codeChangesAfterAdd(c: Client, templateId: number, plan: CodePlan, product: string): Promise<NewChange[]> {
  const rows = (await c.call('product.product', 'search_read', [[['product_tmpl_id', '=', templateId]]], { fields: ['default_code', 'product_template_variant_value_ids'], context: { active_test: false } })) as Record<string, unknown>[];
  const ptavIds = rows.flatMap((r) => (r.product_template_variant_value_ids as number[]) ?? []);
  const ptavs = ptavIds.length ? ((await c.call('product.template.attribute.value', 'read', [ptavIds], { fields: ['name'] })) as Record<string, unknown>[]) : [];
  const nm = new Map(ptavs.map((p) => [p.id as number, String(p.name ?? '')]));
  const taken = (await c.call('product.product', 'search_read', [[['default_code', '=ilike', `${plan.base}%`]]], { fields: ['default_code'], limit: 500, context: { active_test: false } })) as { default_code?: unknown }[];
  const list = rows.map((r) => ({ id: r.id as number, code: typeof r.default_code === 'string' ? r.default_code : '', names: ((r.product_template_variant_value_ids as number[]) ?? []).map((i) => nm.get(i) ?? '') }));
  return planVariantCodes(plan.base, list, plan.keep, taken.map((t) => String(t.default_code ?? ''))).map((p) => ({
    label: `${product}: code ${p.code}`,
    model: 'product.product',
    method: 'write',
    args: [[p.id], { default_code: p.code }],
  }));
}

/** Clears the product's own code (it is copied onto every new size, and Odoo allows each code once). */
export const clearTemplateCode = (templateId: number, product: string): NewChange => ({
  label: `${product}: move code to sizes`,
  model: 'product.template',
  method: 'write',
  args: [[templateId], { default_code: false }],
});

export const restoreTemplateCode = (templateId: number, product: string, code: string): NewChange => ({
  label: `${product}: put code back`,
  model: 'product.template',
  method: 'write',
  args: [[templateId], { default_code: code }],
});
