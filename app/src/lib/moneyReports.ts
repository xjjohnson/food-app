/**
 * Owner money reports read from Odoo's own books: sales tax as booked, cash in
 * and out, and bills due.
 *
 * Read only, and no tax or price is worked out here: tax lines are shown as
 * Odoo booked them (with the sign turned so tax collected reads as a plus).
 *
 * Kept free of React; the client is passed in.
 */
import { dayEnd, dayStart } from './dates';
import { loadMoney, MoneyRow } from './money';
import type { OdooClient } from './odoo';
import { rangeDays, Range } from './reports';

type Client = Pick<OdooClient, 'call'>;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const m2o = (v: unknown): [number, string] => (Array.isArray(v) ? [v[0] as number, String(v[1] ?? '')] : [0, '']);

export interface TaxRow {
  month: string;
  tax: string;
  /** Sales tax collected (a plus) or tax paid on purchases (a minus), as booked. */
  amount: number;
  /** The amount the tax was charged on, as Odoo books it. */
  base: number;
}

/** Tax lines of posted entries in a year, by month and tax name. */
export async function loadTax(c: Client, year: number): Promise<TaxRow[]> {
  const lines = (await c.call('account.move.line', 'search_read', [[['tax_line_id', '!=', false], ['parent_state', '=', 'posted'], ['date', '>=', `${year}-01-01`], ['date', '<=', `${year}-12-31`]]], { fields: ['tax_line_id', 'balance', 'tax_base_amount', 'date'] })) as Record<string, unknown>[];
  const taxIds = [...new Set(lines.map((l) => m2o(l.tax_line_id)[0]).filter(Boolean))];
  const taxes = taxIds.length ? ((await c.call('account.tax', 'read', [taxIds], { fields: ['name', 'type_tax_use'] })) as { id: number; name: string; type_tax_use?: string }[]) : [];
  const by = new Map<string, TaxRow>();
  for (const l of lines) {
    const [id, name] = m2o(l.tax_line_id);
    const t = taxes.find((x) => x.id === id);
    // Odoo books sales tax as a credit (a minus balance); turn it so "collected" reads as a plus.
    const sign = t?.type_tax_use === 'sale' ? -1 : 1;
    const month = String(l.date ?? '').slice(0, 7);
    const key = `${month}|${name}`;
    const r = by.get(key) ?? { month, tax: name, amount: 0, base: 0 };
    r.amount += sign * num(l.balance);
    r.base += num(l.tax_base_amount);
    by.set(key, r);
  }
  return [...by.values()].sort((a, b) => b.month.localeCompare(a.month) || a.tax.localeCompare(b.tax));
}

export interface CashRow {
  way: string;
  cashIn: number;
  cashOut: number;
}

/** Money in and out by way of payment (journal or Point of Sale payment method) in a range. */
export const loadCash = (c: Client, range: Range, now = new Date()) => {
  const { from, to } = rangeDays(range, now);
  return loadCashDates(c, from, to);
};

/** The same for exact days (YYYY-MM-DD). */
export async function loadCashDates(c: Client, from: string, to: string): Promise<CashRow[]> {
  const by = new Map<string, CashRow>();
  const add = (way: string, inn: number, out: number) => {
    const r = by.get(way) ?? { way, cashIn: 0, cashOut: 0 };
    r.cashIn += inn;
    r.cashOut += out;
    by.set(way, r);
  };
  const pays = (await c.call('account.payment', 'search_read', [[['date', '>=', from], ['date', '<=', to], ['state', 'in', ['paid', 'in_process', 'posted']]]], { fields: ['journal_id', 'amount', 'payment_type'] })) as Record<string, unknown>[];
  for (const p of pays) add(m2o(p.journal_id)[1] || 'Other', p.payment_type === 'inbound' ? num(p.amount) : 0, p.payment_type === 'outbound' ? num(p.amount) : 0);
  try {
    const pos = (await c.call('pos.payment', 'search_read', [[['payment_date', '>=', dayStart(from)], ['payment_date', '<=', dayEnd(to)]]], { fields: ['payment_method_id', 'amount'] })) as Record<string, unknown>[];
    for (const p of pos) add(`Market: ${m2o(p.payment_method_id)[1] || 'Other'}`, num(p.amount) > 0 ? num(p.amount) : 0, num(p.amount) < 0 ? -num(p.amount) : 0);
  } catch {
    // No Point of Sale.
  }
  return [...by.values()].sort((a, b) => a.way.localeCompare(b.way));
}

export interface DueBill extends MoneyRow {
  /** Days past the due date (more than 0 is late), or null with no due date. */
  late: number | null;
}

const days = (d: string) => Math.round((Date.parse(d) - 0) / 86400000);

/** Unpaid vendor bills, the soonest due first. */
export async function loadBillsDue(c: Client, now = new Date()): Promise<DueBill[]> {
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const rows = await loadMoney(c, 'in', { limit: 300 });
  return rows
    .filter((r) => !r.paid && r.state === 'posted')
    .map((r) => ({ ...r, late: r.due ? days(today) - days(r.due) : null }))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.id - b.id);
}
