import { parseStatus, setActiveAddon } from '../lib/addon';
import { OdooClient } from '../lib/odoo';
import { checkOdoo } from '../lib/odooCheck';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const client = (odoo: FakeOdoo, login: string) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
afterEach(() => setActiveAddon(parseStatus(null)));
const line = (r: Awaited<ReturnType<typeof checkOdoo>>, l: string) => r.lines.find((x) => x.label === l)!;

describe('connection check with the add-on', () => {
  test('a helper who cannot read the module list still gets the answers, from one add-on call', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['capabilities']);
    setActiveAddon(parseStatus(odoo.addon));
    odoo.refuse['ir.module.module.search_read'] = 'You are not allowed to access Module.';
    odoo.capabilities = { ...odoo.capabilities, apps: { inventory: true, manufacturing: false, sales: true, purchase: true, pointOfSale: false, accounting: true, website: false, surveys: false, expiry: false }, settings: { storageLocations: false, lots: true, expiry: false } };
    const r = await checkOdoo(await client(odoo, 'baker@example.com'));
    expect(line(r, 'Manufacturing (batches and recipes)').ok).toBe(false);
    expect(line(r, 'Inventory').ok).toBe(true);
    expect(line(r, 'Invoices and payments (Invoicing)').ok).toBe(true);
    expect(line(r, 'Customer feedback (Surveys)').ok).toBe(false);
    expect(line(r, 'Batch numbers (lots)').ok).toBe(true);
    expect(line(r, 'Use-by dates').ok).toBe(false);
    expect(line(r, 'Storage places (Storage Locations)').ok).toBe(false);
    expect(odoo.addonCalls.filter((x) => x.method === 'get_capabilities')).toHaveLength(1);
    expect(odoo.calls.some((x) => x.method === 'fields_get')).toBe(false);
  });

  test('without the add-on the check works as before', async () => {
    const { odoo } = bakery();
    const r = await checkOdoo(await client(odoo, 'justin@example.com'));
    expect(line(r, 'Manufacturing (batches and recipes)').ok).toBe(true);
    expect(odoo.addonCalls).toHaveLength(0);
  });
});
