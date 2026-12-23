import { cash, niceDay } from '../lib/format';
import { useSteady } from '../lib/useSteady';
import { ymd } from '../lib/dates';
import { OdooError } from '../lib/odoo';
import { CONFLICT_SCREEN } from '../lib/queue';
import { useInnerBack } from '../lib/innerBack';
import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SectionLabel, Segments, SwitchRow } from '../components/ui';
import { draftOrderChanges } from '../lib/buying';
import { PRODUCT_SECTIONS, withoutCosts } from '../lib/productForm';
import { loadPurchaseHistory, loadStockInfo, loadUsedIn, PO_WORDS, variantIdsOf, type Bought, type StockInfo, type UsedIn } from '../lib/productHub';
import { useRoles } from '../lib/useRoles';
import { GenericForm } from './GenericForm';
import {
  addVendorChange,
  editIngredientChange,
  editVendorChange,
  Ingredient,
  IngredientRow,
  loadCategories,
  loadIngredient,
  loadIngredients,
  loadPurchaseTaxes,
  loadUnits,
  Named,
  newIngredientChange,
  removeVendorChange,
  VendorLine,
} from '../lib/ingredientList';
import { categoryCostMethod } from '../lib/costing';
import { searchSuppliers } from '../lib/ingredients';
import { PriceHistoryScreen } from './PriceHistoryScreen';
import { ProductForm } from './ProductForm';
import { fmtQty } from '../lib/production';
import type { NewChange } from '../lib/queue';
import { useCachedLoad } from '../lib/useCachedLoad';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const toNum = (t: string) => Number(t.replace(',', '.'));
const okMoney = (t: string) => t.trim() !== '' && Number.isFinite(toNum(t)) && toNum(t) >= 0;
const money = cash;

/** Picks one of a short list (a category or a unit of measure). */
export function Choose({ title, items, onPick, onBack }: { title: string; items: Named[]; onPick: (n: Named) => void; onBack: () => void }) {
  return (
    <Screen title={title} testID="choose-screen">
      {items.map((i) => (
        <Row key={i.id} title={i.name} onPress={() => onPick(i)} testID={`choose-${i.id}`} />
      ))}
      {!items.length ? <Body muted>Odoo has none to pick from.</Body> : null}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

/** The ingredient list: products Odoo can buy, in a category. Open one to change it, or add a new one. */
export function IngredientListScreen({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const owner = roles.owner;
  const [cat, setCat] = useState<Named | null | undefined>(undefined);
  const [choosing, setChoosing] = useState(false);
  const [text, setText] = useState('');
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [tick, setTick] = useState(0);
  useInnerBack(open !== null ? () => { setOpen(null); setTick((n) => n + 1); } : choosing ? () => setChoosing(false) : null);

  // The last categories and list show at once; Odoo is read behind them.
  const catsLoad = useCachedLoad<Named[]>('ingredients/categories', () => loadCategories(client!), [client], { enabled: !!client });
  const cats: Named[] = catsLoad.data ?? [];
  useEffect(() => {
    if (catsLoad.data) {
      // Start on the category Odoo calls raw material, if it has one; the person can change it.
      setCat((cur) => (cur === undefined ? catsLoad.data!.find((c) => /raw material/i.test(c.name)) ?? null : cur));
    } else if (catsLoad.error) setCat((cur) => (cur === undefined ? null : cur));
  }, [catsLoad.data, catsLoad.error]);

  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text), 250);
    return () => clearTimeout(t);
  }, [text]);
  const listLoad = useCachedLoad<IngredientRow[]>(`ingredients/list/${cat?.id ?? 'all'}/${q.trim().toLowerCase()}`, () => loadIngredients(client!, cat?.id ?? null, q), [client, cat, q, tick], { enabled: !!client && cat !== undefined });
  const list: IngredientRow[] = listLoad.data ?? [];
  const error = listLoad.error ? `Couldn’t read ingredients from Odoo. ${why(listLoad.error)}` : '';

  if (choosing)
    return (
      <Choose
        title="Category"
        items={[{ id: 0, name: 'All categories' }, ...cats]}
        onPick={(n) => {
          setCat(n.id ? n : null);
          setChoosing(false);
        }}
        onBack={() => setChoosing(false)}
      />
    );
  if (open !== null && open !== 'new')
    return (
      <IngredientHub
        id={open}
        onBack={() => {
          setOpen(null);
          setTick((n) => n + 1);
        }}
      />
    );
  if (open !== null)
    return (
      <IngredientForm
        id={null}
        defaultCategory={cat ?? null}
        onBack={() => {
          setOpen(null);
          setTick((n) => n + 1);
        }}
      />
    );

  return (
    <Screen title="Ingredient list" testID="ingredient-list-screen">
      {offline ? <Body muted>No signal. The list comes from Odoo, so it shows when the phone is back online.</Body> : null}
      <Button label="Add an ingredient" onPress={() => setOpen('new')} testID="new-ingredient" />
      <Row title="Category" value={cat ? cat.name : 'All'} onPress={() => setChoosing(true)} testID="ingredient-category" />
      <Field label="Search by name" value={text} onChangeText={setText} testID="ingredient-search" />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {list.map((i) => (
        <Row key={i.id} title={i.name} detail={`${i.variants > 1 ? `${i.variants} variants` : ''}${owner && i.variants > 1 ? ' · ' : ''}${owner ? `Cost ${money(i.cost)}` : ''}` || undefined} value={`${fmtQty(i.onHand)} ${i.unit}`.trim()} onPress={() => setOpen(i.id)} testID={`ingredient-${i.id}`} />
      ))}
      {listLoad.data && !list.length ? <Body muted>No ingredients here yet.</Body> : null}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

export function IngredientForm({ id, defaultCategory, onBack, onCreated }: { id: number | null; defaultCategory: Named | null; onBack: () => void; onCreated?: (name: string) => void }) {
  const { client, offline: noSignal } = useOdoo();
  const { save } = useQueue();
  const [ing, setIng] = useState<Ingredient | null>(null);
  const [cats, setCats] = useState<Named[]>([]);
  const [units, setUnits] = useState<Named[]>([]);
  const [taxes, setTaxes] = useState<Named[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Named | null>(defaultCategory);
  const [unit, setUnit] = useState<Named | null>(null);
  const [cost, setCost] = useState('0');
  const [taxIds, setTaxIds] = useState<number[]>([]);
  const [reference, setReference] = useState('');
  const [barcode, setBarcode] = useState('');
  const [picking, setPicking] = useState<'category' | 'unit' | 'all' | 'history' | null>(null);
  const [vendor, setVendor] = useState<VendorLine | 'new' | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [avg, setAvg] = useState(false);
  const catId = category?.id ?? 0;
  // What is typed stays when signal goes or comes back.
  const typed = ing ? name !== ing.name || catId !== (ing.categoryId ?? 0) || cost !== String(ing.cost) || reference !== ing.reference || barcode !== ing.barcode || taxIds.join() !== ing.taxIds.join() : !!name;
  const offline = useSteady(noSignal, typed);
  useEffect(() => {
    if (!client || offline || !id || !catId) {
      setAvg(false);
      return;
    }
    categoryCostMethod(client, catId).then((m) => setAvg(m === 'average'));
  }, [client, offline, id, catId]);
  useInnerBack(picking ? () => setPicking(null) : vendor ? () => setVendor(null) : null);

  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      const [cs, us, ts] = await Promise.all([loadCategories(client), loadUnits(client), loadPurchaseTaxes(client)]);
      setCats(cs);
      setUnits(us);
      setTaxes(ts);
      if (id) {
        const d = await loadIngredient(client, id);
        if (d) {
          setIng(d);
          setName(d.name);
          setCategory(d.categoryId ? { id: d.categoryId, name: d.category } : null);
          setCost(String(d.cost));
          setTaxIds(d.taxIds);
          setReference(d.reference);
          setBarcode(d.barcode);
        }
      } else {
        const raw = cs.find((c) => /raw material/i.test(c.name));
        if (raw) setCategory((prev) => prev ?? raw);
      }
    } catch (e) {
      setError(`Couldn’t read from Odoo. ${why(e)}`);
    }
  }, [client, offline, id]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (change: Parameters<typeof save>[0]) => {
    setError('');
    try {
      const r = await save(change);
      setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
      if (r.status !== 'queued') await load();
      return true;
    } catch (e) {
      setError(e instanceof OdooError && e.kind === 'conflict' ? CONFLICT_SCREEN : `Odoo said no: ${why(e)}`);
      return false;
    }
  };

  if (picking === 'category')
    return (
      <Choose
        title="Category"
        items={cats}
        onPick={(n) => {
          setCategory(n);
          setPicking(null);
        }}
        onBack={() => setPicking(null)}
      />
    );
  if (picking === 'unit')
    return (
      <Choose
        title="Unit of measure"
        items={units}
        onPick={(n) => {
          setUnit(n);
          setPicking(null);
        }}
        onBack={() => setPicking(null)}
      />
    );
  if (picking === 'history' && id) return <PriceHistoryScreen templateId={id} name={name || 'Ingredient'} onBack={() => setPicking(null)} />;
  if (picking === 'all' && id)
    return <ProductForm templateId={id} onBack={() => setPicking(null)} />;
  if (vendor && ing)
    return (
      <VendorForm
        ingredient={ing}
        line={vendor === 'new' ? null : vendor}
        onSave={async (change) => {
          if (await run(change)) setVendor(null);
        }}
        onBack={() => setVendor(null)}
      />
    );

  const values = { name, categoryId: category?.id ?? null, cost: toNum(cost), taxIds, reference, barcode, costLocked: avg, writeDate: ing?.writeDate };
  const ready = name.trim().length > 0 && okMoney(cost) && (id ? !!ing : true);
  return (
    <Screen title={id ? name || 'Ingredient' : 'New ingredient'} testID="ingredient-form">
      {offline && id ? <Body muted>No signal, so this ingredient can’t be opened yet.</Body> : null}
      <Field label="Name" value={name} onChangeText={setName} autoCapitalize="words" testID="ingredient-name" />
      <Row title="Category" value={category?.name ?? 'None'} onPress={() => setPicking('category')} testID="ingredient-pick-category" />
      {id ? (
        <Row title="Unit of measure" value={ing?.unit ?? ''} detail="Set in Odoo" />
      ) : (
        <Row title="Unit of measure" value={unit?.name ?? 'Choose'} onPress={() => setPicking('unit')} testID="ingredient-pick-unit" />
      )}
      <Field label="Cost" value={cost} onChangeText={setCost} keyboardType="decimal-pad" editable={!avg} testID="ingredient-cost" />
      {avg ? <Body muted>Odoo works this out from what you pay for deliveries and batches (Average Cost). It can’t be typed here.</Body> : null}
      {!avg && cost !== '' && !okMoney(cost) ? <ErrorText>Type the cost as a number, like 2.41.</ErrorText> : null}
      <Card title="Purchase taxes (from Odoo)">
        {taxes.map((t) => (
          <SwitchRow key={t.id} title={t.name} value={taxIds.includes(t.id)} onChange={(v) => setTaxIds(v ? [...taxIds, t.id] : taxIds.filter((x) => x !== t.id))} testID={`tax-${t.id}`} />
        ))}
        {!taxes.length ? <Body muted>No purchase taxes found in Odoo.</Body> : null}
      </Card>
      <Field label="Reference (optional)" value={reference} onChangeText={setReference} testID="ingredient-ref" />
      <Field label="Barcode (optional)" value={barcode} onChangeText={setBarcode} testID="ingredient-barcode" />
      {id && ing ? (
        <>
          <Row title="Stock is counted" value={ing.tracked ? 'Yes' : 'No'} detail={ing.tracked ? `${fmtQty(ing.onHand)} ${ing.unit} on hand` : 'Switch on Track Inventory under All product details.'} />
          <Button label="Prices paid over time" kind="plain" onPress={() => setPicking('history')} testID="ingredient-history" />
          <Button label="All product details (stock tracking, batches, expiry and more)" kind="plain" onPress={() => setPicking('all')} testID="ingredient-all" />
        </>
      ) : (
        <Body muted>Save the ingredient first. Then open All product details to switch on Track Inventory and batch tracking.</Body>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Button
        label="Save"
        disabled={!ready}
        busy={busy}
        testID="save-ingredient"
        onPress={async () => {
          setBusy(true);
          const ok = await run(id ? editIngredientChange(id, values) : newIngredientChange(values, unit?.id ?? null));
          setBusy(false);
          if (ok && !id) {
            onCreated?.(name.trim());
            setTimeout(onBack, 900);
          }
        }}
      />
      {id && ing ? (
        <Card title="Vendors">
          {ing.vendors.map((v) => (
            <Row key={v.id} title={v.vendor} detail={`Minimum ${fmtQty(v.minQty)} · ${v.days} days`} value={money(v.price)} onPress={() => setVendor(v)} testID={`vendor-${v.id}`} />
          ))}
          {!ing.vendors.length ? <Body muted>No vendors yet.</Body> : null}
          <Button label="Add a vendor" kind="plain" onPress={() => setVendor('new')} testID="add-vendor" />
        </Card>
      ) : null}
      <Button label="Back to the list" kind="plain" onPress={onBack} />
    </Screen>
  );
}

export function VendorForm({ ingredient, line, onSave, onBack }: { ingredient: Ingredient; line: VendorLine | null; onSave: (c: NewChange) => void; onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Named[]>([]);
  const [partner, setPartner] = useState<Named | null>(line ? { id: line.partnerId, name: line.vendor } : null);
  const [price, setPrice] = useState(line ? String(line.price) : '');
  const [minQty, setMinQty] = useState(line ? String(line.minQty) : '1');
  const [days, setDays] = useState(line ? String(line.days) : '0');
  const [productName, setProductName] = useState(line?.productName ?? '');
  const [productCode, setProductCode] = useState(line?.productCode ?? '');
  const [dateStart, setDateStart] = useState(line?.dateStart ?? '');
  const [dateEnd, setDateEnd] = useState(line?.dateEnd ?? '');

  useEffect(() => {
    if (!client || offline || partner) return;
    const t = setTimeout(() => {
      searchSuppliers(client, text)
        .then(setFound)
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [client, offline, text, partner]);

  if (!partner)
    return (
      <Screen title="Pick a vendor" testID="vendor-pick-screen">
        <Field label="Find a vendor" value={text} onChangeText={setText} testID="vendor-search" />
        {found.map((s) => (
          <Row key={s.id} title={s.name} onPress={() => setPartner(s)} testID={`vendor-pick-${s.id}`} />
        ))}
        <Button label="Back" kind="plain" onPress={onBack} />
      </Screen>
    );
  const ok = okMoney(price) && okMoney(minQty) && Number.isInteger(toNum(days)) && toNum(days) >= 0;
  const v = { partnerId: partner.id, vendor: partner.name, price: toNum(price), minQty: toNum(minQty), days: toNum(days), productName, productCode, dateStart, dateEnd };
  return (
    <Screen title={`${partner.name}`} testID="vendor-form">
      <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" testID="vendor-price" />
      <Field label="Minimum amount" value={minQty} onChangeText={setMinQty} keyboardType="decimal-pad" testID="vendor-min" />
      <Field label="Days to deliver" value={days} onChangeText={setDays} keyboardType="number-pad" testID="vendor-days" />
      <Field label="Vendor’s name for it (optional)" value={productName} onChangeText={setProductName} testID="vendor-product-name" />
      <Field label="Vendor’s code (optional)" value={productCode} onChangeText={setProductCode} testID="vendor-product-code" />
      <Field label="Price valid from (YYYY-MM-DD, optional)" value={dateStart} onChangeText={setDateStart} testID="vendor-date-start" />
      <Field label="Price valid to (YYYY-MM-DD, optional)" value={dateEnd} onChangeText={setDateEnd} testID="vendor-date-end" />
      {!ok ? <Body muted>Fill in the price, minimum and days.</Body> : null}
      <Button label="Save" disabled={!ok} testID="save-vendor" onPress={() => onSave(line ? editVendorChange(line, ingredient.name, v) : addVendorChange(ingredient.id, ingredient.name, v))} />
      {line ? <Button label="Remove this vendor" kind="danger" onPress={() => onSave(removeVendorChange(line, ingredient.name))} testID="remove-vendor" /> : null}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

type IngTab = 'overview' | 'vendors' | 'stock' | 'buying' | 'used' | 'edit';
const ING_TABS: { id: IngTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'vendors', label: 'Vendors' },
  { id: 'stock', label: 'Stock' },
  { id: 'buying', label: 'Buying' },
  { id: 'used', label: 'Used in' },
];

/**
 * One page for one ingredient: Overview, Vendors, Stock, Buying (purchase
 * history and a draft order) and Used in (recipes), with Edit opening the
 * full Odoo product form. Cost and prices paid show to the owner only.
 */
export function IngredientHub({ id, onBack }: { id: number; onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const { roles } = useRoles();
  const owner = roles.owner;
  const [tab, setTab] = useState<IngTab>('overview');
  const [ing, setIng] = useState<Ingredient | null>(null);
  const [vids, setVids] = useState<number[]>([]);
  const [stock, setStock] = useState<StockInfo | null>(null);
  const [bought, setBought] = useState<Bought[]>([]);
  const [used, setUsed] = useState<UsedIn[]>([]);
  const [vendor, setVendor] = useState<VendorLine | 'new' | null>(null);
  const [history, setHistory] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useInnerBack(vendor ? () => setVendor(null) : history ? () => setHistory(false) : null);

  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      setIng(await loadIngredient(client, id));
      const v = await variantIdsOf(client, id);
      setVids(v);
      loadStockInfo(client, v).then(setStock).catch(() => undefined);
      loadPurchaseHistory(client, v, owner).then(setBought);
      loadUsedIn(client, v).then(setUsed);
    } catch (e) {
      setError(`Couldn’t read this ingredient from Odoo. ${why(e)}`);
    }
  }, [client, offline, id, owner]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (change: NewChange) => {
    setError('');
    try {
      const r = await save(change);
      setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
      await load();
      return true;
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
      return false;
    }
  };

  if (history) return <PriceHistoryScreen templateId={id} name={ing?.name || 'Ingredient'} onBack={() => setHistory(false)} />;
  if (vendor && ing)
    return (
      <VendorForm
        ingredient={ing}
        line={vendor === 'new' ? null : vendor}
        onSave={async (change) => {
          if (await run(change)) setVendor(null);
        }}
        onBack={() => setVendor(null)}
      />
    );

  const first = ing?.vendors[0];
  const editing = tab === 'edit';
  const sections = owner ? PRODUCT_SECTIONS : withoutCosts(PRODUCT_SECTIONS);
  return (
    <Screen title={ing?.name ?? 'Ingredient'} subtitle="Ingredient" testID="ingredient-hub">
      <Card testID="ingredient-header">
        <Body>{ing ? `${fmtQty(ing.onHand)} ${ing.unit} on hand · ${ing.category || 'No category'}` : offline ? 'No signal. Details come from Odoo.' : 'Reading from Odoo…'}</Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button label={editing ? 'Done' : 'Edit'} testID="ingredient-edit" onPress={() => setTab(editing ? 'overview' : 'edit')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Buy more"
              kind="plain"
              testID="ingredient-buy"
              disabled={!ing}
              onPress={async () => {
                if (!ing) return;
                if (!first) {
                  setError('Add a vendor first, then Buy more can start an order.');
                  setTab('vendors');
                  return;
                }
                const [change] = draftOrderChanges([{ productId: vids[0] ?? 0, name: ing.name, qty: Math.max(first.minQty, 1), supplierId: first.partnerId, supplier: first.vendor }], ymd());
                if (change && (await run(change))) setNote(`A draft order to ${first.vendor} is made. Open Buy to check and confirm it.`);
              }}
            />
          </View>
        </View>
      </Card>
      {editing ? null : <Segments options={ING_TABS} value={tab} onChange={setTab} testID="ingredient-tabs" />}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}

      {tab === 'overview' && ing ? (
        <>
          <Card title="Details" testID="ingredient-overview">
            <Row title="Category" value={ing.category || '—'} />
            <Row title="Unit of measure" value={ing.unit || '—'} />
            <Row title="Reference" value={ing.reference || '—'} />
            <Row title="Barcode" value={ing.barcode || '—'} />
            <Row title="Stock is counted" value={ing.tracked ? 'Yes' : 'No'} detail={ing.tracked ? undefined : 'Switch on Track Inventory on the Edit tab, Stock.'} />
          </Card>
          <Card title={`Used in ${used.length} recipe${used.length === 1 ? '' : 's'}`}>
            {used.slice(0, 3).map((u) => (
              <Row key={u.id} title={u.recipe} value={`${fmtQty(u.qty)} ${u.unit}`.trim()} onPress={() => router.push(`/area/production?go=recipe:${u.id}`)} />
            ))}
            {!used.length ? <Body muted>No recipe uses this yet.</Body> : null}
          </Card>
          {owner ? (
            <View testID="ingredient-owner-box">
              <SectionLabel>Owner only</SectionLabel>
              <Card title="Money">
                <Row title="Cost" value={money(ing.cost)} detail="Average Cost is set by Odoo from what you pay" />
              </Card>
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'vendors' ? (
        <Card title="Vendors" testID="ingredient-vendors">
          {ing?.vendors.map((v) => (
            <Row key={v.id} title={v.vendor} detail={`Minimum ${fmtQty(v.minQty)} · ${v.days} days${v.productCode ? ` · ${v.productCode}` : ''}`} value={owner ? money(v.price) : undefined} onPress={() => setVendor(v)} testID={`vendor-${v.id}`} />
          ))}
          {ing && !ing.vendors.length ? <Body muted>No vendors yet.</Body> : null}
          <Button label="Add a vendor" kind="plain" onPress={() => setVendor('new')} testID="add-vendor" />
        </Card>
      ) : null}

      {tab === 'stock' ? (
        <Card title="Stock" testID="ingredient-stock">
          <Row title="On hand" value={ing ? `${fmtQty(ing.onHand)} ${ing.unit}`.trim() : '—'} />
          {stock?.places.map((p, i) => (
            <Row key={i} title={p.place} detail={p.lot || undefined} value={fmtQty(p.onHand)} />
          ))}
          <Row title="Reorder at" value={stock?.rule ? `${fmtQty(stock.rule.min)} up to ${fmtQty(stock.rule.max)}` : 'No rule'} />
          <Body muted>Count stock from Make, then Stock. Change reorder levels in Odoo or there.</Body>
        </Card>
      ) : null}

      {tab === 'buying' ? (
        <>
          <Card title="Purchase history" testID="ingredient-buying">
            {bought.map((b) => (
              <Row key={b.id} title={`${b.order}${b.vendor ? ` · ${b.vendor}` : ''}`} detail={`${b.date ? niceDay(b.date) : 'No date'} · ${fmtQty(b.qty)} ordered, ${fmtQty(b.received)} received · ${PO_WORDS[b.state] ?? b.state}`} value={owner ? `$${money(b.price)}` : undefined} />
            ))}
            {!bought.length ? <Body muted>No purchase orders for this yet.</Body> : null}
          </Card>
          {owner ? <Button label="Prices paid over time" kind="plain" onPress={() => setHistory(true)} testID="ingredient-history" /> : null}
        </>
      ) : null}

      {tab === 'used' ? (
        <Card title="Used in recipes" testID="ingredient-used">
          {used.map((u, i) => (
            <Row key={`${u.id}-${i}`} title={u.recipe} value={`${fmtQty(u.qty)} ${u.unit}`.trim()} onPress={() => router.push(`/area/production?go=recipe:${u.id}`)} testID={`used-${u.id}`} />
          ))}
          {!used.length ? <Body muted>No recipe uses this yet.</Body> : null}
        </Card>
      ) : null}

      {editing ? (
        <GenericForm
          key="ingredient"
          embedded
          model="product.template"
          recordId={id}
          title="Ingredient"
          noun="Ingredient"
          sections={sections}
          required={['name']}
          onBack={() => {
            load();
            setTab('overview');
          }}
          testID="ingredient-form-full"
        />
      ) : null}
      <Button label="Back to the list" kind="plain" onPress={onBack} />
    </Screen>
  );
}
