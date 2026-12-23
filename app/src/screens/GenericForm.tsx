import { freeProductCode } from '../lib/codes';
import { categoryCostMethod } from '../lib/costing';
import { HistoryCard } from './HistoryCard';
import { useInnerBack } from '../lib/innerBack';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Body, Button, ErrorText, Screen, Segments } from '../components/ui';
import { allFields, blankValue, changedValues, formProblems, expectFor, loadDraft, onlyPresent, presentFields, type Draft, type FieldDef, type Section, type Val } from '../lib/odooForm';
import { OdooError } from '../lib/odoo';
import type { NewChange } from '../lib/queue';
import { useOdoo } from '../lib/useOdoo';
import { useSteady } from '../lib/useSteady';
import { useQueue } from '../lib/useQueue';
import { FormFields, RelationPicker } from './FormFields';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface ExtraTab {
  id: string;
  label: string;
  render: () => ReactNode;
}

export interface GenericFormProps {
  /** The Odoo model, such as 'product.template'. */
  model: string;
  /** The record to change, or null to add one. */
  recordId: number | null;
  title: string;
  sections: Section[];
  /** Fields that must have a value. */
  required?: string[];
  /** The field that tells whether an add was already made (so it isn't made twice). */
  uniqueField?: string;
  /** Values a new record starts with. */
  defaults?: Draft;
  /** The words for the queue, such as "Product". */
  noun: string;
  /** Extra read-only tabs for a record that exists. */
  extraTabs?: ExtraTab[];
  /** Called with the new record's id right after it is made in Odoo (not when it is only saved on the phone). */
  onCreated?: (id: number) => void;
  /** Words on the Save button for a new record, when it leads to a next step. */
  saveLabel?: string;
  /** Called after the first field loads, for the screen to learn the draft. */
  onBack: () => void;
  /** Show inside another screen (the product hub): no own screen or title, and Discard beside Save. */
  embedded?: boolean;
  testID?: string;
}

/**
 * Any Odoo form: tabs of fields, one Save that sends only what changed, and
 * pickers for linked records. Fields this Odoo doesn't have are left out.
 */
export function GenericForm({ model, recordId, title, sections: all, required = [], uniqueField = 'name', defaults = {}, noun, extraTabs = [], onCreated, saveLabel, onBack, embedded, testID }: GenericFormProps) {
  const { client, offline: noSignal } = useOdoo();
  const { save } = useQueue();
  const [sections, setSections] = useState<Section[]>([]);
  const [before, setBefore] = useState<Draft | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [tab, setTab] = useState(all[0]?.id ?? '');
  const [picking, setPicking] = useState<FieldDef | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [avgCost, setAvgCost] = useState(false);
  // What is typed stays when signal goes or comes back.
  const offline = useSteady(noSignal, !!before && draft !== before);
  useInnerBack(picking ? () => setPicking(null) : null);
  const categoryId = ((draft.categ_id as { id?: number } | null | undefined)?.id) ?? 0;
  useEffect(() => {
    if (!client || offline || model !== 'product.template' || !categoryId) {
      setAvgCost(false);
      return;
    }
    categoryCostMethod(client, categoryId).then((m) => setAvgCost(m === 'average'));
  }, [client, offline, model, categoryId]);

  const blank = (secs: Section[]): Draft => {
    const d: Draft = {};
    for (const f of allFields(secs)) d[f.name] = blankValue(f);
    return { ...d, ...defaults };
  };

  useEffect(() => {
    if (!client || offline) return;
    (async () => {
      try {
        const have = await presentFields(client, model);
        const secs = onlyPresent(all, have);
        setSections(secs);
        if (recordId) {
          const d = await loadDraft(client, model, recordId, allFields(secs));
          setBefore(d);
          setDraft(d);
        } else {
          const b = blank(secs);
          setBefore(b);
          setDraft(b);
        }
      } catch (e) {
        setError(`Couldn’t read this from Odoo. ${why(e)}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, offline, model, recordId]);

  // Offline, a new record still works with the first section.
  useEffect(() => {
    if (offline && !recordId && !before) {
      const first = all[0] ? [{ ...all[0], fields: all[0].fields.filter((f) => f.kind !== 'one' && f.kind !== 'many') }] : [];
      setSections(first);
      const b = blank(first);
      setBefore(b);
      setDraft(b);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline, recordId, before]);

  // With Average Cost, Odoo sets the cost itself from what was paid, so Cost can't be typed.
  const shownSections = useMemo(
    () => (avgCost ? sections.map((s) => ({ ...s, fields: s.fields.map((f) => (f.name === 'standard_price' ? { ...f, readOnly: true, hint: 'Odoo works this out from what you pay for deliveries and batches (Average Cost). It can’t be typed here.' } : f)) })) : sections),
    [sections, avgCost],
  );
  const defs = useMemo(() => allFields(shownSections), [shownSections]);
  const vals = before ? changedValues(defs, before, draft, !recordId) : {};
  const count = Object.keys(vals).length;
  const problems = formProblems(defs, draft, required);
  const ready = !!before && problems.length === 0 && (recordId ? count > 0 : count > 0) && !note;
  const setValue = (name: string, v: Val) => setDraft((d) => ({ ...d, [name]: v }));
  const label = String(draft[uniqueField] && typeof draft[uniqueField] === 'string' ? draft[uniqueField] : (draft[uniqueField] as { name?: string } | null)?.name ?? '').trim();

  if (picking) return <RelationPicker def={picking} selected={draft[picking.name]!} onChange={(v) => setValue(picking.name, v)} onBack={() => setPicking(null)} />;

  const section = shownSections.find((s) => s.id === tab);
  const allExtra: ExtraTab[] = recordId ? [...extraTabs, { id: 'changes', label: 'Changes', render: () => <HistoryCard model={model} id={recordId} /> }] : [];
  const extra = allExtra.find((t) => t.id === tab);
  const tabs = [...shownSections.map((s) => ({ id: s.id, label: s.title })), ...allExtra.map((t) => ({ id: t.id, label: t.label }))];

  const doSave = async (force = false) => {
    setBusy(true);
    setError('');
    setConflict(false);
    try {
      // A new product with no Internal reference gets a short one made from its name, like PBC-01.
      if (!recordId && model === 'product.template' && client && !offline && !String(vals.default_code ?? '').trim()) {
        const nm = String(vals.name ?? '').trim();
        if (nm) vals.default_code = await freeProductCode(client, nm).catch(() => undefined);
        if (!vals.default_code) delete vals.default_code;
      }
      const uniq = vals[uniqueField];
      // A new order has no name to look for, so it carries a token: sent twice over a weak signal, it is still made once.
      const token = `food-app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const byToken = typeof uniq !== 'string' && ['sale.order', 'purchase.order'].includes(model) && !vals.origin;
      const already = typeof uniq === 'string' ? { model, domain: [[uniqueField, '=', uniq]], ...(uniqueField === 'name' ? { byName: true } : {}) } : byToken ? { model, domain: [['origin', '=', token]] } : null;
      const change: NewChange = recordId
        ? { label: `${noun} ${label}`, model, method: 'write', args: [[recordId], vals], ...(!force && expectFor(model, recordId, before) ? { expect: expectFor(model, recordId, before)! } : {}) }
        : { label: `New ${noun.toLowerCase()}: ${label}`, model, method: 'create', args: [byToken ? { ...vals, origin: token } : vals], ...(already ? { already } : {}) };
      const r = await save(change);
      setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
      const madeId = !recordId && r.status === 'saved' ? (r as { result?: unknown }).result : undefined;
      if (onCreated && typeof madeId === 'number') setTimeout(() => onCreated(madeId), 600);
      else setTimeout(onBack, 1000);
    } catch (e) {
      if (e instanceof OdooError && e.kind === 'conflict') setConflict(true);
      setError(e instanceof OdooError && e.kind === 'conflict' ? 'Someone changed this in Odoo after you opened it. Go back and open it again to see their change, or save yours anyway (it replaces theirs).' : await sayNo(e));
    } finally {
      setBusy(false);
    }
  };

  /** Plain words for a refusal. A repeated code names the product that already has it. */
  const sayNo = async (e: unknown): Promise<string> => {
    const msg = `Odoo said no: ${why(e)}`;
    if (!client || model !== 'product.template' || !/default code|barcode/i.test(why(e))) return msg;
    try {
      const mine = (name: string) => String(vals[name] ?? '').trim();
      for (const [field, label] of [['default_code', 'Internal reference'], ['barcode', 'Barcode']] as const) {
        const code = mine(field);
        if (!code) continue;
        const rows = (await client.call('product.product', 'search_read', [[[field, '=', code]]], { fields: ['display_name', 'active'], limit: 1, context: { active_test: false } })) as { display_name: string; active: boolean }[];
        if (rows[0]) return `${label} ${code} is already used by ${rows[0].display_name}${rows[0].active ? '' : ' (archived)'}. Pick another code.`;
      }
      if (!mine('default_code') && !mine('barcode')) return `${msg} You left both codes blank, so Odoo may have a rule that wants a code on every product. Type an Internal reference and save again.`;
    } catch {
      // keep Odoo's own words
    }
    return msg;
  };

  const inner = (
    <>
      {offline && !recordId ? <Body muted>No signal. You can save the basics now and they go to Odoo when signal is back.</Body> : null}
      {offline && recordId ? <Body muted>No signal. The details come from Odoo.</Body> : null}
      {tabs.length > 1 ? <Segments options={tabs} value={tab} onChange={setTab} testID="form-tabs" /> : null}
      {section ? <FormFields section={section} draft={draft} setValue={setValue} pick={setPicking} /> : null}
      {extra ? extra.render() : null}
      {problems.map((p) => (
        <ErrorText key={p}>{p}</ErrorText>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      {conflict ? <Button label="Save mine anyway" kind="danger" busy={busy} testID="save-anyway" onPress={() => doSave(true)} /> : null}
      {embedded ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button label="Discard" kind="plain" disabled={!count || busy} testID="discard-form" onPress={() => before && setDraft(before)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={count ? `Save ${count}` : 'Nothing changed'} disabled={!ready} busy={busy} testID="save-form" onPress={() => doSave()} />
          </View>
        </View>
      ) : (
        <>
          <Button label={recordId ? (count ? `Save ${count} change${count > 1 ? 's' : ''}` : 'Nothing changed') : saveLabel ?? `Save ${noun.toLowerCase()}`} disabled={!ready} busy={busy} testID="save-form" onPress={() => doSave()} />
          <Button label="Back" kind="plain" onPress={onBack} />
        </>
      )}
    </>
  );
  if (embedded) return inner;
  return (
    <Screen title={recordId ? label || title : `New ${noun.toLowerCase()}`} testID={testID ?? 'generic-form'}>
      {inner}
    </Screen>
  );
}
