import { OdooError } from '../lib/odoo';
import { CONFLICT_SCREEN } from '../lib/queue';
import { useInnerBack, useLeaveAtBase } from '../lib/innerBack';
import { HistoryBox, TestsPage, VersionBox } from './MakingPages';
import { router } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, InlineField, Menu, MiniButton, Row, Screen, Segments, Sheet, SwitchRow, useUi } from '../components/ui';
import { useBrand } from '../lib/useBrand';
import { IngredientForm } from './IngredientListScreen';
import { ProductForm } from './ProductForm';
import { loadUnits } from '../lib/ingredientList';
import { fmtQty, loadRecipes, Recipe as RecipeRow } from '../lib/production';
import { KitRow, loadKits } from '../lib/recipe';
import { blankRecipe, BomType, copyRecipe, loadRecipe, loadVariants, isPositive, moveLine, newKey, newRecipeChange, productInfo, Recipe, recipeChanges, RecipeLine, recipeProblems, Unit } from '../lib/recipe';
import { ProductRow, searchProducts } from '../lib/stock';
import { useOdoo } from '../lib/useOdoo';
import { useSteady } from '../lib/useSteady';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';
import { Choose } from './IngredientListScreen';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * A small product picker: type, then tap a result. For ingredients (`raw`) it
 * lists raw materials only, with a switch for every product and a button to
 * add an ingredient that isn't there yet.
 */
function ProductPicker({ title, onPick, onBack, markRecipes, raw, templateId }: { title: string; onPick: (p: ProductRow) => void; onBack: () => void; markRecipes?: boolean; raw?: boolean; templateId?: number }) {
  const { client, offline } = useOdoo();
  const [text, setText] = useState('');
  const [found, setFound] = useState<ProductRow[]>([]);
  const [everything, setEverything] = useState(false);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState('');
  useInnerBack(adding ? () => setAdding(false) : null);
  useEffect(() => {
    if (!client || offline) return;
    const t = setTimeout(() => {
      searchProducts(client, text, markRecipes, !!raw && !everything, templateId)
        .then(setFound)
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [client, offline, text, markRecipes, raw, everything, templateId]);
  const some = found.some((p) => p.hasRecipe);

  if (adding)
    return (
      <IngredientForm
        id={null}
        defaultCategory={null}
        onCreated={setCreated}
        onBack={async () => {
          setAdding(false);
          if (!client || !created) return;
          // The new ingredient is picked for the recipe when Odoo has it.
          const hits = await searchProducts(client, created, false, true).catch(() => []);
          const exact = hits.filter((h) => h.name === created);
          if (exact.length === 1) onPick(exact[0]!);
          else setText(created);
        }}
      />
    );

  return (
    <Screen title={title} testID="picker-screen">
      {offline ? <Body muted>No signal. Picking a product needs Odoo.</Body> : <Field label="Find a product" value={text} onChangeText={setText} testID="picker-search" />}
      {raw ? <Button label="Add a new ingredient" kind="plain" onPress={() => setAdding(true)} disabled={offline} testID="picker-add-new" /> : null}
      {raw ? <SwitchRow title="Show all products" detail={everything ? 'Finished products too' : 'Raw materials only'} value={everything} onChange={setEverything} testID="picker-all" /> : null}
      {found.map((p, i) => (
        <View key={p.id}>
          {markRecipes && some && i === 0 && p.hasRecipe ? <Body muted>Already has a recipe</Body> : null}
          {markRecipes && p.hasRecipe === false && (i === 0 || found[i - 1]!.hasRecipe) ? <Body muted>{some ? 'No recipe yet' : 'No recipe yet. Pick what to make.'}</Body> : null}
          <Row title={p.name} detail={markRecipes && p.hasRecipe ? 'Has a recipe' : undefined} onPress={() => onPick(p)} testID={`pick-${p.id}`} />
        </View>
      ))}
      {raw && !found.length && !offline ? <Body muted>No raw materials found. Add a new ingredient, or show all products.</Body> : null}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

/** The "add an ingredient" panel that slides up over the recipe, so the recipe stays where it is. */
function AddSheet({ section, onPick, onNew, onClose }: { section: Section; onPick: (p: ProductRow) => void; onNew: () => void; onClose: () => void }) {
  const { client, offline } = useOdoo();
  const [text, setText] = useState('');
  const [found, setFound] = useState<ProductRow[]>([]);
  const [everything, setEverything] = useState(false);
  const raw = section === 'lines';
  useEffect(() => {
    if (!client || offline) return;
    const t = setTimeout(() => {
      searchProducts(client, text, false, raw && !everything)
        .then(setFound)
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(t);
  }, [client, offline, text, raw, everything]);
  return (
    <Sheet title={raw ? 'Add an ingredient' : 'Add a by-product'} onClose={onClose} testID="add-sheet">
      {offline ? <Body muted>No signal. Picking a product needs Odoo.</Body> : <Field label="Find a product" value={text} onChangeText={setText} testID="picker-search" />}
      {raw ? <Button label="Add a new ingredient" kind="plain" onPress={onNew} disabled={offline} testID="picker-add-new" /> : null}
      {raw ? <SwitchRow title="Show all products" detail={everything ? 'Finished products too' : 'Raw materials only'} value={everything} onChange={setEverything} testID="picker-all" /> : null}
      {found.map((p) => (
        <Row key={p.id} title={p.name} onPress={() => onPick(p)} testID={`pick-${p.id}`} />
      ))}
      {raw && !found.length && !offline ? <Body muted>No raw materials found. Add a new ingredient, or show all products.</Body> : null}
    </Sheet>
  );
}

/** The recipe box, in the same card style as the rest of the app. `openId` opens one recipe straight away. */
export function RecipesScreen({ onBack, openId, newFor }: { onBack: () => void; openId?: number; newFor?: { variantId: number; from: number; templateId?: number } }) {
  return <RecipesInner onBack={onBack} openId={openId} newFor={newFor} />;
}

function RecipesInner({ onBack, openId, newFor }: { onBack: () => void; openId?: number; newFor?: { variantId: number; from: number; templateId?: number } }) {
  const { client, offline } = useOdoo();
  const [list, setList] = useState<RecipeRow[] | null>(null);
  const [open, setOpen] = useState<number | 'new' | 'newkit' | null>(openId ?? null);
  const [product, setProduct] = useState<number | null>(null);
  const [copied, setCopied] = useState<Recipe | null>(null);
  const [view, setView] = useState<'recipes' | 'kits'>('recipes');
  const [tests, setTests] = useState(false);
  const { roles } = useRoles();
  const [kits, setKits] = useState<KitRow[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      setList(await loadRecipes(client));
      setKits(await loadKits(client).catch(() => []));
    } catch (e) {
      setError(`Couldn’t read recipes from Odoo. ${why(e)}`);
    }
  }, [client, offline]);
  useEffect(() => {
    load();
  }, [load]);
  // "Add recipe" from the product page: a new recipe for one size, starting from another size's recipe when there is one.
  useEffect(() => {
    if (!newFor || !client || offline) return;
    (async () => {
      // A main recipe has no size of its own: look the product up through its first size.
      const first = newFor.variantId ? newFor.variantId : (await loadVariants(client, newFor.templateId ?? 0))[0]?.id ?? 0;
      const info = await productInfo(client, first);
      const target = { templateId: info.templateId, templateName: info.templateName, variantId: newFor.variantId, variantName: newFor.variantId ? info.name : '', unitId: info.unit.id, unit: info.unit.name };
      const src = newFor.from ? await loadRecipe(client, newFor.from) : null;
      setCopied(src ? copyRecipe(src, target, src.makes, 1) : { ...blankRecipe(), ...target });
    })().catch((e) => setError(`Couldn’t start the recipe. ${why(e)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, offline]);
  useLeaveAtBase(openId !== undefined || !!newFor, open === null && product === null && !tests && !copied);
  useInnerBack(product !== null ? () => setProduct(null) : tests ? () => setTests(false) : open !== null ? () => { setOpen(null); load(); } : null);

  if (product !== null) return <ProductForm templateId={product} onBack={() => setProduct(null)} onRecipe={() => setProduct(null)} />;
  if (tests) return <TestsPage onBack={() => setTests(false)} />;
  if (copied)
    return <RecipeForm key="copy" id={null} initial={copied} onBack={() => { setCopied(null); setOpen(null); load(); }} />;
  if (open !== null)
    return (
      <RecipeForm
        onCopy={setCopied}
        id={open === 'new' || open === 'newkit' ? null : open}
        kit={open === 'newkit'}
        onProduct={setProduct}
        onBack={() => {
          setOpen(null);
          load();
        }}
      />
    );
  return (
    <Screen title="Recipes" testID="recipes-screen">
      {offline ? <Body muted>No signal. Recipes come from Odoo, so they show when the phone is back online.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Segments<'recipes' | 'kits'> options={[{ id: 'recipes', label: 'Recipes' }, { id: 'kits', label: 'Gift boxes' }]} value={view} onChange={setView} testID="recipes-view" />
      {view === 'kits' ? (
        <>
          <Body muted>A gift box is a kit: selling one uses up its parts, so nothing is stocked ahead.</Body>
          <Button label="New gift box" onPress={() => setOpen('newkit')} disabled={offline} testID="new-kit" />
          {kits?.map((k) => (
            <Row key={k.id} title={k.name} detail={k.parts.join(', ') || 'Empty'} onPress={() => setOpen(k.id)} testID={`kit-edit-${k.id}`} />
          ))}
          {kits && !kits.length ? <Body muted>No gift boxes yet.</Body> : null}
        </>
      ) : (
        <>
      <Button label="New recipe" onPress={() => setOpen('new')} disabled={offline} testID="new-recipe" />
      {roles.owner ? <Button label="Recipe tests" kind="plain" onPress={() => setTests(true)} testID="open-tests" /> : null}
      {list?.map((r) => (
        <Row key={r.id} title={r.name} detail={`Makes ${fmtQty(r.makes)} ${r.unit} · ${r.lines.length} ${r.lines.length === 1 ? "ingredient" : "ingredients"}`.replace('  ', ' ')} onPress={() => setOpen(r.id)} testID={`recipe-edit-${r.id}`} />
      ))}
        </>
      )}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

type Section = 'lines' | 'byproducts';
type Picking = null | { k: 'copyProduct' } | { k: 'product' } | { k: 'variant' } | { k: 'unit' } | { k: 'lineUnit'; section: Section; key: string } | { k: 'add'; section: Section };

function RecipeForm({ id, kit, initial, onCopy, onBack, onProduct }: { id: number | null; kit?: boolean; initial?: Recipe; onCopy?: (r: Recipe) => void; onBack: () => void; onProduct?: (templateId: number) => void }) {
  const { client, offline: noSignal } = useOdoo();
  const { save } = useQueue();
  const [before, setBefore] = useState<Recipe | null>(null);
  const [draft, setDraft] = useState<Recipe>(initial ?? (kit ? { ...blankRecipe(), type: 'phantom' } : blankRecipe()));
  // What is typed stays when signal goes or comes back.
  const offline = useSteady(noSignal, before ? draft !== before : !!draft.templateId);
  const [units, setUnits] = useState<Unit[]>([]);
  const [variants, setVariants] = useState<Unit[]>([]);
  const [picking, setPicking] = useState<Picking>(id || initial ? null : { k: 'product' });
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [versioning, setVersioning] = useState(false);
  const [history, setHistory] = useState(false);
  const [details, setDetails] = useState(false);
  const [adding, setAdding] = useState<Section | null>(null);
  const [newIng, setNewIng] = useState<{ section: Section; created: string } | null>(null);
  const [menu, setMenu] = useState<{ title?: string; items: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean; testID?: string }[] } | null>(null);
  const [copying, setCopying] = useState<{ templateId: number; templateName: string; variantId: number; variantName: string; unitId: number; unit: string } | null>(null);
  const [copyMakes, setCopyMakes] = useState('');
  const [copyScale, setCopyScale] = useState('1');
  const { roles: formRoles } = useRoles();
  const ui = useUi();
  const { colors } = useBrand();
  useInnerBack(newIng ? () => closeNew() : picking && draft.templateId ? () => setPicking(null) : copying && !picking ? () => setCopying(null) : details ? () => setDetails(false) : null);

  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      setUnits(await loadUnits(client));
      if (initial) setVariants(await loadVariants(client, initial.templateId));
      if (id) {
        const r = await loadRecipe(client, id);
        if (r) {
          setBefore(r);
          setDraft(r);
          setVariants(await loadVariants(client, r.templateId));
        }
      }
    } catch (e) {
      setError(`Couldn’t read this recipe. ${why(e)}`);
    }
  }, [client, offline, id]);
  useEffect(() => {
    load();
  }, [load]);

  const addLine = async (section: Section, p: ProductRow) => {
    if (!client) return;
    const info = await productInfo(client, p.id);
    const line: RecipeLine = { key: newKey(), id: null, productId: p.id, name: p.name, qty: '', unitId: info.unit.id, unit: info.unit.name, ...(section === 'byproducts' ? { costShare: '' } : {}) };
    setDraft((d) => ({ ...d, [section]: [...d[section], line] }));
    setAdding(null);
  };
  /** Back from making a brand new ingredient: the new one is picked for the recipe when Odoo has it. */
  const closeNew = async () => {
    const n = newIng;
    setNewIng(null);
    if (!client || !n?.created) return;
    const hits = await searchProducts(client, n.created, false, true).catch(() => []);
    const exact = hits.filter((h) => h.name === n.created);
    if (exact.length === 1) await addLine(n.section, exact[0]!);
    else setAdding(n.section);
  };
  const set = (patch: Partial<Recipe>) => setDraft((d) => ({ ...d, ...patch }));
  const setLine = (section: Section, key: string, patch: Partial<RecipeLine>) => setDraft((d) => ({ ...d, [section]: d[section].map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const changes = before ? recipeChanges(before, draft) : [];
  const problems = recipeProblems(draft);

  if (picking?.k === 'product')
    return (
      <ProductPicker
        title="What does it make?"
        markRecipes
        onBack={() => (draft.templateId ? setPicking(null) : onBack())}
        onPick={async (p) => {
          if (!client) return;
          const info = await productInfo(client, p.id);
          set({ templateId: info.templateId, templateName: info.templateName, variantId: p.id, variantName: info.name, unitId: info.unit.id, unit: info.unit.name });
          setVariants(await loadVariants(client, info.templateId));
          setPicking(null);
        }}
      />
    );
  if (picking?.k === 'copyProduct')
    return (
      <ProductPicker
        title="Which size is the copy for?"
        markRecipes
        templateId={before?.templateId}
        onBack={() => setPicking(null)}
        onPick={async (p) => {
          if (!client) return;
          const info = await productInfo(client, p.id);
          setCopying({ templateId: info.templateId, templateName: info.templateName, variantId: p.id, variantName: info.name, unitId: info.unit.id, unit: info.unit.name });
          setCopyMakes(before?.makes ?? '1');
          setCopyScale('1');
          setPicking(null);
        }}
      />
    );
  if (copying && before) {
    const factor = Number(copyScale.replace(',', '.'));
    const ok = isPositive(copyMakes) && isPositive(copyScale);
    return (
      <Screen title="Copy recipe" testID="copy-recipe">
        <Card>
          <Row title="Copy from" value={before.variantName || before.templateName} />
          <Row title="New size" value={copying.variantName || copying.templateName} onPress={() => setPicking({ k: 'copyProduct' })} testID="copy-target" />
          <Field label={`Makes (was ${before.makes})`} value={copyMakes} onChangeText={setCopyMakes} keyboardType="decimal-pad" testID="copy-makes" />
          <Field label="Scale ingredients by (2 = double)" value={copyScale} onChangeText={setCopyScale} keyboardType="decimal-pad" testID="copy-scale" />
        </Card>
        <Body muted>You can change every amount on the next page.</Body>
        <Button label="Next" disabled={!ok} onPress={() => onCopy?.(copyRecipe(before, copying, copyMakes, factor))} testID="copy-next" />
        <Button label="Back" kind="plain" onPress={() => setCopying(null)} />
      </Screen>
    );
  }
  if (newIng)
    return <IngredientForm id={null} defaultCategory={null} onCreated={(name) => setNewIng((n) => (n ? { ...n, created: name } : n))} onBack={closeNew} />;
  if (picking?.k === 'variant')
    return (
      <Choose
        title="Product variant"
        items={[{ id: 0, name: 'Any variant' }, ...variants]}
        onPick={(v) => {
          set({ variantId: v.id, variantName: v.id ? v.name : '' });
          setPicking(null);
        }}
        onBack={() => setPicking(null)}
      />
    );
  if (picking?.k === 'unit' || picking?.k === 'lineUnit') {
    const target = picking;
    return (
      <Choose
        title="Unit"
        items={units}
        onPick={(u) => {
          if (target.k === 'unit') set({ unitId: u.id, unit: u.name });
          else setLine(target.section, target.key, { unitId: u.id, unit: u.name });
          setPicking(null);
        }}
        onBack={() => setPicking(null)}
      />
    );
  }

  if (history && id) return <HistoryBox recipe={{ id, name: draft.variantName || draft.templateName }} onBack={() => setHistory(false)} />;
  if (versioning && before && id) return <VersionBox recipe={{ id, name: draft.variantName || draft.templateName }} onBack={() => setVersioning(false)} onDone={onBack} />;
  if (id && !before)
    return (
      <Screen title="Recipe" testID="recipe-editor">
        {error ? <ErrorText>{error}</ErrorText> : <Body muted>{offline ? 'No signal, so this recipe can’t be opened yet.' : 'Loading…'}</Body>}
        <Button label="Back" kind="plain" onPress={onBack} />
      </Screen>
    );

  const unitItems = (pick: (u: Unit) => void) => units.map((u) => ({ label: u.name, onPress: () => pick(u), testID: `unit-${u.id}` }));
  const lineCards = (section: Section) =>
    draft[section].map((l, i) => {
      const k = l.id ?? l.key;
      return (
        <View key={l.key} testID={`${section}-${i}`} style={{ borderBottomWidth: 1, borderBottomColor: ui.chip.backgroundColor, paddingVertical: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[ui.body, { flex: 1 }]} numberOfLines={2}>{l.name}</Text>
            <TextInput style={[ui.input, { width: 64, minHeight: 44, paddingHorizontal: 6, textAlign: 'center' }]} value={l.qty} onChangeText={(v) => setLine(section, l.key, { qty: v })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.muted} accessibilityLabel={`Amount of ${l.name}`} testID={`line-qty-${k}`} />
            <MiniButton label={`${l.unit || 'Unit'} ▾`} accessibilityLabel={`Unit of ${l.name}`} onPress={() => setMenu({ title: 'Unit', items: unitItems((u) => setLine(section, l.key, { unitId: u.id, unit: u.name })) })} testID={`line-unit-${k}`} />
            <MiniButton
              label="⋮"
              accessibilityLabel={`More for ${l.name}`}
              testID={`line-menu-${k}`}
              onPress={() =>
                setMenu({
                  title: l.name,
                  items: [
                    ...(section === 'lines'
                      ? [
                          { label: 'Move up', disabled: i === 0, onPress: () => setDraft((d) => ({ ...d, lines: moveLine(d.lines, i, -1) })), testID: `up-${k}` },
                          { label: 'Move down', disabled: i === draft.lines.length - 1, onPress: () => setDraft((d) => ({ ...d, lines: moveLine(d.lines, i, 1) })), testID: `down-${k}` },
                        ]
                      : []),
                    { label: 'Remove', danger: true, onPress: () => setDraft((d) => ({ ...d, [section]: d[section].filter((x) => x.key !== l.key) })), testID: `remove-line-${k}` },
                  ],
                })
              }
            />
          </View>
          {section === 'byproducts' ? <InlineField label="Cost share, %" width={100} value={l.costShare ?? ''} onChangeText={(v) => setLine(section, l.key, { costShare: v })} keyboardType="decimal-pad" testID={`line-share-${k}`} /> : null}
        </View>
      );
    });

  const canSave = !problems.length && !note && (id ? changes.length > 0 : true);
  const doSave = async () => {
    setBusy(true);
    setError('');
    try {
      let queued = false;
      for (const ch of before ? changes : [newRecipeChange(draft)]) if ((await save(ch)).status === 'queued') queued = true;
      setNote(queued ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
      setTimeout(onBack, 1000);
    } catch (e) {
      setError(e instanceof OdooError && e.kind === 'conflict' ? CONFLICT_SCREEN : `Odoo said no: ${why(e)}`);
    } finally {
      setBusy(false);
    }
  };
  const moreItems = [
    ...(id && draft.templateId && onProduct ? [{ label: 'Product page', onPress: () => onProduct(draft.templateId), testID: 'recipe-product-page' }] : []),
    ...(before && changes.length ? [{ label: 'Discard my changes', onPress: () => setDraft(before), testID: 'discard-recipe' }] : []),
    ...(id ? [{ label: 'Recipe history', onPress: () => setHistory(true), testID: 'recipe-history' }] : []),
    ...(id && before && formRoles.owner && !kit ? [{ label: 'Save as new version', onPress: () => setVersioning(true), testID: 'new-version' }] : []),
  ];
  const sheets = (
    <>
      {adding ? <AddSheet section={adding} onPick={(p) => addLine(adding, p)} onNew={() => { setNewIng({ section: adding, created: '' }); setAdding(null); }} onClose={() => setAdding(null)} /> : null}
      {menu ? <Menu title={menu.title} items={menu.items} onClose={() => setMenu(null)} /> : null}
    </>
  );

  if (details)
    return (
      <Screen title="Recipe details" testID="recipe-details">
        <Card>
          <Row title="Product" value={draft.templateName || 'Choose'} onPress={id ? undefined : () => setPicking({ k: 'product' })} testID="recipe-product" />
          {variants.length > 1 || draft.variantId ? <Row title="Variant" value={draft.variantName || 'Any variant'} onPress={() => setPicking({ k: 'variant' })} testID="recipe-variant" /> : null}
          <View style={ui.row}>
            <Text style={[ui.rowTitle, { flex: 1 }]}>Makes</Text>
            <TextInput style={[ui.input, { width: 90, minHeight: 44, textAlign: 'center' }]} value={draft.makes} onChangeText={(v) => set({ makes: v })} keyboardType="decimal-pad" accessibilityLabel="Makes" testID="recipe-makes" />
            <MiniButton label={`${draft.unit || 'Unit'} ▾`} onPress={() => setMenu({ title: 'Unit it makes', items: unitItems((u) => set({ unitId: u.id, unit: u.name })) })} testID="recipe-unit" accessibilityLabel="Unit it makes" />
          </View>
          <View style={ui.row}>
            <Text style={[ui.rowTitle, { flex: 1 }]}>Type</Text>
            <Segments<BomType> options={[{ id: 'normal', label: 'Made here' }, { id: 'phantom', label: 'Kit' }]} value={draft.type} onChange={(t) => set({ type: t })} testID="recipe-type" />
          </View>
          <InlineField label="Reference" value={draft.code} onChangeText={(v) => set({ code: v })} placeholder="Optional" testID="recipe-code" />
        </Card>
        <Button label="Done" onPress={() => setDetails(false)} testID="details-done" />
        {sheets}
      </Screen>
    );

  const summary = [`Makes ${draft.makes || '?'} ${draft.unit}`.trim(), draft.type === 'phantom' ? 'Kit' : 'Made here', draft.code].filter(Boolean).join(' · ');
  return (
    <Screen
      title={draft.variantName || draft.templateName || 'New recipe'}
      testID="recipe-editor"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label={id ? (changes.length ? `Save ${changes.length} change${changes.length > 1 ? 's' : ''}` : 'Nothing changed') : 'Save recipe'} disabled={!canSave} busy={busy} testID="save-recipe" onPress={doSave} />
          </View>
          {moreItems.length ? <MiniButton label="⋯" accessibilityLabel="More" testID="recipe-more" onPress={() => setMenu({ items: moreItems })} /> : null}
        </>
      }
    >
      {id && !kit ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Cook a batch" onPress={() => router.push(`/area/production?go=start:${id}`)} testID="recipe-cook" /></View>
          {onCopy ? <View style={{ flex: 1 }}><Button label="Copy to new size" kind="plain" onPress={() => setPicking({ k: 'copyProduct' })} testID="recipe-copy" /></View> : null}
        </View>
      ) : null}
      <Card>
        <Row title="Recipe details" value="Edit" onPress={() => setDetails(true)} testID="recipe-details" />
        <Body muted>{`${draft.variantName || draft.templateName || 'Choose a product'}\n${summary}`}</Body>
      </Card>
      <Card title="Ingredients">
        {lineCards('lines')}
        {!draft.lines.length ? <Body muted>No ingredients yet.</Body> : null}
        <Button label="+ Add an ingredient" kind="plain" onPress={() => setAdding('lines')} testID="pick-ingredient" />
      </Card>
      <Card title="By-products">
        {lineCards('byproducts')}
        {!draft.byproducts.length ? <Body muted>None.</Body> : null}
        <Button label="+ Add a by-product" kind="plain" onPress={() => setAdding('byproducts')} testID="pick-byproduct" />
      </Card>
      {problems.map((p) => (
        <Body key={p} muted>
          {p}
        </Body>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Body muted>Batches already started keep the amounts they had.</Body>
      {sheets}
    </Screen>
  );
}
