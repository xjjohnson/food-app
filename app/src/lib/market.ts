/**
 * Market: sales are rung up in Odoo's own Point of Sale, which works on a phone
 * or tablet and handles payments, receipts and batch numbers. The app only
 * opens it, and shows which registers and payment methods Odoo has set up.
 * It never changes either; payments (cash, Cash App, Venmo) are set up in Odoo.
 *
 * Kept free of React; the client is passed in, so tests use a fake.
 */
import { Linking, Platform } from 'react-native';
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

export interface Register {
  id: number;
  name: string;
}

export interface OpenRegister {
  /** The register (pos.config) that is open. */
  configId: number;
  name: string;
  /** When it was opened, as Odoo says (UTC), or ''. */
  since: string;
}

export interface MarketInfo {
  registers: Register[];
  /** Registers that are open right now. Read only. */
  open: OpenRegister[];
  /** Payment methods Odoo has, by name. */
  payments: string[];
}

export async function loadMarket(c: Client): Promise<MarketInfo> {
  const configs = (await c.call('pos.config', 'search_read', [[]], { fields: ['name'], order: 'name asc', limit: 20 })) as { id: number; name: string }[];
  const methods = (await c.call('pos.payment.method', 'search_read', [[]], { fields: ['name'], order: 'name asc', limit: 30 })) as { name: string }[];
  let open: OpenRegister[] = [];
  try {
    const sessions = (await c.call('pos.session', 'search_read', [[['state', 'in', ['opening_control', 'opened', 'closing_control']]]], { fields: ['config_id', 'start_at'], order: 'start_at asc', limit: 20 })) as { config_id: unknown; start_at?: unknown }[];
    open = sessions.map((s) => ({ configId: Array.isArray(s.config_id) ? Number(s.config_id[0]) : Number(s.config_id), name: Array.isArray(s.config_id) ? String(s.config_id[1]) : '', since: typeof s.start_at === 'string' ? s.start_at : '' }));
  } catch {
    // No Point of Sale sessions to read: just show no open registers.
  }
  return { registers: configs.map((r) => ({ id: r.id, name: r.name })), open, payments: methods.map((m) => m.name) };
}

/** "open 3 h", "open 2 days": how long a register has been open. */
export function openFor(since: string, now = Date.now()): string {
  const t = Date.parse(since.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(t)) return 'open';
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (mins < 60) return `open ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `open ${hours} h`;
  return `open ${Math.round(hours / 24)} days`;
}

/** The address of a register's selling screen in this Odoo. Odoo sends /pos/ui?config_id=N on to /pos/ui/N/login, and that is the address an installed register app covers, so we start there. */
export const posUrl = (odooUrl: string, configId: number) => `${odooUrl.replace(/\/+$/, '')}/pos/ui/${configId}?config_id=${configId}`;

/**
 * Open the register. On Android we send the link as a "browsable" link, which is what lets a web app
 * installed from this Odoo site (like "Johnsons Home Pantry") catch it and open in its own window.
 * Anywhere else, or if that fails (nothing installed), the normal browser opens it.
 */
export async function openRegister(url: string, os: string = Platform.OS): Promise<void> {
  if (os === 'android') {
    let launcher: typeof import('expo-intent-launcher') | null = null;
    try {
      launcher = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
    } catch {
      launcher = null; // an older app file without this piece
    }
    if (launcher) {
      const NEW_TASK = 0x10000000;
      const REQUIRE_NON_BROWSER = 0x00000400; // only an installed app may answer, never a browser
      for (const flags of [NEW_TASK | REQUIRE_NON_BROWSER, NEW_TASK]) {
        try {
          await launcher.startActivityAsync('android.intent.action.VIEW', { data: url, category: 'android.intent.category.BROWSABLE', flags });
          return;
        } catch {
          // no app took it: try the next way, then the browser
        }
      }
    }
  }
  await Linking.openURL(url);
}
