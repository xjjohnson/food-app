import { PURCHASE_SECTIONS } from '../lib/forms';
import { OdooClient } from '../lib/odoo';
import { allFields } from '../lib/odooForm';
import { emailOrder, vendorEmail } from '../lib/poEmail';
import { bakery, URL } from '../testing/fakeOdoo';

async function setup(email: string | false) {
  const f = bakery();
  const vendor = f.odoo.create('res.partner', { name: 'Mill Co', email });
  const po = f.odoo.create('purchase.order', { name: 'P00009', state: 'draft', partner_id: [vendor, 'Mill Co'] });
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.baker.login }, 'key');
  return { ...f, c, po };
}

describe('email a purchase order from Odoo', () => {
  test('uses Odoo’s own Send by Email, and the order becomes "sent"', async () => {
    const { odoo, c, po } = await setup('orders@mill.example');
    expect(await vendorEmail(c, po)).toEqual({ vendor: 'Mill Co', email: 'orders@mill.example' });
    expect(await emailOrder(c, po)).toEqual({ to: 'orders@mill.example' });
    expect(odoo.mailsSent).toEqual([{ model: 'purchase.order', ids: [po] }]);
    expect(odoo.tables['purchase.order']![0]!.state).toBe('sent');
  });

  test('a vendor with no email is told so in plain words, and nothing is sent', async () => {
    const { odoo, c, po } = await setup(false);
    await expect(emailOrder(c, po)).rejects.toThrow(/Mill Co has no email address in Odoo/);
    expect(odoo.mailsSent).toEqual([]);
  });
});

describe('purchase order form', () => {
  test('has Payment terms, like Odoo’s Other Info tab', () => {
    const f = allFields(PURCHASE_SECTIONS).find((x) => x.name === 'payment_term_id');
    expect(f).toMatchObject({ kind: 'one', relation: 'account.payment.term' });
  });
});
