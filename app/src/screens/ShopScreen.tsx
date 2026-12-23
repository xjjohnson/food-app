import { cash, niceDay } from '../lib/format';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SectionLabel, Segments, SwitchRow, useUi } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { CARRIER_SECTIONS, CHECKOUT_SECTIONS, PAY_SECTIONS, PUBLIC_CATEGORY_SECTIONS, RIBBON_SECTIONS, SHOP_INFO_SECTIONS, SHOP_SETTINGS_SECTIONS, Cart, Named, Provider, WebOrder, cartReminder, loadAbandoned, loadProviders, loadPublicCategories, loadRibbons, loadWebOrders, loadWebsiteId, loadShop, Carrier, loadCarriers, loadReferrals, Referral, tagReferral, loadSpecials, Special, specialActive, specialChange, specialProblems } from '../lib/shop';
import { loadNeedsYou } from '../lib/needsYou';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';
import type { Section } from '../lib/odooForm';
import { GenericForm } from './GenericForm';
import { ShopSwitches } from './WebsiteScreen';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = cash;
const SAVED = (queued: boolean) => (queued ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');

type Page = 'menu' | 'categories' | 'labels' | 'settings' | 'specials' | 'carriers' | 'pay' | 'checkout' | 'orders' | 'carts' | 'info';

/** The online shop, for the owner: products, categories, labels, settings, ways to pay, checkout, orders and carts left behind. */
export function ShopScreen() {
  const { roles } = useRoles();
  const [page, setPage] = useState<Page>('menu');
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'orders' || params.tab === 'setup' ? params.tab : 'products');
  const back = () => setPage('menu');
  useInnerBack(page !== 'menu' ? back : null);
  if (!roles.owner)
    return (
      <Screen title="Online shop" testID="shop-screen">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );
  if (page === 'categories') return <RecordList title="Shop categories" noun="Category" model="product.public.category" sections={PUBLIC_CATEGORY_SECTIONS} load={loadPublicCategories} empty="No shop categories yet." addLabel="Add a shop category" id="categories" onBack={back} />;
  if (page === 'labels') return <RecordList title="Labels" noun="Label" model="product.ribbon" sections={RIBBON_SECTIONS} load={loadRibbons} empty="No labels yet." addLabel="Add a label" id="labels" onBack={back} note="Labels show on product pictures. Put one on a product from its page." />;
  if (page === 'pay') return <RecordList title="Ways to pay" noun="Way to pay" model="payment.provider" sections={PAY_SECTIONS} load={loadProviders} empty="No ways to pay. Is Payment on in Odoo?" id="pay" onBack={back} note="Cash, Cash App and Venmo are set up in Odoo. Card payments are not used." />;
  if (page === 'settings') return <WebsiteRecord title="Shop settings" noun="Shop settings" sections={SHOP_SETTINGS_SECTIONS} id="settings" onBack={back} />;
  if (page === 'checkout') return <WebsiteRecord title="Checkout" noun="Checkout" sections={CHECKOUT_SECTIONS} id="checkout" onBack={back} />;
  if (page === 'info') return <WebsiteRecord title="Shop info" noun="Shop info" sections={SHOP_INFO_SECTIONS} id="info" onBack={back} />;
  if (page === 'orders') return <OnlineOrders onBack={back} />;
  if (page === 'carts') return <LeftInCart onBack={back} />;
  if (page === 'specials') return <Specials onBack={back} />;
  if (page === 'carriers') return <Carriers onBack={back} />;
  const go = (p: Page) => () => setPage(p);
  return (
    <Screen title="Online shop" testID="shop-screen">
      <ShopStats />
      <Segments options={TABS} value={tab} onChange={setTab} testID="shop-tabs" />
      {tab === 'products' ? <ShopSwitches channel="website" /> : null}
      {tab === 'orders' ? (
        <>
          <Row icon="📦" title="Online orders" detail="Orders that came from the website" onPress={go('orders')} testID="shop-orders" />
          <Row icon="🛒" title="Left in cart" detail="Carts nobody paid, with a reminder button" onPress={go('carts')} testID="shop-carts" />
        </>
      ) : null}
      {tab === 'setup' ? (
        <>
          <SectionLabel>Selling</SectionLabel>
          <Row icon="🎟️" title="Specials" detail="Discount codes" onPress={go('specials')} testID="shop-specials" />
          <Row icon="🚚" title="Delivery and pickup" detail="Areas, prices and the pickup place" onPress={go('carriers')} testID="shop-carriers" />
          <Row icon="💵" title="Ways to pay" detail="Turn each way to pay on or off" onPress={go('pay')} testID="shop-pay" />
          <Row icon="✅" title="Checkout" detail="Sign-in, emails and carts left behind" onPress={go('checkout')} testID="shop-checkout" />
          <SectionLabel>Look and info</SectionLabel>
          <Row icon="🗂️" title="Shop categories" detail="The groups customers browse" onPress={go('categories')} testID="shop-categories" />
          <Row icon="🔖" title="Labels" detail="Tags on pictures, like New! or Sale" onPress={go('labels')} testID="shop-labels" />
          <Row icon="🎛️" title="Shop settings" detail="How the shop looks and sorts" onPress={go('settings')} testID="shop-settings" />
          <Row icon="ℹ️" title="Shop info" detail="Name, contact and social links" onPress={go('info')} testID="shop-info" />
        </>
      ) : null}
    </Screen>
  );
}

type Tab = 'products' | 'orders' | 'setup';
const TABS: { id: Tab; label: string }[] = [
  { id: 'products', label: 'Products' },
  { id: 'orders', label: 'Orders' },
  { id: 'setup', label: 'Setup' },
];

/** A strip on top: products showing, new orders and carts left behind, all counted by Odoo. */
function ShopStats() {
  const { client, offline } = useOdoo();
  const s = useUi();
  const [n, setN] = useState<{ showing: number; orders: number; carts: number } | null>(null);
  useEffect(() => {
    if (!client || offline) return;
    Promise.all([loadShop(client, 'website').then((r) => r.filter((x) => x.onShop).length).catch(() => null), loadNeedsYou(client)]).then(([showing, need]) => {
      if (showing !== null) setN({ showing, orders: need.orders, carts: need.carts });
    }).catch(() => undefined);
  }, [client, offline]);
  if (!n) return null;
  const cell = (v: number, l: string, id: string) => (
    <View style={{ flex: 1, alignItems: 'center' }} testID={`shop-stat-${id}`}>
      <Text style={[s.rowTitle, { fontSize: 22 }]}>{v}</Text>
      <Text style={s.muted}>{l}</Text>
    </View>
  );
  return (
    <View style={[s.card, { flexDirection: 'row' }]} testID="shop-stats">
      {cell(n.showing, 'showing', 'showing')}
      {cell(n.orders, 'new orders', 'orders')}
      {cell(n.carts, 'carts left', 'carts')}
    </View>
  );
}

/** A list of Odoo records with a form to open or add one. */
function RecordList({ title, noun, model, sections, load, empty, addLabel, id, onBack, note }: { title: string; noun: string; model: string; sections: Section[]; load: (c: NonNullable<ReturnType<typeof useOdoo>['client']>) => Promise<Named[]>; empty: string; addLabel?: string; id: string; onBack: () => void; note?: string }) {
  const { client, offline } = useOdoo();
  const [rows, setRows] = useState<Named[] | null>(null);
  const [form, setForm] = useState<{ id?: number } | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState('');
  useInnerBack(form ? () => setForm(null) : null);
  useEffect(() => {
    if (client && !offline) load(client).then(setRows).catch((e) => setError(`Couldn’t read this. Is the Website app on in Odoo? ${why(e)}`));
  }, [client, offline, tick, load]);
  if (form) return <GenericForm model={model} recordId={form.id ?? null} title={noun} noun={noun} sections={sections} required={['name']} testID={`${id}-form`} onBack={() => { setForm(null); setTick((n) => n + 1); }} />;
  return (
    <Page title={title} onBack={onBack} testID={`${id}-page`}>
      {note ? <Body muted>{note}</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {rows && !rows.length ? <Body muted>{empty}</Body> : null}
      {rows?.map((r) => <Row key={r.id} title={r.name} detail={r.detail} onPress={() => setForm({ id: r.id })} testID={`${id}-${r.id}`} />)}
      {addLabel ? <Button label={addLabel} onPress={() => setForm({})} testID={`${id}-new`} /> : null}
    </Page>
  );
}

/** The shop's Website record, shown as a form. Save sends only what changed. */
function WebsiteRecord({ title, noun, sections, id, onBack }: { title: string; noun: string; sections: Section[]; id: string; onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [wid, setWid] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    if (client && !offline) loadWebsiteId(client).then(setWid);
  }, [client, offline]);
  if (wid === undefined) return <Page title={title} onBack={onBack} testID={`${id}-page`}><Body muted>{offline ? 'Needs signal to open.' : 'Loading…'}</Body></Page>;
  if (wid === null) return <Page title={title} onBack={onBack} testID={`${id}-page`}><ErrorText>This Odoo has no Website app, so there is no shop to set up.</ErrorText></Page>;
  return <GenericForm model="website" recordId={wid} title={title} noun={noun} sections={sections} testID={`${id}-form`} onBack={onBack} />;
}

const stateWords: Record<string, string> = { draft: 'Cart', sent: 'Quote sent', sale: 'Confirmed' };

function OnlineOrders({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [rows, setRows] = useState<WebOrder[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (client && !offline) loadWebOrders(client, 30).then(setRows).catch((e) => setError(`Couldn’t read the orders. ${why(e)}`));
  }, [client, offline]);
  return (
    <Page title="Online orders" onBack={onBack} testID="orders-page">
      <Body muted>Orders from the website in the last 30 days. Open an order from Orders to work on it.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {rows && !rows.length ? <Body muted>No online orders in the last 30 days.</Body> : null}
      {rows?.map((o) => <Row key={o.id} title={`${o.name} · ${o.customer || 'Guest'}`} detail={`${niceDay(o.date)} · ${stateWords[o.state] ?? o.state}`} value={money(o.total)} testID={`web-order-${o.id}`} />)}
    </Page>
  );
}

function LeftInCart({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [rows, setRows] = useState<Cart[] | null>(null);
  const [ask, setAsk] = useState<Cart | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (client && !offline) loadAbandoned(client).then(setRows).catch((e) => setError(`Couldn’t read the carts. ${why(e)}`));
  }, [client, offline]);
  useEffect(load, [load]);
  return (
    <Page title="Left in cart" onBack={onBack} testID="carts-page">
      <Body muted>Carts that were filled but never paid. The reminder is Odoo’s own email, sent only when you tap.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      {rows && !rows.length ? <Body muted>No carts left behind.</Body> : null}
      {rows?.map((c) => (
        <Row key={c.id} title={`${c.name} · ${c.customer || 'Guest'}`} detail={`${niceDay(c.date)}${c.reminded ? ' · reminded' : ''}`} value={money(c.total)} onPress={() => setAsk(c)} testID={`cart-${c.id}`} />
      ))}
      {ask ? (
        <Card title={`Remind ${ask.customer || 'this customer'}?`} testID="cart-ask">
          <Body>{`This emails ${ask.customer || 'the customer'} Odoo’s reminder about cart ${ask.name}.`}</Body>
          <Button
            label="Send the reminder"
            testID="cart-send"
            onPress={async () => {
              try {
                const r = await save(cartReminder(ask.id, ask.name));
                setNote(r.status === 'queued' ? 'Saved on the phone. The email goes when signal is back.' : `Reminder sent for ${ask.name}.`);
                setAsk(null);
                load();
              } catch (e) {
                setError(`Odoo would not send that. ${why(e)}`);
              }
            }}
          />
          <Button label="Cancel" kind="plain" onPress={() => setAsk(null)} testID="cart-cancel" />
        </Card>
      ) : null}
    </Page>
  );
}

function Page({ title, onBack, children, testID }: { title: string; onBack: () => void; children: React.ReactNode; testID: string }) {
  return (
    <Screen title={title} testID={testID}>
      {children}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

function Specials({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [rows, setRows] = useState<Special[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: '', code: '', percent: '', from: '', to: '', max: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (client && !offline) loadSpecials(client).then(setRows).catch((e) => setError(`Couldn’t read the specials. Is Discount and Loyalty on in Odoo Sales settings? ${why(e)}`));
  }, [client, offline]);
  useEffect(load, [load]);
  const problems = specialProblems({ name: f.name, code: f.code, percentText: f.percent, from: f.from, to: f.to });
  if (adding)
    return (
      <Page title="New special" onBack={() => setAdding(false)} testID="special-form">
        <Field label="Name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} testID="sp-name" />
        <Field label="Code customers type" value={f.code} onChangeText={(v) => setF({ ...f, code: v })} autoCapitalize="characters" testID="sp-code" />
        <Field label="Percent off the whole order" value={f.percent} onChangeText={(v) => setF({ ...f, percent: v })} keyboardType="decimal-pad" testID="sp-percent" />
        <Field label="Starts (year-month-day, optional)" value={f.from} onChangeText={(v) => setF({ ...f, from: v })} testID="sp-from" />
        <Field label="Ends (year-month-day, optional)" value={f.to} onChangeText={(v) => setF({ ...f, to: v })} testID="sp-to" />
        <Field label="Most times it can be used (optional)" value={f.max} onChangeText={(v) => setF({ ...f, max: v })} keyboardType="number-pad" testID="sp-max" />
        <Body muted>Odoo works out the discount. The app only sets the code and the percent.</Body>
        {f.name || f.code ? problems.map((p) => <ErrorText key={p}>{p}</ErrorText>) : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
        {note ? <Body>{note}</Body> : null}
        <Button
          label="Save special"
          disabled={problems.length > 0}
          testID="sp-save"
          onPress={async () => {
            try {
              const r = await save(specialChange({ name: f.name, code: f.code, percent: Number(f.percent.replace(',', '.')), from: f.from, to: f.to, maxUses: Number(f.max) > 0 ? Number(f.max) : null }));
              setNote(SAVED(r.status === 'queued'));
              setAdding(false);
              setF({ name: '', code: '', percent: '', from: '', to: '', max: '' });
              load();
            } catch (e) {
              setError(`Odoo would not take that. ${why(e)}`);
            }
          }}
        />
      </Page>
    );
  return (
    <Page title="Specials" onBack={onBack} testID="specials-page">
      <Body muted>Needs Discount and Loyalty switched on in Odoo, Sales settings.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      {rows && !rows.length ? <Body muted>No specials yet.</Body> : null}
      {rows?.map((s) => (
        <SwitchRow key={s.id} title={`${s.name}${s.code ? ` · ${s.code}` : ''}`} detail={s.from || s.to ? `${s.from || '…'} to ${s.to || '…'}` : 'No dates'} value={s.active} onChange={async (v) => { try { await save(specialActive(s.id, s.name, v)); load(); } catch (e) { setError(`Odoo would not take that. ${why(e)}`); } }} testID={`special-${s.id}`} />
      ))}
      <Button label="New special" onPress={() => setAdding(true)} testID="sp-new" />
    </Page>
  );
}

function Carriers({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [rows, setRows] = useState<Carrier[] | null>(null);
  const [form, setForm] = useState<{ id?: number } | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState('');
  useInnerBack(form ? () => setForm(null) : null);
  useEffect(() => {
    if (client && !offline) loadCarriers(client).then(setRows).catch((e) => setError(`Couldn’t read delivery methods. Is Delivery on in Odoo? ${why(e)}`));
  }, [client, offline, tick]);
  if (form)
    return <GenericForm model="delivery.carrier" recordId={form.id ?? null} title="Delivery or pickup" noun="Method" sections={CARRIER_SECTIONS} required={['name']} testID="carrier-form" onBack={() => { setForm(null); setTick((n) => n + 1); }} />;
  return (
    <Page title="Delivery and pickup" onBack={onBack} testID="carriers-page">
      {error ? <ErrorText>{error}</ErrorText> : null}
      {rows && !rows.length ? <Body muted>No delivery or pickup methods yet.</Body> : null}
      {rows?.map((r) => (
        <Row key={r.id} title={r.name} detail={`${r.onSite ? 'Pickup' : 'Delivery'}${r.zips ? ` · zip ${r.zips}` : ''}`} value={r.onSite ? '' : money(r.price)} onPress={() => setForm({ id: r.id })} testID={`carrier-${r.id}`} />
      ))}
      <Button label="Add a delivery or pickup method" onPress={() => setForm({})} testID="carrier-new" />
    </Page>
  );
}

/** On a customer's page: who sent them, and the people they sent. Needs signal. No rewards are sent. */
export function ReferralBox({ partnerId, name }: { partnerId: number; name: string }) {
  const { client, offline } = useOdoo();
  const [list, setList] = useState<Referral[]>([]);
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ id: number; name: string }[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (client && !offline) loadReferrals(client, name).then(setList).catch(() => undefined);
  }, [client, offline, name]);
  useEffect(() => {
    if (!client || offline || text.trim().length < 2) return setFound([]);
    const t = setTimeout(() => client.call('res.partner', 'search_read', [[['name', 'ilike', text.trim()], ['id', '!=', partnerId]]], { fields: ['name'], limit: 6 }).then((r) => setFound(r as { id: number; name: string }[])).catch(() => undefined), 250);
    return () => clearTimeout(t);
  }, [client, offline, text, partnerId]);
  return (
    <Card title="Sent by and people they sent" testID="referral-box">
      {list.length ? list.map((r) => <Row key={r.id} title={r.name} value={`${r.orders} orders`} />) : <Body muted>{`Nobody is marked as sent by ${name}.`}</Body>}
      <Field label="This customer was sent by (type a name)" value={text} onChangeText={setText} testID="referral-find" />
      {found.map((f) => (
        <Row
          key={f.id}
          title={f.name}
          testID={`referral-pick-${f.id}`}
          onPress={async () => {
            try {
              await tagReferral(client!, partnerId, f.name);
              setNote(`Marked as sent by ${f.name}. It is a tag on the customer in Odoo.`);
              setText('');
            } catch (e) {
              setError(`Odoo would not take that. ${why(e)}`);
            }
          }}
        />
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
    </Card>
  );
}
