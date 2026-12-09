import AsyncStorage from '@react-native-async-storage/async-storage';
import { OdooClient } from '../lib/odoo';
import { WRITE_DATE_KEY, formChanges, loadDraft, type FieldDef } from '../lib/odooForm';
import { enqueue, loadQueue, saveOrQueue, sendMineAnyway, sendQueue } from '../lib/queue';
import { editIngredientChange, loadIngredient } from '../lib/ingredientList';
import { bakery, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const defs: FieldDef[] = [{ name: 'name', label: 'Name', kind: 'text' }];

async function setup() {
  await AsyncStorage.clear();
  const f = bakery();
  const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key');
  const id = f.odoo.create('res.partner', { name: 'Anna Cafe', write_date: '2026-12-09 10:00:00' });
  const someoneElseEdits = (name: string) => {
    const row = f.odoo.tables['res.partner']!.find((r) => r.id === id)!;
    row.name = name;
    row.write_date = '2026-12-09 11:30:00';
  };
  const name = () => f.odoo.tables['res.partner']!.find((r) => r.id === id)!.name;
  return { ...f, c, id, someoneElseEdits, name };
}

describe('edit conflict check', () => {
  test('the draft remembers when Odoo last changed the record, and an edit carries that check', async () => {
    const { c, id } = await setup();
    const before = await loadDraft(c, 'res.partner', id, defs);
    expect(before[WRITE_DATE_KEY]).toBe('2026-12-09 10:00:00');
    const [change] = formChanges('res.partner', id, 'Contact Anna', defs, before, { ...before, name: 'Anna Cafe 2' });
    expect(change).toMatchObject({ method: 'write', expect: { model: 'res.partner', id, writeDate: '2026-12-09 10:00:00' } });
  });

  test('online: saves when nobody else changed it; refuses when someone did', async () => {
    const { c, id, name, someoneElseEdits } = await setup();
    const before = await loadDraft(c, 'res.partner', id, defs);
    const [mine] = formChanges('res.partner', id, 'Contact', defs, before, { ...before, name: 'Mine' });
    expect((await saveOrQueue(c, AsyncStorage, DB, 1, mine!)).status).toBe('saved');
    expect(name()).toBe('Mine');

    const { c: c2, id: id2, name: name2, someoneElseEdits: other } = await setup();
    const b2 = await loadDraft(c2, 'res.partner', id2, defs);
    other('Theirs');
    const [m2] = formChanges('res.partner', id2, 'Contact', defs, b2, { ...b2, name: 'Mine' });
    await expect(saveOrQueue(c2, AsyncStorage, DB, 1, m2!)).rejects.toMatchObject({ kind: 'conflict' });
    expect(name2()).toBe('Theirs');
    void someoneElseEdits;
  });

  test('queued edit: held with a plain reason when the record changed, sent after "send mine anyway"', async () => {
    const { c, id, name, someoneElseEdits } = await setup();
    const before = await loadDraft(c, 'res.partner', id, defs);
    const [mine] = formChanges('res.partner', id, 'Contact', defs, before, { ...before, name: 'Mine' });
    await enqueue(AsyncStorage, DB, 1, mine!);
    someoneElseEdits('Theirs');
    const r = await sendQueue(c, AsyncStorage, DB);
    expect(r.stuck).toMatchObject({ state: 'stuck', conflict: true });
    expect(name()).toBe('Theirs');
    const [item] = await loadQueue(AsyncStorage);
    await sendMineAnyway(AsyncStorage, item!.id);
    expect(await sendQueue(c, AsyncStorage, DB)).toMatchObject({ sent: 1, left: 0 });
    expect(name()).toBe('Mine');
  });

  test('an edit without a stamp (old queue entries, new records) is sent as before', async () => {
    const { c, id, name, someoneElseEdits } = await setup();
    someoneElseEdits('Theirs');
    await enqueue(AsyncStorage, DB, 1, { label: 'old', model: 'res.partner', method: 'write', args: [[id], { name: 'Mine' }] });
    expect(await sendQueue(c, AsyncStorage, DB)).toMatchObject({ sent: 1 });
    expect(name()).toBe('Mine');
  });

  test('an ingredient edit carries the check too', async () => {
    const { c, odoo } = await setup();
    const tid = odoo.create('product.template', { name: 'Sugar', standard_price: 1, write_date: '2026-12-09 09:00:00', categ_id: [1, 'All'], uom_id: [1, 'kg'], supplier_taxes_id: [], seller_ids: [] });
    const ing = await loadIngredient(c, tid);
    expect(ing?.writeDate).toBe('2026-12-09 09:00:00');
    expect(editIngredientChange(tid, { name: 'Sugar', categoryId: 1, cost: 2, taxIds: [], reference: '', barcode: '', writeDate: ing?.writeDate }).expect).toEqual({ model: 'product.template', id: tid, writeDate: '2026-12-09 09:00:00' });
  });
});
