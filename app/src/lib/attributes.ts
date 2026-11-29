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
  return lines.map((l) => {
    const valueIds = ((l.value_ids as number[]) ?? []).slice();
    return {
      id: l.id as number,
      attributeId: idOf(l.attribute_id),
      attribute: nameOf(l.attribute_id),
      valueIds,
      values: valueIds.map((vid) => {
        const p = byValue.get(vid);
        return { ptavId: p ? (p.id as number) : 0, valueId: vid, name: p ? String(p.name ?? '') : '', extra: p ? num(p.price_extra) : 0 };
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

/** A brand new attribute, like "Lid color". Needs a signal, because the line that uses it needs its id. */
export const newAttribute = (name: string): NewChange => ({
  label: `New attribute: ${name.trim()}`,
  model: 'product.attribute',
  method: 'create',
  args: [{ name: name.trim() }],
  already: { model: 'product.attribute', domain: [['name', '=', name.trim()]] },
});
