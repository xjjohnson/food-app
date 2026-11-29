/**
 * Odoo's Units and Packagings list (uom.uom): name, package type, how much
 * one unit holds of its reference unit. The app only reads and edits these;
 * nothing is converted here. Kept free of React.
 */
import type { OdooClient } from './odoo';
import type { Section } from './odooForm';

export interface UnitRow {
  id: number;
  name: string;
  /** "Contains" number and the reference unit's name, as Odoo has them. */
  factor: number | null;
  reference: string;
  packageType: string;
}

type Client = Pick<OdooClient, 'call'>;

const nameOf = (v: unknown) => (Array.isArray(v) ? String(v[1] ?? '') : '');

/** Every unit, A to Z. Fields this Odoo doesn't have are left out. */
export async function loadUnits(c: Client, text = ''): Promise<UnitRow[]> {
  const domain = text.trim() ? [['name', 'ilike', text.trim()]] : [];
  const want = ['name', 'relative_factor', 'relative_uom_id', 'package_type_id'];
  let have = want;
  try {
    const meta = (await c.call('uom.uom', 'fields_get', [], { attributes: ['type'] })) as Record<string, unknown>;
    have = want.filter((f) => f === 'name' || f in meta);
  } catch {
    have = ['name'];
  }
  const rows = (await c.call('uom.uom', 'search_read', [domain], { fields: have, order: 'name asc', limit: 200 })) as Record<string, unknown>[];
  return rows
    .map((r) => ({
    id: r.id as number,
    name: String(r.name ?? ''),
    factor: typeof r.relative_factor === 'number' ? r.relative_factor : null,
    reference: nameOf(r.relative_uom_id),
    packageType: nameOf(r.package_type_id),
  }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The words on a row: "Contains 12 Units" or "Contains 16 oz". */
export const unitDetail = (u: UnitRow) =>
  [u.packageType, u.factor !== null && u.reference ? `Contains ${u.factor} ${u.reference}` : ''].filter(Boolean).join(' · ');

export const UNIT_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Unit',
    fields: [
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'package_type_id', label: 'Package type', kind: 'one', relation: 'stock.package.type', hint: 'Only for a pack or case. Leave empty for a plain unit.' },
      { name: 'relative_factor', label: 'Contains', kind: 'num', hint: 'How many of the reference unit one of these holds. 1 lb contains 16 oz.' },
      { name: 'relative_uom_id', label: 'Reference unit', kind: 'one', relation: 'uom.uom' },
      { name: 'rounding', label: 'Rounding', kind: 'num' },
      { name: 'active', label: 'In use', kind: 'bool' },
    ],
  },
];
