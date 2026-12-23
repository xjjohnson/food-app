import { cash } from '../lib/format';
import { orKeep } from '../lib/odoo';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, Segments, Sheet, useUi } from '../components/ui';
import { addLineWith, addValues, clearTemplateCode, codeChangesAfterAdd, readCodePlan, restoreTemplateCode, hasOwnPrice, loadAttributes, loadAttributeValues, loadAttributeLines, newAttribute, removeLine, removeValue, sameName, setExtraPrice, sizeCount, type AttrLine, type AttrValue, type Named } from '../lib/attributes';
import { useInnerBack } from '../lib/innerBack';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

type Mode = { kind: 'addLine' } | { kind: 'removeLine'; line: AttrLine } | null;
type Sheeted = { kind: 'value'; line: AttrLine; value: AttrValue } | { kind: 'addValue'; line: AttrLine } | null;

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = (n: number) => `${n < 0 ? '' : '+'}${cash(n)}`;

/** A value as a tappable chip. A product's own price shows outlined with a pencil. */
function ValueChip({ label, onPress, own, testID }: { label: string; onPress: () => void; own?: boolean; testID?: string }) {
  const s = useUi();
  const accent = (s.segOn as { backgroundColor?: string }).backgroundColor;
  return (
    <Pressable onPress={onPress} style={[s.chip, { minHeight: 40, justifyContent: 'center' }, own && { borderWidth: 2, borderColor: accent }]} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <Text style={s.chipText}>{label}</Text>
    </Pressable>
  );
}

/**
 * Pick values for one option: search, tick ones Odoo already has, or type a new
 * one. Used when adding to an option and when adding a whole new option.
 */
function ValuePicker({ known, taken, ticked, setTicked, fresh, setFresh, noun }: { known: Named[]; taken: number[]; ticked: number[]; setTicked: (v: number[]) => void; fresh: string[]; setFresh: (v: string[]) => void; noun: string }) {
  const [text, setText] = useState('');
  const typed = text.trim();
  const unused = known.filter((k) => !taken.includes(k.id));
  const shown = unused.filter((k) => !typed || k.name.toLowerCase().includes(typed.toLowerCase()));
  const dupe = !!typed && (known.some((k) => sameName(k.name, typed)) || fresh.some((f) => sameName(f, typed)));
  return (
    <>
      <Field label={`Search or type a new ${noun}`} value={text} onChangeText={setText} testID="attr-search" />
      <View testID="attr-pick-list">
        {shown.map((k) => {
          const on = ticked.includes(k.id);
          return <Row key={k.id} title={k.name} value={on ? '✓' : 'In Odoo'} onPress={() => setTicked(on ? ticked.filter((x) => x !== k.id) : [...ticked, k.id])} testID={`attr-known-${k.id}`} />;
        })}
        {fresh.map((f) => (
          <Row key={f} title={f} value="✓ New" onPress={() => setFresh(fresh.filter((x) => x !== f))} testID={`attr-fresh-${f}`} />
        ))}
        {!shown.length && !fresh.length && !typed ? <Body muted>Nothing else in Odoo yet. Type a new one.</Body> : null}
      </View>
      {typed && !dupe ? (
        <Row
          title={`Make “${typed}” new`}
          onPress={() => {
            setFresh([...fresh, typed]);
            setText('');
          }}
          testID="attr-make-new"
        />
      ) : null}
      {dupe ? <Body muted>That one is already there. Tick it above.</Body> : null}
    </>
  );
}

/**
 * Sizes and types of one product, like Odoo's Attributes & Variants tab: each
 * option (Can Size, Jar type, or any other) is a card of value chips with the
 * extra price on the chip. Odoo itself makes and archives the sizes when these
 * change. The default price of a value is set once in Management > Options.
 */
export function AttributesScreen({ templateId, productName, onBack, onChanged }: { templateId: number; productName: string; onBack: () => void; onChanged: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [lines, setLines] = useState<AttrLine[] | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [sheet, setSheet] = useState<Sheeted>(null);
  const [attrs, setAttrs] = useState<Named[]>([]);
  const [known, setKnown] = useState<Named[]>([]);
  const [ticked, setTicked] = useState<number[]>([]);
  const [fresh, setFresh] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [extra, setExtra] = useState('0');
  const [ownPrice, setOwnPrice] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Named | null>(null);
  useInnerBack(mode ? () => (picked ? setPicked(null) : setMode(null)) : null);

  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      setLines(await loadAttributeLines(client, templateId));
    } catch (e) {
      setError(`Couldn’t read the sizes from Odoo. ${why(e)}`);
    }
  }, [client, offline, templateId]);
  useEffect(() => {
    load();
  }, [load]);

  const attributeId = sheet?.kind === 'addValue' ? sheet.line.attributeId : mode?.kind === 'addLine' && picked ? picked.id : 0;
  useEffect(() => {
    if (!client || offline) return;
    if (mode?.kind === 'addLine' && !picked) loadAttributes(client).then(setAttrs).catch((e) => setAttrs(orKeep(e, [])));
    if (attributeId) loadAttributeValues(client, attributeId).then(setKnown).catch((e) => setKnown(orKeep(e, [])));
  }, [client, offline, mode, picked, attributeId]);

  const clear = () => {
    setError('');
    setText('');
    setTicked([]);
    setFresh([]);
    setKnown([]);
    setPicked(null);
  };
  const openMode = (m: Mode) => {
    clear();
    setMode(m);
  };
  const openSheet = (s: Sheeted) => {
    clear();
    if (s?.kind === 'value') {
      setExtra(String(s.value.extra));
      setOwnPrice(hasOwnPrice(s.value));
    }
    setSheet(s);
  };

  const run = async (change: Parameters<typeof save>[0]) => {
    setError('');
    setBusy(true);
    try {
      const r = await save(change);
      setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
      await load();
      onChanged();
      setMode(null);
      setSheet(null);
      return r;
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  /** Adding a size: the product's code is moved onto the sizes first, so each size has its own code. */
  const runAdd = async (change: Parameters<typeof save>[0]) => {
    if (!client || offline) return run(change);
    let plan = null as Awaited<ReturnType<typeof readCodePlan>>;
    try {
      plan = await readCodePlan(client, templateId);
      if (plan) await save(clearTemplateCode(templateId, productName));
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
      return null;
    }
    const r = await run(change);
    if (!plan) return r;
    try {
      if (!r) await save(restoreTemplateCode(templateId, productName, plan.base));
      else if (r.status !== 'queued') for (const ch of await codeChangesAfterAdd(client, templateId, plan, productName)) await save(ch);
      if (r) {
        onChanged();
        await load();
      }
    } catch (e) {
      setError(`Added, but the codes need a look: ${why(e)}`);
    }
    return r;
  };

  const chosen = (list: Named[]) => list.filter((k) => ticked.includes(k.id));

  const makeAttribute = async () => {
    const typed = text.trim();
    if (offline) {
      setError('Making a new kind of option needs a signal.');
      return;
    }
    setBusy(true);
    try {
      const r = await save(newAttribute(typed));
      if (r.status !== 'saved' || typeof r.result !== 'number') {
        setError('Making a new kind of option needs a signal.');
        return;
      }
      setPicked({ id: r.result, name: typed });
      setText('');
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
    } finally {
      setBusy(false);
    }
  };

  if (mode?.kind === 'addLine') {
    const used = new Set((lines ?? []).map((l) => l.attributeId));
    const free = attrs.filter((a) => !used.has(a.id));
    const typed = text.trim();
    if (!picked)
      return (
        <Screen title="Add an option" subtitle={`Like Can Size or Jar type, on ${productName}`} testID="attr-add-line">
          <Card title="1. Pick the kind">
            {free.map((a) => (
              <Row
                key={a.id}
                title={a.name}
                onPress={() => {
                  setTicked([]);
                  setFresh([]);
                  setPicked(a);
                }}
                testID={`attr-pick-${a.id}`}
              />
            ))}
            {!free.length ? <Body muted>Every kind of option is already on this product.</Body> : null}
          </Card>
          <Card title="Or a new kind">
            <Field label="Name, like Lid color" value={text} onChangeText={setText} testID="attr-attr-name" />
            {error ? <ErrorText>{error}</ErrorText> : null}
            <Button label="Make it" busy={busy} disabled={!typed || attrs.some((a) => sameName(a.name, typed))} onPress={makeAttribute} testID="attr-attr-make" />
          </Card>
          <Button label="Back" kind="plain" onPress={() => setMode(null)} />
        </Screen>
      );
    const count = ticked.length + fresh.length;
    const sizes = sizeCount(lines ?? [], count || 1);
    return (
      <Screen title={picked.name} subtitle="2. Tick the values to use" testID="attr-first-value">
        <Card>
          <ValuePicker known={known} taken={[]} ticked={ticked} setTicked={setTicked} fresh={fresh} setFresh={setFresh} noun="value" />
        </Card>
        {count ? <Body muted>Odoo will make {sizes} size{sizes === 1 ? '' : 's'}. Sizes you have now stay.</Body> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button label={`Add option with ${count} value${count === 1 ? '' : 's'}`} busy={busy} disabled={!count} onPress={() => runAdd(addLineWith(templateId, productName, picked, chosen(known), fresh))} testID="attr-first-save" />
        <Button label="Back" kind="plain" onPress={() => setPicked(null)} />
      </Screen>
    );
  }

  if (mode?.kind === 'removeLine') {
    const { line } = mode;
    return (
      <Screen title={`Remove ${line.attribute}?`} subtitle={productName} testID="attr-remove-line">
        <Card>
          <Body>Odoo archives every size made from {line.attribute}. Their stock and history stay, but they stop showing as sizes.</Body>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label={`Remove ${line.attribute}`} kind="danger" busy={busy} onPress={() => run(removeLine(productName, line))} testID="attr-remove-line-yes" />
        </Card>
        <Button label="Keep it" kind="plain" onPress={() => setMode(null)} />
      </Screen>
    );
  }

  const valueSheet = sheet?.kind === 'value' ? sheet : null;
  const addSheet = sheet?.kind === 'addValue' ? sheet : null;
  const n = Number(extra);
  const count = ticked.length + fresh.length;

  return (
    <Screen title="Sizes and types" subtitle={productName} testID="attributes-screen">
      <Body muted>Odoo makes one size for each mix of these. Tap a value to set its price. Tap + Add to add more.</Body>
      {offline ? <Body muted>No signal. Changes are kept on the phone and sent later.</Body> : null}
      {note ? <Body>{note}</Body> : null}
      {error && !sheet ? <ErrorText>{error}</ErrorText> : null}
      {lines?.map((l) => (
        <Card key={l.id} title={l.attribute} testID={`attr-line-${l.id}`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {l.values.map((v) => (
              <ValueChip key={v.valueId} label={`${v.name}${v.extra ? ` ${money(v.extra)}` : ''}${hasOwnPrice(v) ? ' ✎' : ''}`} own={hasOwnPrice(v)} onPress={() => openSheet({ kind: 'value', line: l, value: v })} testID={`attr-value-${v.valueId}`} />
            ))}
            <ValueChip label="+ Add" onPress={() => openSheet({ kind: 'addValue', line: l })} testID={`attr-add-${l.id}`} />
          </View>
          <Row title={`Remove ${l.attribute} from this product`} onPress={() => openMode({ kind: 'removeLine', line: l })} testID={`attr-del-${l.id}`} />
        </Card>
      ))}
      {lines && !lines.length ? <Body muted>This product has one size. Add an option like Can Size to make more.</Body> : null}
      {!lines && !error ? <Body muted>Reading from Odoo…</Body> : null}
      {lines ? <Body muted>{sizeCount(lines)} size{sizeCount(lines) === 1 ? '' : 's'} made from these.</Body> : null}
      <Button label="Add an option" onPress={() => openMode({ kind: 'addLine' })} testID="attr-add-line-btn" />
      <Button label="Back" kind="plain" onPress={onBack} />

      {valueSheet ? (
        <Sheet title={`${valueSheet.value.name} · ${valueSheet.line.attribute}`} onClose={() => setSheet(null)} testID="attr-value">
          <Body muted>Extra price, added to the product price.</Body>
          <Segments
            testID="attr-price-mode"
            options={[
              { id: 'default', label: `Default (${money(valueSheet.value.defaultExtra)})` },
              { id: 'own', label: 'This product only' },
            ]}
            value={ownPrice ? 'own' : 'default'}
            onChange={(v) => {
              setOwnPrice(v === 'own');
              if (v === 'default') setExtra(String(valueSheet.value.defaultExtra));
            }}
          />
          {ownPrice ? <Field label="Extra price for this product" value={extra} onChangeText={setExtra} keyboardType="numeric" testID="attr-extra" /> : <Body muted>Uses the default price from Management, Options.</Body>}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label="Save price" busy={busy} disabled={!Number.isFinite(n) || !valueSheet.value.ptavId} onPress={() => run(setExtraPrice(productName, valueSheet.line, valueSheet.value, ownPrice ? n : valueSheet.value.defaultExtra))} testID="attr-extra-save" />
          <Button label={`Take ${valueSheet.value.name} off this product`} kind="danger" disabled={busy || valueSheet.line.values.length < 2} onPress={() => run(removeValue(productName, valueSheet.line, valueSheet.value))} testID="attr-remove-value" />
          {valueSheet.line.values.length < 2 ? <Body muted>An option needs at least one value. Remove the whole option instead.</Body> : <Body muted>Odoo archives the sizes that use it. Their stock and history stay.</Body>}
        </Sheet>
      ) : null}

      {addSheet ? (
        <Sheet title={`Add to ${addSheet.line.attribute}`} onClose={() => setSheet(null)} testID="attr-add-value">
          <ValuePicker known={known} taken={addSheet.line.valueIds} ticked={ticked} setTicked={setTicked} fresh={fresh} setFresh={setFresh} noun={addSheet.line.attribute.toLowerCase()} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label={`Add ${count} value${count === 1 ? '' : 's'}`} busy={busy} disabled={!count} onPress={() => runAdd(addValues(productName, addSheet.line, chosen(known), fresh))} testID="attr-new-save" />
        </Sheet>
      ) : null}
    </Screen>
  );
}
