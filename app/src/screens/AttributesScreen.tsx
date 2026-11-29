import { useCallback, useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen } from '../components/ui';
import { addExistingValue, addLine, addNewValue, loadAttributes, loadAttributeValues, loadAttributeLines, newAttribute, removeLine, removeValue, sameName, setExtraPrice, type AttrLine, type AttrValue, type Named } from '../lib/attributes';
import { useInnerBack } from '../lib/innerBack';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

type Mode = { kind: 'value'; line: AttrLine; value: AttrValue } | { kind: 'addValue'; line: AttrLine } | { kind: 'addLine' } | { kind: 'removeLine'; line: AttrLine } | null;

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = (n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n).toFixed(2)}`;

/**
 * Sizes and types of one product, like Odoo's Attributes & Variants tab: the
 * attribute lines (Jar size, Jar type), the values on each, and each value's
 * extra price. Odoo itself makes and archives the sizes when these change.
 */
export function AttributesScreen({ templateId, productName, onBack, onChanged }: { templateId: number; productName: string; onBack: () => void; onChanged: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [lines, setLines] = useState<AttrLine[] | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [attrs, setAttrs] = useState<Named[]>([]);
  const [known, setKnown] = useState<Named[]>([]);
  const [text, setText] = useState('');
  const [extra, setExtra] = useState('0');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Named | null>(null);
  useInnerBack(mode ? () => setMode(null) : null);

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

  useEffect(() => {
    if (!client || offline || !mode) return;
    if (mode.kind === 'addLine') loadAttributes(client).then(setAttrs).catch(() => setAttrs([]));
    if (mode.kind === 'addValue') loadAttributeValues(client, mode.line.attributeId).then(setKnown).catch(() => setKnown([]));
    if (mode.kind === 'addLine' && picked) loadAttributeValues(client, picked.id).then(setKnown).catch(() => setKnown([]));
  }, [client, offline, mode, picked]);

  const open = (m: Mode) => {
    setError('');
    setText('');
    setPicked(null);
    setKnown([]);
    if (m?.kind === 'value') setExtra(String(m.value.extra));
    setMode(m);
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
      return r;
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (mode?.kind === 'value') {
    const { line, value } = mode;
    const n = Number(extra);
    return (
      <Screen title={value.name} subtitle={`${line.attribute} of ${productName}`} testID="attr-value">
        <Card>
          <Field label="Extra price (added to the product price)" value={extra} onChangeText={setExtra} keyboardType="numeric" testID="attr-extra" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label="Save extra price" busy={busy} disabled={!Number.isFinite(n) || !value.ptavId} onPress={() => run(setExtraPrice(productName, line, value, n))} testID="attr-extra-save" />
          <Button label={`Take ${value.name} off this product`} kind="danger" disabled={busy || line.values.length < 2} onPress={() => run(removeValue(productName, line, value))} testID="attr-remove-value" />
          {line.values.length < 2 ? <Body muted>A line needs at least one value. Remove the whole line instead.</Body> : <Body muted>Odoo archives the sizes that use it. Their stock and history stay.</Body>}
        </Card>
        <Button label="Back" kind="plain" onPress={() => setMode(null)} />
      </Screen>
    );
  }

  if (mode?.kind === 'addValue') {
    const { line } = mode;
    const unused = known.filter((k) => !line.valueIds.includes(k.id));
    const typed = text.trim();
    const exists = !!typed && (line.values.some((v) => sameName(v.name, typed)) || known.some((k) => sameName(k.name, typed)));
    return (
      <Screen title={`Add ${line.attribute}`} subtitle={productName} testID="attr-add-value">
        {unused.length ? (
          <Card title="Already in Odoo (tap to add)">
            {unused.map((k) => (
              <Row key={k.id} title={k.name} onPress={() => run(addExistingValue(productName, line, k))} testID={`attr-known-${k.id}`} />
            ))}
          </Card>
        ) : null}
        <Card title="Or a new one">
          <Field label={`New ${line.attribute.toLowerCase()} name`} value={text} onChangeText={setText} testID="attr-new-name" />
          {exists ? <Body muted>That one is already in Odoo or on this product. Tap it above instead.</Body> : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label="Add" busy={busy} disabled={!typed || exists} onPress={() => run(addNewValue(productName, line, typed))} testID="attr-new-save" />
        </Card>
        <Button label="Back" kind="plain" onPress={() => setMode(null)} />
      </Screen>
    );
  }

  if (mode?.kind === 'addLine') {
    const used = new Set((lines ?? []).map((l) => l.attributeId));
    const free = attrs.filter((a) => !used.has(a.id));
    const typed = text.trim();
    const firstFree = known;
    const finish = async (first: Named | string) => {
      if (picked) await run(addLine(templateId, productName, picked, first));
    };
    const makeAttribute = async () => {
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
    if (!picked)
      return (
        <Screen title="Add an option" subtitle={`Like Jar size or Jar type, on ${productName}`} testID="attr-add-line">
          <Card title="Pick one">
            {free.map((a) => (
              <Row key={a.id} title={a.name} onPress={() => setPicked(a)} testID={`attr-pick-${a.id}`} />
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
    return (
      <Screen title={picked.name} subtitle="Pick the first value. Add more after." testID="attr-first-value">
        {firstFree.length ? (
          <Card title="Already in Odoo (tap to use)">
            {firstFree.map((k) => (
              <Row key={k.id} title={k.name} onPress={() => finish(k)} testID={`attr-known-${k.id}`} />
            ))}
          </Card>
        ) : null}
        <Card title="Or a new one">
          <Field label="Value, like 8 oz" value={text} onChangeText={setText} testID="attr-first-name" />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <Button label="Add option" busy={busy} disabled={!typed} onPress={() => finish(typed)} testID="attr-first-save" />
        </Card>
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

  return (
    <Screen title="Sizes and types" subtitle={productName} testID="attributes-screen">
      <Body muted>Odoo makes one size for each mix of these. Add a value to add sizes, take one off to retire them.</Body>
      {offline ? <Body muted>No signal. Changes are kept on the phone and sent later.</Body> : null}
      {note ? <Body>{note}</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {lines?.map((l) => (
        <Card key={l.id} title={l.attribute} testID={`attr-line-${l.id}`}>
          {l.values.map((v) => (
            <Row key={v.valueId} title={v.name} value={v.extra ? money(v.extra) : undefined} onPress={() => open({ kind: 'value', line: l, value: v })} testID={`attr-value-${v.valueId}`} />
          ))}
          <Row title={`Add ${l.attribute.toLowerCase()}`} onPress={() => open({ kind: 'addValue', line: l })} testID={`attr-add-${l.id}`} />
          <Row title={`Remove ${l.attribute}`} onPress={() => open({ kind: 'removeLine', line: l })} testID={`attr-del-${l.id}`} />
        </Card>
      ))}
      {lines && !lines.length ? <Body muted>This product has one size. Add an option like Jar size to make more.</Body> : null}
      {!lines && !error ? <Body muted>Reading from Odoo…</Body> : null}
      <Button label="Add an option" onPress={() => open({ kind: 'addLine' })} testID="attr-add-line-btn" />
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
