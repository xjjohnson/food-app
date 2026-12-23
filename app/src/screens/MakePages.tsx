import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, Segments, useUi } from '../components/ui';
import { BULK_WORDS, BulkResult, groupByStep, runBulk } from '../lib/batchBulk';
import { useQueue } from '../lib/useQueue';
import type { Palette } from '../lib/palette';
import { batchStep, fmtQty, groupRecipes, loadBatches, loadRecipes, qtyWords, Batch, Recipe, stateLabel } from '../lib/production';
import { groupJars, JarRow, loadExpiring, loadInStock } from '../lib/stock';
import type { OdooClient } from '../lib/odoo';
import { useCachedLoad } from '../lib/useCachedLoad';
import { useOdoo } from '../lib/useOdoo';
import { useStyles } from '../lib/useBrand';

type Stage = 'planned' | 'cooking' | 'ready' | 'done';
const STAGES: { id: Stage; label: string; states: string[] }[] = [
  { id: 'planned', label: 'Planned', states: ['draft', 'confirmed'] },
  { id: 'cooking', label: 'Cooking', states: ['progress'] },
  { id: 'ready', label: 'To finish', states: ['to_close'] },
  { id: 'done', label: 'Finished', states: ['done'] },
];
const stageOf = (state: string): Stage => STAGES.find((s) => s.states.includes(state))?.id ?? 'planned';

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingVertical: 12, alignItems: 'center' },
    statNum: { fontSize: 26, fontWeight: '800', color: c.text },
    statLabel: { fontSize: 14, color: c.muted },
    bcard: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 14, gap: 8 },
    bhead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    btitle: { flex: 1, gap: 2 },
    tag: { borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: c.tint },
    tagText: { fontSize: 13, fontWeight: '800', color: c.text },
    track: { height: 6, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' },
    fill: { height: 6, backgroundColor: c.accent },
    group: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, gap: 4 },
    gtitle: { fontSize: 18, fontWeight: '800', color: c.text },
    gtop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: c.tint },
    chipOff: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: c.line },
    chipText: { fontSize: 14, color: c.text },
    chipTextOff: { color: c.muted },
    pick: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.line, alignItems: 'center', justifyContent: 'center' },
    pickOn: { backgroundColor: c.accent, borderColor: c.accent },
    pickMark: { color: c.card, fontWeight: '800', fontSize: 15 },
    bcardOn: { borderColor: c.accent, borderWidth: 2 },
    bar: { backgroundColor: c.card, borderTopWidth: 1, borderTopColor: c.line, padding: 12, gap: 8 },
    more: { fontSize: 16, fontWeight: '800', color: c.accent, paddingVertical: 10 },
  });

/** Planned, cooking and to-finish counts for the Make home. */
export function MakeStats({ batches, testID }: { batches: Batch[] | null; testID?: string }) {
  const s = useStyles(makeStyles);
  const n = (id: Stage) => (batches ?? []).filter((b) => stageOf(b.state) === id).length;
  return (
    <View style={s.stats} testID={testID}>
      {(['planned', 'cooking', 'ready'] as Stage[]).map((id) => (
        <View key={id} style={s.stat} testID={`${testID}-${id}`}>
          <Text style={s.statNum}>{batches ? n(id) : '–'}</Text>
          <Text style={s.statLabel}>{STAGES.find((x) => x.id === id)!.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Reads a list again each time its page comes back into view (the first read is the page's own). */
function useReloadOnFocus(reload: () => void) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else reload();
    }, [reload]),
  );
}

/** Says when a list is an older copy, or couldn't be read, so an old or missing list never looks like an empty one. */
function LoadNote({ load, what }: { load: { data: unknown; error: unknown }; what: string }) {
  const { offline } = useOdoo();
  if (!offline && !load.error) return null;
  const why = offline ? 'No signal.' : `Couldn’t read the ${what} from Odoo.`;
  return <Body muted>{load.data ? `${why} This is what the phone saw last.` : `${why} The ${what} will show when Odoo can be reached.`}</Body>;
}

async function loadJars(c: OdooClient): Promise<JarRow[]> {
  const [rows, soon] = await Promise.all([loadInStock(c, '', 'made'), loadExpiring(c, 14).catch(() => [])]);
  const days = new Map<string, number>();
  for (const l of soon) if (!days.has(l.product) || l.days < days.get(l.product)!) days.set(l.product, l.days);
  return rows.map((r) => ({ ...r, soon: days.get(r.name) }));
}

/** Batches: stage tabs with counts, a card per batch with how far along it is. Select moves several one step at once. */
export function MakeBatchesScreen() {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const batchesLoad = useCachedLoad<Batch[]>('make/batches', () => loadBatches(client!).then((b) => [...b.open, ...b.done]), [client], { enabled: !!client });
  const { data: batches, reload } = batchesLoad;
  useReloadOnFocus(reload);
  const [stage, setStage] = useState<Stage | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState('');
  const [results, setResults] = useState<BulkResult[]>([]);
  const inStage = (id: Stage) => (batches ?? []).filter((b) => stageOf(b.state) === id);
  // The board opens on the first stage that has a batch.
  const active: Stage = stage ?? STAGES.find((x) => inStage(x.id).length > 0)?.id ?? 'planned';
  const shown = inStage(active);
  const canSelect = active !== 'done' && shown.length > 0;
  const chosen = shown.filter((b) => picked.includes(b.id));
  const groups = groupByStep(chosen);
  const stop = () => {
    setSelecting(false);
    setPicked([]);
    setSure(false);
  };
  const toggle = (id: number) => {
    setSure(false);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  const goStage = (id: Stage) => {
    setStage(id);
    setPicked([]);
    setSure(false);
    if (id === 'done') setSelecting(false);
  };
  const run = async (step: 'confirm' | 'cook' | 'finish', list: Batch[]) => {
    if (!client) return;
    // Finishing writes batch numbers and use-by dates, so it asks once more.
    if (step === 'finish' && !sure) {
      setSure(true);
      return;
    }
    setSure(false);
    setBusy(step);
    setResults([]);
    const r = await runBulk(client, save, step, list);
    setResults(r);
    setPicked((p) => p.filter((id) => r.some((x) => x.id === id && !x.ok)));
    reload();
    setBusy('');
  };
  const failed = results.filter((r) => !r.ok);
  const doneCount = results.filter((r) => r.ok).length;
  const bar = selecting ? (
    <View style={s.bar} testID="batch-bar">
      <Text style={ui.rowTitle}>{chosen.length ? `${chosen.length} selected` : 'Tap batches to select them'}</Text>
      {groups.map((g) => (
        <Button
          key={g.step}
          label={`${sure && g.step === 'finish' ? 'Tap again to finish' : BULK_WORDS[g.step].button} ${g.batches.length} ${g.batches.length === 1 ? 'batch' : 'batches'}`}
          busy={busy === g.step}
          disabled={!!busy || offline}
          onPress={() => run(g.step, g.batches)}
          testID={`bulk-${g.step}`}
        />
      ))}
      {sure ? <Body muted>Each batch gets today’s date and its batch name as the batch number, and a use-by from the product’s shelf life. Change one on its own page afterwards if needed.</Body> : null}
      <Button label="Done selecting" kind="plain" onPress={stop} testID="bulk-done" />
    </View>
  ) : null;
  return (
    <Screen title="Batches" testID="make-batches-screen" footer={bar}>
      <LoadNote load={batchesLoad} what="batches" />
      <Button label="Start a batch" onPress={() => router.push('/area/production?go=start')} testID="make-start-batch" />
      <View testID="make-batches">
        <Segments<Stage> options={STAGES.map((x) => ({ id: x.id, label: `${x.label} (${inStage(x.id).length})` }))} value={active} onChange={goStage} testID="make-stages" />
      </View>
      {canSelect && !offline ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {!selecting ? <Button label="Select" kind="plain" onPress={() => setSelecting(true)} testID="bulk-select" /> : null}
          {selecting ? <Button label={chosen.length === shown.length ? 'Clear all' : `Select all ${shown.length}`} kind="plain" onPress={() => { setSure(false); setPicked(chosen.length === shown.length ? [] : shown.map((b) => b.id)); }} testID="bulk-all" /> : null}
        </View>
      ) : null}
      {doneCount || failed.length ? (
        <Card title="Result" testID="bulk-results">
          {doneCount ? <Body>{`${doneCount} moved forward${results.some((r) => r.queued) ? ' (some saved on the phone, they go to Odoo when signal is back)' : ''}.`}</Body> : null}
          {failed.map((r) => (
            <ErrorText key={r.id}>{`${r.name}: ${r.error}`}</ErrorText>
          ))}
        </Card>
      ) : null}
      {shown.map((b) => {
        const on = picked.includes(b.id);
        return (
          <Pressable
            key={b.id}
            style={[s.bcard, on && s.bcardOn]}
            onPress={() => (selecting ? toggle(b.id) : router.push(`/area/production?go=batch:${b.id}`))}
            onLongPress={() => {
              if (!canSelect || offline) return;
              setSelecting(true);
              if (!picked.includes(b.id)) toggle(b.id);
            }}
            accessibilityRole="button"
            accessibilityState={selecting ? { selected: on } : undefined}
            testID={`make-batch-${b.id}`}
          >
            <View style={s.bhead}>
              {selecting ? (
                <View style={[s.pick, on && s.pickOn]}>
                  <Text style={s.pickMark}>{on ? '✓' : ''}</Text>
                </View>
              ) : null}
              <View style={s.btitle}>
                <Text style={ui.rowTitle}>{`${fmtQty(b.qty)} ${b.product}`}</Text>
                <Text style={ui.muted}>{b.name}</Text>
              </View>
              <View style={s.tag}>
                <Text style={s.tagText}>{stateLabel(b.state)}</Text>
              </View>
            </View>
            <View style={s.track}>
              <View style={[s.fill, { width: `${Math.round(((batchStep(b.state) + (b.state === 'progress' ? 0.5 : 0)) / 3) * 100)}%` }]} />
            </View>
          </Pressable>
        );
      })}
      {batches && !shown.length ? <Body muted>{batches.length ? 'Nothing in this stage.' : 'No batches yet. Tap Start a batch.'}</Body> : null}
    </Screen>
  );
}

/** Recipes: one card per product, its sizes listed inside, so names stop repeating. */
export function MakeRecipesScreen() {
  const { client } = useOdoo();
  const recipesLoad = useCachedLoad<Recipe[]>('make/recipes', () => loadRecipes(client!), [client], { enabled: !!client });
  const recipes = recipesLoad.data;
  const [text, setText] = useState('');
  useReloadOnFocus(recipesLoad.reload);
  const groups = recipes ? groupRecipes(recipes, text) : null;
  return (
    <Screen title="Recipes" testID="make-recipes-screen">
      <>
        <LoadNote load={recipesLoad} what="recipes" />
        {recipes && recipes.length > 8 ? <Field label="Find a recipe" value={text} onChangeText={setText} testID="make-recipe-search" /> : null}
        <View style={{ gap: 12 }} testID="recipe-box">
          {groups?.map((g) => (
            <Card key={g.name} title={g.name}>
              {g.recipes.map(({ recipe: r, size }) => (
                <Row key={r.id} title={size || 'One size'} detail={`Makes ${qtyWords(r.makes, r.unit)} · ${r.lines.length} ${r.lines.length === 1 ? "ingredient" : "ingredients"}`} onPress={() => router.push(`/area/production?go=recipe:${r.id}`)} testID={`make-recipe-${r.id}`} />
              ))}
            </Card>
          ))}
        </View>
        {recipes && !recipes.length ? <Body muted>No recipes yet.</Body> : null}
        {recipes && recipes.length > 0 && groups && !groups.length ? <Body muted>Nothing found.</Body> : null}
        <Button label="New recipe" kind="plain" onPress={() => router.push('/area/production?go=recipes')} testID="make-new-recipe" />
      </>
    </Screen>
  );
}

/** Jars in stock: one card per product, sizes as chips, empty sizes faded, low stock flagged. */
export function MakeJarsScreen() {
  const { client } = useOdoo();
  const s = useStyles(makeStyles);
  const recipesLoad = useCachedLoad<Recipe[]>('make/recipes', () => loadRecipes(client!), [client], { enabled: !!client });
  const jarsLoad = useCachedLoad<JarRow[]>('make/jars-soon', () => loadJars(client!), [client], { enabled: !!client });
  const recipes = recipesLoad.data;
  const jars = jarsLoad.data;
  const reloadRecipes = recipesLoad.reload;
  const reloadJars = jarsLoad.reload;
  useReloadOnFocus(useCallback(() => { reloadRecipes(); reloadJars(); }, [reloadRecipes, reloadJars]));
  const [showEmpty, setShowEmpty] = useState(false);
  const [text, setText] = useState('');
  // Ingredients are not jars: leave out anything a recipe uses as an ingredient.
  // A jar that is also made here (for example one that goes into a gift pack) still counts as a jar.
  const madeIds = new Set((recipes ?? []).map((r) => r.productId));
  const ingredientIds = new Set((recipes ?? []).flatMap((r) => r.lines.map((l) => l.productId)).filter((id) => !madeIds.has(id)));
  const shown = jars ? groupJars(jars, { ingredientIds, showEmpty, text }) : null;
  return (
    <Screen title="Jars in stock" testID="make-jars-screen">
      <LoadNote load={jarsLoad} what="stock" />
      {jars && jars.length > 8 ? <Field label="Find a jar" value={text} onChangeText={setText} testID="make-jar-search" /> : null}
      <View style={{ gap: 12 }} testID="make-jars">
        {shown?.map((g) => (
          <View key={g.key} style={s.group} testID={`make-jar-${g.sizes[0]?.id}`}>
            <View style={s.gtop}>
              <Text style={[s.gtitle, { flex: 1 }]}>{g.name}</Text>
              <View style={s.chip}>
                <Text style={s.chipText}>{`${fmtQty(g.total)} in stock`}</Text>
              </View>
            </View>
            <View style={s.chips}>
              {g.sizes.map((x) => (
                <View key={x.id} style={[s.chip, x.onHand <= 0 && s.chipOff]}>
                  <Text style={[s.chipText, x.onHand <= 0 && s.chipTextOff]}>{`${x.size || 'each'}: ${fmtQty(x.onHand)}`}</Text>
                </View>
              ))}
            </View>
            {g.soon !== undefined ? <Text style={s.chipText}>{g.soon < 0 ? 'Use-by date has passed' : `Use-by in ${g.soon} days`}</Text> : null}
            <Pressable onPress={() => router.push('/area/production?go=start')} accessibilityRole="button" testID={`make-more-${g.sizes[0]?.id}`}>
              <Text style={s.more}>Make more ›</Text>
            </Pressable>
          </View>
        ))}
      </View>
      {jars && !shown?.length ? <Body muted>{jars.length ? 'Nothing in stock. Turn on Show out of stock to see everything.' : 'Nothing counted yet. Finish a batch or count stock.'}</Body> : null}
      {jars?.length ? <Button label={showEmpty ? 'Hide out of stock' : 'Show out of stock'} kind="plain" onPress={() => setShowEmpty(!showEmpty)} testID="make-jar-empty" /> : null}
      <Row title="Count, throw out, find a batch" detail="Counts, expiring soon, waste, batch lookup" onPress={() => router.push('/area/stock')} testID="area-stock" />
    </Screen>
  );
}
