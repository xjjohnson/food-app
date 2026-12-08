import { codeChangesAfterAdd, codeSuffix, planVariantCodes, readCodePlan } from '../lib/attributes';

describe('variant codes', () => {
  it('makes short suffixes', () => {
    expect(codeSuffix(['regular'])).toBe('REG');
    expect(codeSuffix(['Large', 'Red'])).toBe('LAR-RED');
  });

  it('keeps the product code on the first size and gives new sizes their own', () => {
    const out = planVariantCodes('GRP-01', [{ id: 1, code: '', names: ['jalapeno'] }, { id: 2, code: '', names: ['regular'] }], [1], []);
    expect(out).toEqual([{ id: 1, code: 'GRP-01' }, { id: 2, code: 'GRP-01-REG' }]);
  });

  it('adds a number when a code is taken', () => {
    const out = planVariantCodes('GRP-01', [{ id: 2, code: '', names: ['regular'] }], [], ['GRP-01-REG']);
    expect(out[0]!.code).toBe('GRP-01-REG2');
  });

  it('reads the plan and writes codes after the add', async () => {
    const calls: string[] = [];
    let added = false;
    const c = {
      call: async (model: string, method: string, args: unknown[], kw?: { fields?: string[] }) => {
        calls.push(`${model}.${method}`);
        if (model === 'product.product' && method === 'search_read') {
          if (kw?.fields?.includes('product_template_variant_value_ids')) return added ? [{ id: 1, default_code: false, product_template_variant_value_ids: [10] }, { id: 2, default_code: false, product_template_variant_value_ids: [11] }] : [];
          return added ? [] : [{ id: 1, default_code: 'GRP-01' }];
        }
        if (model === 'product.template.attribute.value') return [{ id: 10, name: 'jalapeno' }, { id: 11, name: 'regular' }];
        return [];
      },
    };
    const plan = await readCodePlan(c as never, 5);
    expect(plan).toEqual({ base: 'GRP-01', keep: [1] });
    added = true;
    const ch = await codeChangesAfterAdd(c as never, 5, plan!, 'Garlic Ranch Pretzel');
    expect(ch.map((x) => x.args)).toEqual([[[1], { default_code: 'GRP-01' }], [[2], { default_code: 'GRP-01-REG' }]]);
  });

  it('does nothing when the product has no code', async () => {
    const c = { call: async () => [{ id: 1, default_code: false }] };
    expect(await readCodePlan(c as never, 5)).toBeNull();
  });
});
