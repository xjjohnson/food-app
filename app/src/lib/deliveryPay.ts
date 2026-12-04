/**
 * Pay on delivery. When a stop is marked Delivered the app makes the Odoo
 * invoice for the order, and offers Odoo's own payment accounts (Cash, Bank,
 * and so on) or Not paid yet. The amounts and tax are Odoo's; the app only
 * picks the account and says it was paid.
 */
import { addonHas, newRequestId } from './addon';
import { loadSettings } from './appSettings';
import { loadJournals, type Journal } from './ingredients';
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

export interface PayMethod {
  key: string;
  label: string;
  journal: Journal;
}

/** Every cash and bank account Odoo has, as a button each: the same list "Bought ingredients" shows. */
export function payMethods(journals: Journal[]): PayMethod[] {
  return journals.map((j) => ({ key: `j${j.id}`, label: j.name, journal: j }));
}

/** Makes the invoice for the order (if there is none) and posts it. With a journal, it also marks it paid. Safe to send twice. */
export function salePayChange(orderId: number, name: string, journalId: number | null, journalName: string, date: string): NewChange {
  const addon = addonHas('food_deliver_and_pay');
  return {
    label: journalId ? `Invoice and payment for ${name} (${journalName})` : `Invoice for ${name}`,
    model: 'sale.order',
    method: 'action_confirm',
    args: [],
    step: { kind: 'salepay', orderId, date, journalId, ...(addon ? { via: 'addon' as const, requestId: newRequestId() } : {}) },
  };
}

/** The owner's choice of payment accounts for customer payments, as ids in one Odoo system setting. */
export const PAY_SETTING = 'pay_journals';

export const parsePayIds = (value: string | undefined): number[] =>
  (value ?? '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);

/** Only the chosen accounts. No choice saved (or none of them left in Odoo) means every account, as before. */
export function onlyChosen(all: Journal[], ids: number[]): Journal[] {
  const kept = all.filter((j) => ids.includes(j.id));
  return kept.length ? kept : all;
}

/** The accounts to offer when a customer pays: the owner's choice from Management, else all of Odoo's cash and bank accounts. */
export async function loadPayJournals(c: Pick<OdooClient, 'call'>): Promise<Journal[]> {
  const all = await loadJournals(c);
  if (!all.length) return all;
  try {
    return onlyChosen(all, parsePayIds((await loadSettings(c))[PAY_SETTING]));
  } catch {
    return all;
  }
}
