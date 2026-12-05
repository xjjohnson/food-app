import { historyText, loadRecipeHistory } from '../lib/making';
import { OdooClient } from '../lib/odoo';
import { bakery, URL } from '../testing/fakeOdoo';

describe('recipe history', () => {
  test('plain text from notes and the recipe log, tags and markup removed', () => {
    expect(historyText('<p>Replaced by JELLY-V2. Why: less sugar</p>[food-app-version-5-JELLYV2]')).toBe('Replaced by JELLY-V2. Why: less sugar');
    expect(historyText('<ul><li>Sugar: 2 &rarr; 3</li><li>Pectin: 1 &amp; 2</li></ul>')).toContain('Pectin: 1 & 2');
    expect(historyText('<p></p>')).toBe('');
  });

  test('lists this recipe only, newest first, skipping empty messages', async () => {
    const { odoo } = bakery();
    odoo.create('mail.message', { model: 'mrp.bom', res_id: 7, body: '<p>First note</p>', date: '2026-12-01 10:00:00' });
    odoo.create('mail.message', { model: 'mrp.bom', res_id: 8, body: '<p>Other recipe</p>' });
    odoo.create('mail.message', { model: 'mrp.bom', res_id: 7, body: '<p></p>' });
    odoo.create('mail.message', { model: 'mrp.bom', res_id: 7, body: '<p>Second note</p>[food-app-version-7-V2]', date: '2026-12-02 09:30:00' });
    const c = await OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');
    const rows = await loadRecipeHistory(c, 7);
    expect(rows.map((r) => r.text)).toEqual(['Second note', 'First note']);
    expect(rows[0]!.when).toBe('2026-12-02 09:30');
  });
});
