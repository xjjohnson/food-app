import { cash, niceDay } from '../lib/format';
import { orKeep } from '../lib/odoo';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, Row, Screen, SectionLabel, Segments } from '../components/ui';
import { fmtQty, qtyWords, type Recipe } from '../lib/production';
import { loadSizeSummary, loadSizeValues, loadStockInfo, loadMadeBatches, STATE_WORDS, type MadeBatch, type SizeSummary, type StockInfo } from '../lib/productHub';
import { VARIANT_SECTIONS, type LotRow } from '../lib/productForm';
import { loadMoveHistory, type MoveHistoryRow } from '../lib/stock';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { GenericForm } from './GenericForm';
import { HistoryCard } from './HistoryCard';

type Tab = 'overview' | 'stock' | 'batches' | 'recipe' | 'history' | 'edit';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'stock', label: 'Stock' },
  { id: 'batches', label: 'Batches' },
  { id: 'recipe', label: 'Recipe' },
  { id: 'history', label: 'History' },
];

const money = cash;

/**
 * One page for one size of a product (an Odoo product.product): Overview,
 * Stock, Batches, Recipe and History, and Edit for the full form. Cost shows
 * to the owner only. Jar size and type are read only here: changing them adds
 * or removes sizes, which is done on the product.
 */
export function VariantHub({ variantId, productName, lots, recipes, onChanged }: { variantId: number; productName: string; lots: LotRow[]; recipes: Recipe[]; onChanged: () => void }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const owner = roles.owner;
  const [tab, setTab] = useState<Tab>('overview');
  const [sum, setSum] = useState<SizeSummary | null>(null);
  const [values, setValues] = useState<string[]>([]);
  const [stock, setStock] = useState<StockInfo | null>(null);
  const [made, setMade] = useState<MadeBatch[]>([]);
  const [history, setHistory] = useState<MoveHistoryRow[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!client || offline) return;
    loadSizeSummary(client, variantId, owner)
      .then(setSum)
      .catch((e) => setError(`Couldn’t read this size from Odoo. ${e instanceof Error ? e.message : String(e)}`));
  }, [client, offline, variantId, owner]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!client || offline) return;
    loadSizeValues(client, variantId).then(setValues);
    loadStockInfo(client, [variantId]).then(setStock).catch(() => undefined);
    loadMadeBatches(client, [variantId]).then(setMade).catch(() => undefined);
    loadMoveHistory(client, variantId).then(setHistory).catch((e) => setHistory(orKeep(e, [])));
  }, [client, offline, variantId]);

  const mine = recipes.filter((r) => r.productId === variantId);
  const own = mine[0];
  const sibling = recipes.find((r) => r.productId !== variantId);
  const addRecipe = () => router.push(`/area/production?go=newrecipe:${variantId}:${sibling?.id ?? 0}`);
  const myLots = lots.filter((l) => l.productId === variantId);
  const editing = tab === 'edit';
  return (
    <Screen title={sum?.name ?? productName} subtitle={`Size of ${productName}`} testID="variant-hub">
      <Card testID="variant-header">
        <Body>{sum ? `${fmtQty(sum.onHand)} in stock · ${money(sum.price)}${values.length ? ` · ${values.join(' · ')}` : ''}` : offline ? 'No signal. Details come from Odoo.' : 'Reading from Odoo…'}</Body>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button label={editing ? 'Done' : 'Edit'} testID="variant-edit" onPress={() => setTab(editing ? 'overview' : 'edit')} />
          </View>
          <View style={{ flex: 1 }}>
            {own ? (
              <Button label="Make batch" kind="plain" testID="variant-make" onPress={() => router.push(`/area/production?go=start:${own.id}`)} />
            ) : (
              <Button label="Add recipe" kind="plain" testID="variant-add-recipe-top" onPress={addRecipe} />
            )}
          </View>
        </View>
      </Card>
      {editing ? null : <Segments options={TABS} value={tab} onChange={setTab} testID="variant-tabs" />}
      {error ? <Body>{error}</Body> : null}

      {tab === 'overview' ? (
        <>
          <Card title="Details" testID="variant-overview">
            {values.map((v) => (
              <Row key={v} title={v} />
            ))}
            <Row title="Internal reference" value={sum?.reference || '—'} />
            <Row title="Barcode" value={sum?.barcode || '—'} />
            <Row title="Weight" value={sum ? String(sum.weight) : '—'} />
            <Row title="Volume" value={sum ? String(sum.volume) : '—'} />
            <Row title="In use" value={sum ? (sum.active ? 'Yes' : 'No (archived)') : '—'} />
            <Body muted>Jar size and type are changed on the product, because that adds or removes sizes.</Body>
          </Card>
          <Card title="Recipe">
            {own ? <Row title={own.name} detail={`Makes ${qtyWords(own.makes, own.unit)}`} onPress={() => router.push(`/area/production?go=recipe:${own.id}`)} testID="variant-recipe-link" /> : <Body muted>No recipe for this size yet.</Body>}
          </Card>
          {owner ? (
            <View testID="variant-owner-box">
              <SectionLabel>Owner only</SectionLabel>
              <Card title="Money">
                <Row title="Cost" value={sum?.cost == null ? '—' : money(sum.cost)} />
                <Row title="Price" value={sum ? money(sum.price) : '—'} />
              </Card>
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'stock' ? (
        <Card title="Stock" testID="variant-stock">
          <Row title="On hand" value={sum ? fmtQty(sum.onHand) : '—'} />
          <Row title="Forecast" value={sum ? fmtQty(sum.forecast) : '—'} />
          {stock?.places.map((p, i) => (
            <Row key={i} title={p.place} detail={p.lot || undefined} value={`${fmtQty(p.onHand)}${p.reserved ? ` (${fmtQty(p.reserved)} set aside)` : ''}`} />
          ))}
          <Row title="Reorder at" value={stock?.rule ? `${fmtQty(stock.rule.min)} up to ${fmtQty(stock.rule.max)}` : 'No rule'} />
        </Card>
      ) : null}

      {tab === 'batches' ? (
        <>
          <Card title="Batches in stock" testID="variant-lots">
            {myLots.map((l) => (
              <Row key={l.id} title={l.name} detail={`Expires ${l.expiration || 'not set'}. Off the shelf ${l.removal || 'not set'}.`} />
            ))}
            {!myLots.length ? <Body muted>No batches yet.</Body> : null}
          </Card>
          <Card title="Recently made">
            {made.map((m) => (
              <Row key={m.id} title={m.name} detail={`${STATE_WORDS[m.state] ?? m.state}${m.date ? ` · ${niceDay(m.date)}` : ''}`} value={fmtQty(m.qty)} />
            ))}
            {!made.length ? <Body muted>None yet.</Body> : null}
          </Card>
        </>
      ) : null}

      {tab === 'recipe' ? (
        <Card title="Recipe" testID="variant-recipe">
          {mine.map((r) => (
            <Row key={r.id} title={r.name} detail={`Makes ${qtyWords(r.makes, r.unit)} · ${r.lines.length} part${r.lines.length === 1 ? '' : 's'}`} onPress={() => router.push(`/area/production?go=recipe:${r.id}`)} testID={`variant-recipe-${r.id}`} />
          ))}
          {!mine.length ? <Body muted>No recipe for this size yet.</Body> : null}
          {!mine.length ? <Row title="Add recipe for this size" detail={sibling ? 'Starts as a copy of another size’s recipe; change the amounts' : 'Start a new recipe'} onPress={addRecipe} testID="variant-add-recipe" /> : null}
        </Card>
      ) : null}

      {tab === 'history' ? (
        <>
          <Card title="Stock history (newest first)" testID="variant-history">
            {(history ?? []).map((h) => (
              <Row key={h.id} title={h.what} detail={`${niceDay(h.date)}${h.ref ? ` · ${h.ref}` : ''}`} value={`${h.qty > 0 ? '+' : ''}${fmtQty(h.qty)}`} />
            ))}
            {history && !history.length ? <Body muted>Nothing has moved yet.</Body> : null}
            {!history ? <Body muted>{offline ? 'Needs a signal.' : 'Loading…'}</Body> : null}
          </Card>
          <HistoryCard model="product.product" id={variantId} />
        </>
      ) : null}

      {editing ? (
        <GenericForm
          key="variant"
          embedded
          model="product.product"
          recordId={variantId}
          title="Size"
          noun="Variant"
          sections={VARIANT_SECTIONS}
          uniqueField="default_code"
          onBack={() => {
            load();
            onChanged();
            setTab('overview');
          }}
          testID="variant-form"
        />
      ) : null}
    </Screen>
  );
}
