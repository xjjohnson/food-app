/**
 * Email a purchase order to the vendor from Odoo, with Odoo's own email
 * template (what its Send by Email button does). Only on a person's tap, with
 * signal. The app writes no email text. Kept free of React.
 */
import { m2oId, type OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

/** The vendor's email on the order, or '' when the vendor has none in Odoo. */
export async function vendorEmail(c: Client, orderId: number): Promise<{ vendor: string; email: string }> {
  const [o] = (await c.call('purchase.order', 'read', [[orderId]], { fields: ['partner_id'] })) as { partner_id?: unknown }[];
  const pid = m2oId(o?.partner_id);
  const vendor = Array.isArray(o?.partner_id) ? String(o.partner_id[1] ?? '') : '';
  if (!pid) return { vendor, email: '' };
  const [p] = (await c.call('res.partner', 'read', [[pid]], { fields: ['email'] })) as { email?: unknown }[];
  return { vendor, email: typeof p?.email === 'string' ? p.email.trim() : '' };
}

/** Sends the order by email. Throws plain words when the vendor has no email or Odoo can't send. */
export async function emailOrder(c: Client, orderId: number): Promise<{ to: string }> {
  const { vendor, email } = await vendorEmail(c, orderId);
  if (!email) throw new Error(`${vendor || 'The vendor'} has no email address in Odoo. Add one on their contact, then try again.`);
  // Odoo's Send by Email button gives the settings for its mail screen (template, order, "mark as sent").
  const act = (await c.call('purchase.order', 'action_rfq_send', [[orderId]], {})) as { context?: Record<string, unknown> } | null;
  const context = act?.context;
  if (!context) throw new Error('Odoo did not give an email to send for this order.');
  const wiz = (await c.call('mail.compose.message', 'create', [{}], { context })) as number;
  await c.call('mail.compose.message', 'action_send_mail', [[wiz]], { context });
  return { to: email };
}
