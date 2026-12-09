import { hiddenContactIds, searchContacts } from '../lib/edit';
import { discountItemIds } from '../lib/productHub';

type Call = { model: string; method: string; args: unknown[] };

function stub(answers: Record<string, unknown>) {
  const calls: Call[] = [];
  const c = {
    call: async (model: string, method: string, args: unknown[]) => {
      calls.push({ model, method, args });
      const a = answers[`${model}.${method}`];
      if (a instanceof Error) throw a;
      return a ?? [];
    },
  };
  return { c: c as never, calls };
}

describe('release 0.1.172', () => {
  test('contacts: company, users and the old settings contact are hidden', async () => {
    const { c, calls } = stub({
      'res.company.search_read': [{ id: 1, partner_id: [10, 'Pantry'] }],
      'res.users.search_read': [{ id: 2, partner_id: [11, 'Justin'] }],
      'res.partner.search_read': [{ id: 12 }],
    });
    expect((await hiddenContactIds(c)).sort()).toEqual([10, 11, 12]);
    await searchContacts(c, 'ann');
    const last = calls[calls.length - 1]!;
    expect(JSON.stringify(last.args)).toContain('["id","not in",[10,11,12]]');
  });

  test('contacts: still lists everyone when Odoo will not say who is hidden', async () => {
    const { c } = stub({ 'res.company.search_read': new Error('no'), 'res.users.search_read': new Error('no'), 'res.partner.search_read': new Error('no') });
    expect(await hiddenContactIds(c)).toEqual([]);
  });

  test('products: discount reward items are found, and no discount model means none hidden', async () => {
    const a = stub({ 'loyalty.reward.search_read': [{ discount_line_product_id: [5, '$ 10 on Discount'] }, { discount_line_product_id: false }] });
    expect(await discountItemIds(a.c)).toEqual([5]);
    const b = stub({ 'loyalty.reward.search_read': new Error('no model') });
    expect(await discountItemIds(b.c)).toEqual([]);
  });
});
