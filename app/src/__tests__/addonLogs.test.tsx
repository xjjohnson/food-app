import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseStatus, setActiveAddon } from '../lib/addon';
import { loadSteps } from '../lib/checklist';
import { OdooClient } from '../lib/odoo';
import { saveOrQueue } from '../lib/queue';
import { LOG_KINDS, loadLogEntries, loadLogForm, logChange, logDefaults, logProblems, lotForLog } from '../lib/surveyLog';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const DB = `${URL}|food-test`;
const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
const on = (odoo: FakeOdoo, features: string[]) => {
  odoo.addon = fsCrewAddon(['request_ids', ...features]);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));
const kind = (id: string) => LOG_KINDS.find((k) => k.id === id)!;

describe('kitchen logs in the add-on', () => {
  test('without the add-on the log is a survey that is not made yet', async () => {
    const { odoo } = bakery();
    expect(await loadLogForm(await client(odoo), 'Kitchen checks')).toBeNull();
  });

  test('a kitchen check is one add-on record, saved once, and reads back worded like the form', async () => {
    const { odoo } = bakery();
    on(odoo, ['food_kitchen_checks']);
    const c = await client(odoo);
    const form = (await loadLogForm(c, 'Kitchen checks'))!;
    expect(form.addon).toBe('kitchen');
    const q = (t: string) => form.questions.find((x) => x.title.startsWith(t))!;
    const yes = q('Surfaces').choices.find((ch) => ch.value === 'Yes')!.id;
    const v = { ...logDefaults(form, '2026-12-04', 'Bea'), [q('Fridge').id]: '38', [q('Freezer').id]: '-2', [q('Surfaces').id]: String(yes), [q('Hands').id]: String(q('Hands').choices.find((ch) => ch.value === 'No')!.id) };
    expect(logProblems(form, v)).toEqual([]);
    const ch = logChange(form, v);
    await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    await saveOrQueue(c, AsyncStorage, DB, 1, ch);
    const rows = odoo.tables['fs_crew.food.kitchen.check']!;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fridge_temp: 38, freezer_temp: -2, surfaces_clean: true, hands_ok: false });
    const [e] = await loadLogEntries(c, form);
    expect(e!.answers).toEqual(expect.arrayContaining([{ question: 'Fridge temperature (°F)', value: '38' }, { question: 'Hands washed, hair and apron covered?', value: 'No' }]));
  });

  test('a tasting keeps who tasted it in the comment, and a shelf check links the batch when Odoo knows it', async () => {
    const { odoo } = bakery();
    on(odoo, ['food_tastings', 'food_shelf_checks']);
    const c = await client(odoo);
    const t = (await loadLogForm(c, 'Tasting log'))!;
    const tq = (s: string) => t.questions.find((x) => x.title.startsWith(s))!;
    const tv = { [tq('Product').id]: 'Grape jelly', [tq('Who').id]: 'Sam', [tq('Score').id]: '4', [tq('Comment').id]: 'Sweet' };
    await saveOrQueue(c, AsyncStorage, DB, 1, logChange(t, tv));
    expect(odoo.tables['fs_crew.food.tasting']![0]).toMatchObject({ what: 'Grape jelly', score: 4, comment: 'Tasted by Sam. Sweet' });

    const lot = odoo.create('stock.lot', { name: 'J-7' });
    const s = (await loadLogForm(c, 'Shelf-life check'))!;
    const sq = (x: string) => s.questions.find((y) => y.title.startsWith(x))!;
    const sv = { ...logDefaults(s, '2026-12-04', 'Bea'), [sq('Batch').id]: 'J-7', [sq('Result').id]: String(sq('Result').choices.find((ch) => ch.value === 'Fail')!.id) };
    expect(await lotForLog(c, s, sv)).toBe(lot);
    await saveOrQueue(c, AsyncStorage, DB, 1, logChange(s, sv, Date.now(), lot));
    expect(odoo.tables['fs_crew.food.shelf.check']![0]).toMatchObject({ lot_id: lot, result: 'off' });
    expect((await loadLogEntries(c, s))[0]!.answers[0]).toEqual({ question: 'Result', value: 'Fail' });
  });

  test('batch checklist steps come from the add-on template when it has some', async () => {
    const { odoo } = bakery();
    on(odoo, ['food_checklist_template']);
    const c = await client(odoo);
    expect(await loadSteps(c)).toEqual(expect.arrayContaining(['Cook']));
    odoo.create('fs_crew.food.checklist.step', { name: 'Sterilize jars' });
    odoo.create('fs_crew.food.checklist.step', { name: 'Lids on' });
    expect(await loadSteps(c)).toEqual(['Sterilize jars', 'Lids on']);
  });
});
