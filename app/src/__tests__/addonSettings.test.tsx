import { setActiveAddon, parseStatus } from '../lib/addon';
import { loadSettings, runSetting, settingChange } from '../lib/appSettings';
import { OdooClient } from '../lib/odoo';
import { bakery, FakeOdoo, fsCrewAddon, URL } from '../testing/fakeOdoo';

const signIn = (odoo: FakeOdoo, login = 'justin@example.com') => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login }, 'key');
const on = (odoo: FakeOdoo) => {
  odoo.addon = fsCrewAddon(['status', 'food_settings']);
  setActiveAddon(parseStatus(odoo.addon));
};
afterEach(() => setActiveAddon(parseStatus(null)));

describe('settings and the add-on read call', () => {
  test('a save is a system parameter write, with or without the add-on', async () => {
    const { odoo } = bakery();
    on(odoo);
    const c = await signIn(odoo);
    expect(settingChange('pay_journals', '1,2').step).toEqual({ kind: 'setting', key: 'pay_journals', value: '1,2' });
    await runSetting(c, 'pay_journals', '1,2');
    await runSetting(c, 'pay_journals', '1,2');
    expect(odoo.tables['ir.config_parameter']).toHaveLength(1);
    expect((await loadSettings(c)).pay_journals).toBe('1,2');
  });

  test('without the add-on a helper cannot read the settings', async () => {
    const { odoo } = bakery();
    odoo.paramsAdminOnly = true;
    odoo.create('ir.config_parameter', { key: 'food_app.pay_journals', value: '1,2' });
    const helper = await signIn(odoo, 'baker@example.com');
    expect(await loadSettings(helper)).toEqual({});
  });

  test('with the add-on a helper reads what the owner saved, without the prefix', async () => {
    const { odoo } = bakery();
    on(odoo);
    odoo.paramsAdminOnly = true;
    odoo.create('ir.config_parameter', { key: 'food_app.pay_journals', value: '1,2' });
    odoo.create('ir.config_parameter', { key: 'food_app.cottage.rules', value: 'a|b' });
    odoo.create('ir.config_parameter', { key: 'food_app.moved_from_contact', value: '1' });
    odoo.create('ir.config_parameter', { key: 'web.base.url', value: 'secret' });
    const helper = await signIn(odoo, 'baker@example.com');
    expect(await loadSettings(helper)).toEqual({ pay_journals: '1,2', 'cottage.rules': 'a|b' });
  });

  test('if the read call fails the owner still reads settings directly', async () => {
    const { odoo } = bakery();
    odoo.addon = fsCrewAddon(['status', 'food_settings']);
    setActiveAddon(parseStatus(odoo.addon));
    odoo.create('ir.config_parameter', { key: 'food_app.pay_journals', value: '3' });
    const c = await signIn(odoo);
    odoo.addon = null;
    expect((await loadSettings(c)).pay_journals).toBe('3');
  });
});
