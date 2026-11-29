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

/**
 * Common kitchen units and what each holds of a unit before it. Chained so the
 * US ratios stay exact (1 gal = 4 qt, 1 qt = 2 pt, and so on). A name Odoo
 * already has, archived ones included, is skipped; the ones already there
 * (g, oz, lb, ml, L, gal) are left exactly as they are.
 */
export const STANDARD_UNITS: { name: string; factor: number; of: string }[] = [
  { name: 'mg', factor: 0.001, of: 'g' },
  { name: 'kg', factor: 1000, of: 'g' },
  { name: 'oz', factor: 28.3495, of: 'g' },
  { name: 'lb', factor: 16, of: 'oz' },
  { name: 'L', factor: 1000, of: 'ml' },
  { name: 'tsp', factor: 4.92892, of: 'ml' },
  { name: 'tbsp', factor: 3, of: 'tsp' },
  { name: 'fl oz', factor: 2, of: 'tbsp' },
  { name: 'cup', factor: 8, of: 'fl oz' },
  { name: 'pt (US)', factor: 2, of: 'cup' },
  { name: 'qt (US)', factor: 2, of: 'pt (US)' },
  { name: 'gal (US)', factor: 4, of: 'qt (US)' },
  { name: 'Dozen', factor: 12, of: 'Units' },
];

/** The reference units everything above is measured from. They are only made when missing. */
const BASES = ['g', 'ml', 'Units'];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The standard units this Odoo does not have yet, in the order they must be made. */
export function missingStandard(existing: string[]): { name: string; factor: number; of: string }[] {
  const have = (n: string) => existing.some((e) => same(e, n));
  return STANDARD_UNITS.filter((u) => !have(u.name));
}

/** Every unit name, including archived ones, so nothing is made twice. */
export async function allUnitNames(c: Client): Promise<string[]> {
  const rows = (await c.call('uom.uom', 'search_read', [[]], { fields: ['name'], limit: 500, context: { active_test: false } })) as { name?: unknown }[];
  return rows.map((r) => String(r.name ?? ''));
}

/**
 * Owner tap: makes the missing standard units in Odoo. A unit whose reference
 * unit is not in Odoo (and is not one of g, ml, Units) is skipped and reported.
 * Safe to run twice. Returns what was made and what was skipped.
 */
export async function addStandardUnits(c: Client): Promise<{ made: string[]; skipped: string[] }> {
  const names = await allUnitNames(c);
  const idOf = async (name: string): Promise<number | null> => {
    const [r] = (await c.call('uom.uom', 'search_read', [[['name', '=ilike', name]]], { fields: ['name'], limit: 1, context: { active_test: false } })) as { id: number }[];
    return r?.id ?? null;
  };
  const made: string[] = [];
  const skipped: string[] = [];
  for (const base of BASES) {
    if (!names.some((n) => same(n, base)) && STANDARD_UNITS.some((u) => same(u.of, base))) {
      await c.call('uom.uom', 'create', [{ name: base }], {});
      names.push(base);
      made.push(base);
    }
  }
  for (const u of missingStandard(names)) {
    const ref = await idOf(u.of);
    if (!ref) {
      skipped.push(u.name);
      continue;
    }
    await c.call('uom.uom', 'create', [{ name: u.name, relative_factor: u.factor, relative_uom_id: ref }], {});
    names.push(u.name);
    made.push(u.name);
  }
  return { made, skipped };
}
