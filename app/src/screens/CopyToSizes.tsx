import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SwitchRow } from '../components/ui';
import { searchProducts, type ProductRow } from '../lib/stock';
import { useInnerBack } from '../lib/innerBack';
import type { Recipe as RecipeRow } from '../lib/production';
import type { VariantRow } from '../lib/productForm';
import { copyRecipe, isJarPart, isPositive, loadRecipe, newRecipeChange, productInfo, productUnit, type Recipe } from '../lib/recipe';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

/** "Pumpkin-Ginger Butter (4 oz, Quilted)" becomes "4 oz, Quilted". */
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
    searchProducts(client, text).then(setFound).catch(() => setFound([]));
  }, [swapping, text, client, offline]);
  const hasOwn = (id: number) => recipes.some((r) => !r.main && r.productId === id);

  useEffect(() => {
    if (!client || offline) return;
    loadRecipe(client, main.id)
      .then((r) => {
        setSrc(r);
        const start: Record<number, Pick> = {};
        for (const v of variants) start[v.id] = { on: only ? v.id === only : !hasOwn(v.id), makes: r?.makes ?? '1', scale: '1', swaps: {} };
        setPicks(start);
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
        for (const [k, prod] of Object.entries(p.swaps)) {
          const u = await productUnit(client, prod.id);
          parts[k] = { productId: prod.id, name: prod.name, unitId: u.id, unit: u.name };
        }
        await save(newRecipeChange(copyRecipe(src, target, p.makes, Number(p.scale.replace(',', '.')), parts)));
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
                {p.on
                  ? src.lines.filter(isJarPart).map((l) => (
                      <Row key={l.key} title={l.name} detail={p.swaps[l.key] ? `Use ${p.swaps[l.key]!.name}` : 'Same part. Tap to pick this size’s jar or lid.'} onPress={() => setSwapping({ size: v.id, key: l.key })} testID={`copy-part-${v.id}-${l.key}`} />
                    ))
                  : null}
              </Card>
            );
          })
        : offline ? null : <Text>Reading from Odoo…</Text>}
      <Body muted>Jars and lids are not scaled: one per jar made. Tap one to pick that size’s jar or lid.</Body>
      <Button label={chosen.length ? `Create ${chosen.length} recipe${chosen.length === 1 ? '' : 's'}` : 'Tick a size'} disabled={!ok || offline} busy={busy} onPress={go} testID="copy-create" />
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
