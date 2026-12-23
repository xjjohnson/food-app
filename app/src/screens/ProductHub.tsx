import { cash, niceDay } from '../lib/format';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Row, Screen, SectionLabel, Segments } from '../components/ui';
import { keepPhoto } from '../lib/photoFiles';
import { loadProductImage, productImageChange } from '../lib/photos';
import { computeCostFromRecipe } from '../lib/costing';
import { useQueue } from '../lib/useQueue';
import { CameraSheet } from './PhotosCard';
import { ExtraPictures } from './ExtraPictures';
import { fmtQty, qtyWords, type Recipe } from '../lib/production';
import { loadMadeBatches, loadStockInfo, loadSummary, STATE_WORDS, type HubSummary, type MadeBatch, type StockInfo } from '../lib/productHub';
import { PRODUCT_SECTIONS, withoutCosts, type LotRow, type VariantRow } from '../lib/productForm';
import type { Section } from '../lib/odooForm';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { GenericForm } from './GenericForm';
import { CopyToSizes, realSizes, sizeLabel } from './CopyToSizes';
import { useInnerBack } from '../lib/innerBack';
import { DuplicateProduct } from './DuplicateProduct';

type Tab = 'overview' | 'recipes' | 'stock' | 'batches' | 'edit';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'stock', label: 'Stock' },
  { id: 'batches', label: 'Batches' },
];

const money = cash;
const yes = (b: boolean) => (b ? 'Yes' : 'No');

/**
 * One page for one product: Overview, Recipes, Stock, Batches and Edit (every
 * field of Odoo's product form). Reads come from Odoo; every change is made on
 * the Edit tab and goes through the queue. Cost is shown to the owner only.
 */
export function ProductHub({
  templateId,
  variants,
  lots,
  recipes,
  packSection,
  onRecipe,
  onVariant,
  onManage,
  onChanged,
}: {
  templateId: number;
  variants: VariantRow[];
  lots: LotRow[];
  recipes: Recipe[];
  packSection: Section | null;
  onRecipe?: (bomId: number) => void;
  onVariant: (id: number) => void;
  onManage?: () => void;
  onChanged?: () => void;
}) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const owner = roles.owner;
  const [tab, setTab] = useState<Tab>('overview');
  const [sum, setSum] = useState<HubSummary | null>(null);
  const [stock, setStock] = useState<StockInfo | null>(null);
  const [made, setMade] = useState<MadeBatch[]>([]);
  const [error, setError] = useState('');
  const [copying, setCopying] = useState<null | { only?: number }>(null);
  const [duplicating, setDuplicating] = useState(false);
  useInnerBack(copying ? () => setCopying(null) : null);
  const ids = variants.map((v) => v.id).join(',');

  const load = useCallback(() => {
    if (!client || offline) return;
    loadSummary(client, templateId, owner)
      .then(setSum)
      .catch((e) => setError(`Couldn’t read this product from Odoo. ${e instanceof Error ? e.message : String(e)}`));
  }, [client, offline, templateId, owner]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!client || offline || !ids) return;
    const v = ids.split(',').map(Number);
    loadStockInfo(client, v).then(setStock).catch(() => undefined);
    loadMadeBatches(client, v).then(setMade).catch(() => undefined);
  }, [client, offline, ids]);

  // The product's own picture: shown small here; a new one waits on the phone and goes to Odoo through the queue.
  const { save, items } = useQueue();
  const [image, setImage] = useState('');
  const [camera, setCamera] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoWaiting = items.some((i) => i.step?.kind === 'productimage' && (i.step as { templateId: number }).templateId === templateId);
  useEffect(() => {
    if (!client || offline) return;
    loadProductImage(client, templateId).then(setImage).catch(() => undefined);
  }, [client, offline, templateId, photoWaiting]);
  const newPhoto = async (uri: string) => {
    setCamera(false);
    setPhotoError('');
    try {
      await save(productImageChange(templateId, await keepPhoto(uri), sum?.name ?? 'product'));
    } catch (e) {
      setPhotoError(`Couldn’t keep the photo. ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const recipe = recipes[0];
  const [costBusy, setCostBusy] = useState(false);
  const [costMsg, setCostMsg] = useState('');
  const computeCost = async () => {
    setCostBusy(true);
    setCostMsg('');
    try {
      await computeCostFromRecipe(client!, variants.map((v) => v.id));
      load();
      setCostMsg('Cost updated from the recipe.');
    } catch (e) {
      setCostMsg(e instanceof Error && e.message ? e.message : 'Odoo could not work out the cost. Check the recipe has parts with costs.');
    } finally {
      setCostBusy(false);
    }
  };
  const main = recipes.find((r) => r.main);
  const sizes = realSizes(variants);
  // A product with one variant has one plain recipe: no main recipe and Sizes split.
  const single = variants.length === 1;
  const only = single ? (recipes.find((r) => !r.main && r.productId === variants[0]!.id) ?? main) : undefined;
  if (duplicating) return <DuplicateProduct templateId={templateId} name={sum?.name ?? 'Product'} onBack={() => setDuplicating(false)} onDone={() => { setDuplicating(false); onChanged?.(); }} />;
  if (copying && main)
    return <CopyToSizes main={main} variants={variants} recipes={recipes} only={copying.only} onBack={() => setCopying(null)} onDone={() => { setCopying(null); onChanged?.(); }} />;
  return (
    <Screen title={sum?.name ?? 'Product'} subtitle="Product" testID="product-hub">
      <Card testID="hub-header">
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View style={{ width: 96, height: 96, borderRadius: 16, overflow: 'hidden', backgroundColor: '#e3e0e8', alignItems: 'center', justifyContent: 'center' }} testID="hub-photo">
            {image ? <Image source={{ uri: `data:image/png;base64,${image}` }} style={{ width: 96, height: 96 }} resizeMode="cover" /> : <Text style={{ color: '#6b6874', fontSize: 13 }}>No photo</Text>}
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Body>{sum ? `${money(sum.price)} · ${fmtQty(sum.onHand)} ${sum.unit} on hand` : offline ? 'No signal. Details come from Odoo.' : 'Reading from Odoo…'}</Body>
            {photoWaiting ? <Body muted>Photo saved on the phone, waiting for signal.</Body> : null}
            {photoError ? <ErrorText>{photoError}</ErrorText> : null}
            <Button label={image ? 'Change photo' : 'Add photo'} kind="plain" onPress={() => setCamera(true)} testID="hub-photo-change" />
          </View>
        </View>
        {camera ? <CameraSheet onTaken={newPhoto} onClose={() => setCamera(false)} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button label={tab === 'edit' ? 'Done' : 'Edit'} testID="hub-edit" onPress={() => setTab(tab === 'edit' ? 'overview' : 'edit')} />
          </View>
          {recipe ? (
            <View style={{ flex: 1 }}>
              <Button label="Make batch" kind="plain" testID="hub-make" onPress={() => router.push(`/area/production?go=start:${recipe.id}`)} />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button label="Duplicate" kind="plain" testID="hub-duplicate" disabled={!sum} onPress={() => setDuplicating(true)} />
          </View>
        </View>
      </Card>
      {tab === 'overview' ? <ExtraPictures templateId={templateId} name={sum?.name ?? 'product'} /> : null}
      {tab === 'edit' ? null : <Segments options={TABS} value={tab} onChange={setTab} testID="hub-tabs" />}
      {error ? <Body>{error}</Body> : null}

      {tab === 'overview' ? (
        <>
          <Card title="Details" testID="hub-overview">
            <Row title="Category" value={sum?.category || '—'} />
            <Row title="Internal reference" value={sum?.reference || '—'} />
            <Row title="Barcode" value={sum?.barcode || '—'} />
            <Row title="Can be sold" value={sum ? yes(sum.canSell) : '—'} />
            <Row title="Can be bought" value={sum ? yes(sum.canBuy) : '—'} />
            <Row title="Sold in Point of Sale" value={sum ? yes(sum.inPos) : '—'} />
          </Card>
          {variants.length > 1 || onManage ? (
            <Card title="Sizes and variants">
              {variants.length > 1
                ? variants.map((v) => <Row key={v.id} title={v.name} value={`${fmtQty(v.onHand)} in stock`} onPress={() => onVariant(v.id)} testID={`variant-${v.id}`} />)
                : null}
              {onManage ? <Row title="Add or remove sizes and types" detail="Jar size, jar type and each one’s extra price" onPress={onManage} testID="hub-manage-sizes" /> : null}
            </Card>
          ) : null}
          {owner ? (
            <View testID="hub-owner-box">
              <SectionLabel>Owner only</SectionLabel>
              <Card title="Money">
                <Row title="Cost" value={sum?.cost == null ? '—' : money(sum.cost)} />
                <Body muted>Cost is what Odoo has on the product. The app works out no margin.</Body>
                {recipes.length > 0 && !offline ? (
                  <Button label={costBusy ? 'Working…' : 'Compute cost from recipe'} kind="plain" disabled={costBusy} onPress={computeCost} testID="hub-compute-cost" />
                ) : null}
                {costMsg ? <Body muted>{costMsg}</Body> : null}
              </Card>
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'recipes' && single ? (
        <Card title="Recipe" testID="hub-recipes">
          {only ? (
            <Row title={only.name} detail={`Makes ${qtyWords(only.makes, only.unit)} · ${only.lines.length} part${only.lines.length === 1 ? '' : 's'}`} onPress={() => (onRecipe ? onRecipe(only.id) : router.push(`/area/production?go=recipe:${only.id}`))} testID={`hub-recipe-${only.id}`} />
          ) : (
            <>
              <Body muted>No recipe yet.</Body>
              <Row title="Add recipe" detail="Start a new recipe" onPress={() => router.push(`/area/production?go=newrecipe:${variants[0]!.id}:0`)} testID="hub-add-recipe" />
            </>
          )}
        </Card>
      ) : null}
      {tab === 'recipes' && !single ? (
        <>
          <Card title="Main recipe" testID="hub-recipes">
            {main ? (
              <Row title={main.name} detail={`Makes ${qtyWords(main.makes, main.unit)} · ${main.lines.length} part${main.lines.length === 1 ? '' : 's'}`} onPress={() => (onRecipe ? onRecipe(main.id) : router.push(`/area/production?go=recipe:${main.id}`))} testID={`hub-recipe-${main.id}`} />
            ) : (
              <>
                <Body muted>No main recipe yet. It is the one recipe the sizes copy from.</Body>
                <Row title="Add main recipe" detail={recipe ? 'Starts as a copy of a size’s recipe' : 'Start a new recipe'} onPress={() => router.push(`/area/production?go=newmain:${templateId}:${recipe?.id ?? 0}`)} testID="hub-add-main" />
              </>
            )}
          </Card>
          {sizes.length > 1 || (sizes.length === 1 && !main) ? (
            <Card title="Sizes" testID="hub-sizes">
              {sizes.map((v) => {
                const own = recipes.find((r) => !r.main && r.productId === v.id);
                const label = sizeLabel(v.name);
                return own ? (
                  <Row key={v.id} title={label} detail={`Own recipe · makes ${qtyWords(own.makes, own.unit)}`} onPress={() => (onRecipe ? onRecipe(own.id) : router.push(`/area/production?go=recipe:${own.id}`))} testID={`hub-size-${v.id}`} />
                ) : (
                  <Row key={v.id} title={label} detail={main ? 'Uses main recipe. Tap to give it its own copy.' : 'No recipe yet'} onPress={main ? () => setCopying({ only: v.id }) : undefined} testID={`hub-size-${v.id}`} />
                );
              })}
            </Card>
          ) : null}
          {main && sizes.length ? <Button label="Copy main recipe to sizes" onPress={() => setCopying({})} disabled={offline} testID="hub-copy-sizes" /> : null}
        </>
      ) : null}

      {tab === 'stock' ? (
        <Card title="Stock" testID="hub-stock">
          <Row title="On hand" value={sum ? `${fmtQty(sum.onHand)} ${sum.unit}`.trim() : '—'} />
          <Row title="Forecast" value={sum ? `${fmtQty(sum.forecast)} ${sum.unit}`.trim() : '—'} />
          {stock?.places.map((p, i) => (
            <Row key={i} title={p.place} detail={p.lot || undefined} value={`${fmtQty(p.onHand)}${p.reserved ? ` (${fmtQty(p.reserved)} set aside)` : ''}`} />
          ))}
          <Row title="Reorder at" value={stock?.rule ? `${fmtQty(stock.rule.min)} up to ${fmtQty(stock.rule.max)}` : 'No rule'} />
          <Body muted>Count stock or change reorder levels from Make, then Stock.</Body>
        </Card>
      ) : null}

      {tab === 'batches' ? (
        <>
          <Card title="Batches in stock" testID="hub-lots">
            {lots.map((l) => (
              <Row key={l.id} title={l.name} detail={`Expires ${l.expiration || 'not set'}. Off the shelf ${l.removal || 'not set'}.`} testID={`lot-${l.id}`} />
            ))}
            {!lots.length ? <Body muted>No batches yet.</Body> : null}
            {lots.length ? <Body muted>Change a batch from Stock, Find a batch.</Body> : null}
          </Card>
          <Card title="Recently made">
            {made.map((m) => (
              <Row key={m.id} title={m.name} detail={`${STATE_WORDS[m.state] ?? m.state}${m.date ? ` · ${niceDay(m.date)}` : ''}`} value={fmtQty(m.qty)} />
            ))}
            {!made.length ? <Body muted>None yet.</Body> : null}
          </Card>
        </>
      ) : null}

      {tab === 'edit' ? (
        <GenericForm
          key="product"
          embedded
          model="product.template"
          recordId={templateId}
          title="Product"
          noun="Product"
          sections={owner ? (packSection ? [...PRODUCT_SECTIONS, packSection] : PRODUCT_SECTIONS) : withoutCosts(packSection ? [...PRODUCT_SECTIONS, packSection] : PRODUCT_SECTIONS)}
          required={['name']}
          onBack={() => {
            load();
            setTab('overview');
          }}
          testID="product-form"
        />
      ) : null}
    </Screen>
  );
}
