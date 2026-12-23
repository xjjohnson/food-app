import { runStep } from '../lib/purchaseSteps';
import { finishReasons } from '../lib/production';

function stub(amountResidual: number) {
  const calls: string[] = [];
  const c = {
    call: async (model: string, method: string) => {
      calls.push(`${model}.${method}`);
      if (model === 'purchase.order' && method === 'search_read') return [{ id: 1, state: 'purchase', picking_ids: [], invoice_ids: [9] }];
      if (model === 'account.move' && method === 'read') return [{ id: 9, state: 'posted', payment_state: 'not_paid', amount_residual: amountResidual }];
      return true;
    },
  };
  return { c, calls };
}

describe('edge cases found in testing (0.1.201)', () => {
  test('a free delivery (bill of 0) is not sent for payment, so the queue is not stuck', async () => {
    const free = stub(0);
    await runStep(free.c as never, { kind: 'bill', token: 't', date: '2026-12-23', journalId: 9 });
    expect(free.calls).not.toContain('account.payment.register.create');
    const paid = stub(12.5);
    await runStep(paid.c as never, { kind: 'bill', token: 't', date: '2026-12-23', journalId: 9 });
    expect(paid.calls).toContain('account.payment.register.create');
  });

  test('an empty made amount still stops Finish batch', () => {
    expect(finishReasons({ canFinish: true, loaded: true, canRecordLot: true, lot: 'A', okDate: true, useBy: '2027-01-01', badAmount: false, queued: false, state: 'progress', badMade: true })).toHaveLength(1);
  });
});

import { lookupGroups, lookupProducts } from '../lib/lookup';

test('the product lookup sends Odoo a flat domain (no nested list) that skips discount items', async () => {
  const seen: unknown[][] = [];
  const c = { call: async (_m: string, _x: string, args: unknown[]) => { seen.push(args[0] as unknown[]); return []; } };
  await lookupGroups(c as never, 'jam');
  await lookupProducts(c as never, '');
  for (const d of seen) {
    expect(d.every((t) => typeof t === 'string' || (Array.isArray(t) && t.length === 3))).toBe(true);
    expect(d.slice(0, 3)).toEqual(['!', '&', ['type', '=', 'service']]);
  }
});
