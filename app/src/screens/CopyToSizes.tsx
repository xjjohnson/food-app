import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SwitchRow } from '../components/ui';
import { searchProducts, type ProductRow } from '../lib/stock';
import { useInnerBack } from '../lib/innerBack';
import type { Recipe as RecipeRow } from '../lib/production';
import type { VariantRow } from '../lib/productForm';
import { copyRecipe, isJarPart, isPositive, loadRecipe, newKey, newRecipeChange, productInfo, productUnit, type Recipe } from '../lib/recipe';
import { m2oId, type OdooClient, orKeep } from '../lib/odoo';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

/** "Pumpkin-Ginger Butter (4 oz, Quilted)" becomes "4 oz, Quilted". */
/** The size words as a set: "4 oz, Quilted" and "Mason Jar (Quilted, 4 oz)" both give {4 oz, quilted}. */
const sizeWords = (t: string) => t.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).sort().join('|');

/** The jar product made for a size: its name ends with the same size words, in any order. */
export const matchJar = (label: string, jars: ProductRow[]): ProductRow | undefined => jars.find((j) => /\bjar\b/i.test(j.name) && sizeWords(sizeLabel(j.name)) === sizeWords(label));

/**
 * The jars Odoo has to put in a recipe: things the kitchen buys (not for sale) whose name says jar, and
 * nothing a recipe makes. So "Bruschetta in a Jar" is never taken for a jar.
 */
export async function loadJars(c: { call: OdooClient['call'] }): Promise<ProductRow[]> {
  const fields = (await c.call('product.product', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
  const domain: unknown[] = [['name', 'ilike', 'jar']];
  if ('purchase_ok' in fields) domain.push(['purchase_ok', '=', true]);
  if ('sale_ok' in fields) domain.push(['sale_ok', '=', false]);
  const rows = (await c.call('product.product', 'search_read', [domain], { fields: ['display_name', 'name', 'product_tmpl_id'], order: 'name asc, id asc', limit: 100 })) as Record<string, unknown>[];
  const made = (await c.call('mrp.bom', 'search_read', [[]], { fields: ['product_tmpl_id'] })) as Record<string, unknown>[];
  const madeIds = new Set(made.map((b) => m2oId(b.product_tmpl_id)));
  return rows.filter((r) => !madeIds.has(m2oId(r.product_tmpl_id))).map((r) => ({ id: r.id as number, name: String(r.display_name || r.name) }));
}

/** Key for the jar when the main recipe has no jar line to swap: the copy adds one. */
export const JAR_KEY = '__jar';

export const sizeLabel = (name: string) => name.match(/\(([^()]*)\)\s*$/)?.[1] ?? name;

/** The real sizes: with sizes like "(4 oz, Ball)", a plain-product-name variant is the main recipe's job, not a size. */
export const realSizes = (variants: VariantRow[]) => {
  const sized = variants.filter((v) => /\)\s*$/.test(v.name));
  return sized.length ? sized : variants;
};

interface Pick {
  on: boolean;
  makes: string;
  scale: string;
  /** Jar or lid lines (by line key) swapped for another part on this size. */
  swaps: Record<string, ProductRow>;
}

/**
 * Copy a product's main recipe onto its sizes. Only what differs per size is
 * asked: how many jars it makes and how much to scale the amounts. The rest is
 * copied as is. Each ticked size becomes a new Odoo recipe through the queue;
 * the main recipe and any recipe a size already has are left alone.
 */
export function CopyToSizes({ main, variants: all, recipes, only, onBack, onDone }: { main: RecipeRow; variants: VariantRow[]; recipes: RecipeRow[]; only?: number; onBack: () => void; onDone: () => void }) {
  const variants = realSizes(all);
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [src, setSrc] = useState<Recipe | null>(null);
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [swapping, setSwapping] = useState<null | { size: number; key: string }>(null);
  const [text, setText] = useState('');
  const [found, setFound] = useState<ProductRow[]>([]);
  useInnerBack(swapping ? () => setSwapping(null) : onBack);
  useEffect(() => {
    if (!swapping || !client || offline) return;
    searchProducts(client, text).then(setFound).catch((e) => setFound(orKeep(e, [])));
  }, [swapping, text, client, offline]);
  const hasOwn = (id: number) => recipes.some((r) => !r.main && r.productId === id);

  useEffect(() => {
    if (!client || offline) return;
    loadRecipe(client, main.id)
      .then((r) => {
        setSrc(r);
        const start: Record<number, Pick> = {};
        for (const v of variants) start[v.id] = { on: only ? v.id === only : !hasOwn(v.id), makes: r?.makes ?? '1', scale: '1', swaps: {} };
        const jarLine = r?.lines.find((l) => /\bjar\b/i.test(l.name));
        setPicks(start);
        // Each size picks the jar that matches it (same size and shape); the person can change it.
        loadJars(client)
          .then((jars) => {
            for (const v of variants) {
              const j = matchJar(sizeLabel(v.name), jars);
              if (j) start[v.id] = { ...start[v.id]!, swaps: { [jarLine ? jarLine.key : JAR_KEY]: j } };
            }
            setPicks({ ...start });
          })
          .catch(() => undefined);
      })
      .catch((e) => setError(`Couldn’t read the main recipe from Odoo. ${e instanceof Error ? e.message : String(e)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, offline, main.id]);

  const set = (id: number, p: Partial<Pick>) => setPicks((cur) => ({ ...cur, [id]: { ...cur[id]!, ...p } }));
  const chosen = variants.filter((v) => picks[v.id]?.on);
  const ok = chosen.length > 0 && chosen.every((v) => isPositive(picks[v.id]!.makes) && isPositive(picks[v.id]!.scale));

  const go = async () => {
    if (!client || !src) return;
    setBusy(true);
    setError('');
    try {
      for (const v of chosen) {
        const info = await productInfo(client, v.id);
        const target = { templateId: info.templateId, templateName: info.templateName, variantId: v.id, variantName: info.name, unitId: info.unit.id, unit: info.unit.name };
        const p = picks[v.id]!;
        const parts: Record<string, { productId: number; name: string; unitId: number; unit: string } | null> = {};
        for (const l of src.lines) if (isJarPart(l)) parts[l.key] = null;
        let added: { productId: number; name: string; unitId: number; unit: string } | null = null;
        for (const [k, prod] of Object.entries(p.swaps)) {
          const u = await productUnit(client, prod.id);
          const part = { productId: prod.id, name: prod.name, unitId: u.id, unit: u.name };
          if (k === JAR_KEY) added = part;
          else parts[k] = part;
        }
        const copy = copyRecipe(src, target, p.makes, Number(p.scale.replace(',', '.')), parts);
        // No jar line on the main recipe: add this size's jar, one per jar made.
        if (added) copy.lines.push({ key: newKey(), id: null, qty: p.makes, ...added });
        await save(newRecipeChange(copy));
      }
      onDone();
    } catch (e) {
      setError(`Couldn’t save. ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };

  if (swapping)
    return (
      <Screen title="Pick the jar or lid" testID="copy-swap">
        <Field label="Search" value={text} onChangeText={setText} testID="copy-swap-search" />
        {swapping.key === JAR_KEY && picks[swapping.size]?.swaps[JAR_KEY] ? <Button label="No jar" kind="plain" onPress={() => { const { [JAR_KEY]: _x, ...rest } = picks[swapping.size]!.swaps; set(swapping.size, { swaps: rest }); setSwapping(null); }} testID="copy-swap-none" /> : null}
        {found.map((f) => (
          <Row key={f.id} title={f.name} onPress={() => { set(swapping.size, { swaps: { ...picks[swapping.size]!.swaps, [swapping.key]: f } }); setSwapping(null); setText(''); }} testID={`copy-swap-${f.id}`} />
        ))}
        <Button label="Back" kind="plain" onPress={() => setSwapping(null)} />
      </Screen>
    );
  return (
    <Screen title="Copy to sizes" subtitle={main.name} testID="copy-to-sizes">
      {offline ? <Body muted>No signal. Recipes come from Odoo, so copying needs signal.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Body muted>{`Copying the main recipe (makes ${main.makes} ${main.unit}). Only the amount made, the scale and the jar or lid change. Everything else is copied as is.`}</Body>
      {src
        ? variants.map((v) => {
            const p = picks[v.id];
            if (!p) return null;
            return (
              <Card key={v.id} testID={`copy-size-${v.id}`}>
                <SwitchRow title={sizeLabel(v.name)} detail={hasOwn(v.id) ? 'Already has its own recipe. A copy adds another.' : undefined} value={p.on} onChange={(on) => set(v.id, { on })} testID={`copy-on-${v.id}`} />
                {p.on ? (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Field label="Makes" value={p.makes} onChangeText={(t) => set(v.id, { makes: t })} keyboardType="decimal-pad" testID={`copy-makes-${v.id}`} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Field label="Scale ×" value={p.scale} onChangeText={(t) => set(v.id, { scale: t })} keyboardType="decimal-pad" testID={`copy-scale-${v.id}`} />
                    </View>
                  </View>
                ) : null}
                {p.on && !src.lines.some((l) => /\bjar\b/i.test(l.name)) ? (
                  <Row title="Jar" detail={p.swaps[JAR_KEY] ? p.swaps[JAR_KEY]!.name : 'None picked. Tap to pick this size’s jar.'} onPress={() => setSwapping({ size: v.id, key: JAR_KEY })} testID={`copy-jar-${v.id}`} />
                ) : null}
                {p.on
                  ? src.lines.filter(isJarPart).map((l) => (
                      <Row key={l.key} title={l.name} detail={p.swaps[l.key] ? `Use ${p.swaps[l.key]!.name}` : 'Same part. Tap to pick this size’s jar or lid.'} onPress={() => setSwapping({ size: v.id, key: l.key })} testID={`copy-part-${v.id}-${l.key}`} />
                    ))
                  : null}
              </Card>
            );
          })
        : offline ? null : <Text>Reading from Odoo…</Text>}
      <Body muted>Each size picks the jar that matches it. Jars and lids are not scaled: one per jar made. Tap one to change it.</Body>
      <Button label={chosen.length ? `Create ${chosen.length} recipe${chosen.length === 1 ? '' : 's'}` : 'Tick a size'} disabled={!ok || offline} busy={busy} onPress={go} testID="copy-create" />
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
