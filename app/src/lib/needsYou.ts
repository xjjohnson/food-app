/**
 * What the More page and Business setup show at a glance, all read from Odoo:
 * what needs the owner now, and which setup steps are still open.
 * A part Odoo cannot answer is left out (or counts as 0), never guessed.
 */
import { dayStart, ymd } from './dates';
import { loadSettings } from './appSettings';
import { PAY_SETTING, parsePayIds } from './deliveryPay';
import { isNoSignal, type OdooClient } from './odoo';
import { loadCustomerStatus } from './sellStatus';

type Client = Pick<OdooClient, 'call'>;

export interface NeedsYou {
  overdue: number;
  /** Website orders from the last 3 days that are confirmed. Same count as Today. */
  orders: number;
  /** Carts filled but never paid, with no reminder sent yet. */
  carts: number;
}

const count = async (c: Client, model: string, domain: unknown[]): Promise<number> => {
  try {
    return (await c.call(model, 'search_count', [domain])) as number;
  } catch (e) {
    if (isNoSignal(e)) throw e;
    return 0;
  }
};

export async function loadNeedsYou(c: Client, now = new Date()): Promise<NeedsYou> {
  const since = dayStart(ymd(new Date(now.getTime() - 3 * 86400000)));
  const [people, orders, carts] = await Promise.all([
    loadCustomerStatus(c, now),
    count(c, 'sale.order', [['website_id', '!=', false], ['state', '=', 'sale'], ['date_order', '>=', since]]),
    count(c, 'sale.order', [['is_abandoned_cart', '=', true], ['cart_recovery_email_sent', '=', false]]),
  ]);
  return { overdue: people.overdue, orders, carts };
}

export interface SetupStep {
  id: 'products' | 'pay' | 'delivery' | 'team' | 'payaccts';
  /** What to do, shown while the step is open. */
  todo: string;
  /** Shown once it is done. */
  done: string;
  ok: boolean;
}

/** The setup checklist. A step whose Odoo model is missing is skipped. */
export async function loadSetupSteps(c: Client): Promise<SetupStep[]> {
  const ask = async (model: string, domain: unknown[]): Promise<number | null> => {
    try {
      return (await c.call(model, 'search_count', [domain])) as number;
    } catch (e) {
      if (isNoSignal(e)) throw e;
      return null;
    }
  };
  const [products, pay, delivery, team] = await Promise.all([
    ask('product.template', [['sale_ok', '=', true]]),
    ask('payment.provider', [['state', 'in', ['enabled', 'test']]]),
    ask('delivery.carrier', []),
    ask('hr.employee', []),
  ]);
  let accts: number | null = null;
  try {
    accts = parsePayIds((await loadSettings(c as never))[PAY_SETTING]).length;
  } catch (e) {
    if (isNoSignal(e)) throw e;
    accts = null;
  }
  const steps: SetupStep[] = [];
  const add = (id: SetupStep['id'], n: number | null, min: number, todo: string, done: string) => {
    if (n !== null) steps.push({ id, todo, done, ok: n >= min });
  };
  add('products', products, 1, 'Add your products', 'Products');
  add('pay', pay, 1, 'Turn on a way to pay', 'Ways to pay');
  add('delivery', delivery, 1, 'Add a delivery area', 'Delivery area');
  add('team', team, 2, 'Add your people', 'People');
  add('payaccts', accts, 1, 'Pick payment accounts', 'Payment accounts');
  return steps;
}
