/** Short readable codes the app makes when a person leaves one blank. */
import { ymd } from './dates';
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

/** Capital letters from a name: "Peanut Butter Cookies" gives "PBC", "Jelly" gives "JEL". */
export function initials(name: string): string {
  const words = name
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return 'ITEM';
  const letters = words.length > 1 ? words.slice(0, 4).map((w) => w[0]!).join('') : words[0]!.slice(0, 3);
  return letters.toUpperCase();
}

/** Next free number for a prefix, given the codes already used: PBC-01, PBC-02… */
export function nextCode(prefix: string, used: string[]): string {
  const taken = new Set(used.map((u) => u.toLowerCase()));
  for (let n = 1; n < 1000; n++) {
    const code = `${prefix}-${String(n).padStart(2, '0')}`;
    if (!taken.has(code.toLowerCase())) return code;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

/** A free Internal reference for a new product, checking Odoo (archived products too). */
export async function freeProductCode(c: Client, name: string): Promise<string> {
  const prefix = initials(name);
  const rows = (await c.call('product.product', 'search_read', [[['default_code', '=ilike', `${prefix}-%`]]], { fields: ['default_code'], limit: 500, context: { active_test: false } })) as { default_code?: unknown }[];
  return nextCode(prefix, rows.map((r) => String(r.default_code ?? '')));
}

/** A readable, steady Reference for a new recipe: PBC-2026-12-06-k4. The two last characters keep two recipes made on one day apart. */
export function recipeCode(name: string, now = Date.now()): string {
  const day = ymd(new Date(now));
  return `${initials(name)}-${day}-${Math.random().toString(36).slice(2, 4)}`;
}
