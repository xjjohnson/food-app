import { cash } from '../lib/format';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, MiniButton, Row, Screen, Segments, SwitchRow } from '../components/ui';
import { CREATE_VARIANTS, DISPLAY_TYPES, defaultPriceReach, followNewDefault, loadAttributeCategory, loadCategories, loadCategoryField, newCategory, type CategoryField, loadAttributeDefValues, loadAttributeDefs, newAttribute, newValueDef, saveAttributeDef, saveValueDef, sameName, type AttrDef, type AttrDefValue, type CreateVariant, type DisplayType } from '../lib/attributes';
import { useInnerBack } from '../lib/innerBack';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = cash;

interface Draft extends AttrDefValue {
  isNew?: boolean;
  priceText: string;
}

/**
 * Management, Options: every attribute in Odoo (Can Size, Jar type, cookie size,
 * anything) as in Odoo's Attribute form. Name, how it shows, when sizes are made,
 * and each value's free-text switch, default extra price and order. Products use
 * the default price unless they set their own. Owner only.
 */
export function OptionsScreen({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const { save } = useQueue();
  const [defs, setDefs] = useState<AttrDef[] | null>(null);
  const [open, setOpen] = useState<AttrDef | 'new' | null>(null);
  const [name, setName] = useState('');
  const [display, setDisplay] = useState<DisplayType>('radio');
  const [variant, setVariant] = useState<CreateVariant>('always');
  const [visibility, setVisibility] = useState<'visible' | 'hidden'>('visible');
  const [vals, setVals] = useState<Draft[]>([]);
  const [fresh, setFresh] = useState('');
  const [catField, setCatField] = useState<CategoryField | null>(null);
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [cat, setCat] = useState(0);
  const [wasCat, setWasCat] = useState(0);
  const [newCat, setNewCat] = useState('');
  const [follow, setFollow] = useState<{ value: string; ids: number[]; price: number; ownNames: string[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useInnerBack(open ? () => setOpen(null) : null);

  const loadList = useCallback(async () => {
    if (!client || offline) return;
    try {
      setDefs(await loadAttributeDefs(client));
    } catch (e) {
      setError(`Couldn’t read the options from Odoo. ${why(e)}`);
    }
  }, [client, offline]);
  useEffect(() => {
    if (!open) loadList();
  }, [open, loadList]);

  const openDef = async (d: AttrDef | 'new') => {
    setError('');
    setNote('');
    setFollow([]);
    setFresh('');
    setCat(0);
    setWasCat(0);
    setNewCat('');
    if (client && !offline) {
      loadCategoryField(client).then(async (cf) => {
        setCatField(cf);
        if (!cf) return;
        setCats(await loadCategories(client, cf).catch(() => []));
        if (d !== 'new') {
          const now = await loadAttributeCategory(client, cf, d.id).catch(() => 0);
          setCat(now);
          setWasCat(now);
        }
      });
    }
    if (d === 'new') {
      setName('');
      setDisplay('radio');
      setVariant('always');
      setVisibility('visible');
      setVals([]);
      setOpen('new');
      return;
    }
    setName(d.name);
    setDisplay(d.displayType);
    setVariant(d.createVariant);
    setVisibility(d.visibility ?? 'visible');
    setVals([]);
    setOpen(d);
    if (client) {
      try {
        setVals((await loadAttributeDefValues(client, d.id)).map((v) => ({ ...v, priceText: String(v.defaultExtra) })));
      } catch (e) {
        setError(`Couldn’t read the values from Odoo. ${why(e)}`);
      }
    }
  };

  if (!roles.owner)
    return (
      <Screen title="Options">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );

  if (open) {
    const def = open === 'new' ? null : open;
    const move = (i: number, d: -1 | 1) => {
      const j = i + d;
      if (j < 0 || j >= vals.length) return;
      const next = vals.slice();
      [next[i], next[j]] = [next[j]!, next[i]!];
      setVals(next);
    };
    const patch = (i: number, p: Partial<Draft>) => setVals(vals.map((v, k) => (k === i ? { ...v, ...p } : v)));
    const addFresh = () => {
      const t = fresh.trim();
      if (!t || vals.some((v) => sameName(v.name, t))) return;
      setVals([...vals, { id: 0, name: t, isCustom: false, defaultExtra: 0, sequence: vals.length, isNew: true, priceText: '0' }]);
      setFresh('');
    };
    const onSave = async () => {
      setBusy(true);
      setError('');
      setNote('');
      try {
        let id = def?.id ?? 0;
        const label = name.trim();
        if (!def) {
          const r = await save(newAttribute(label));
          if (r.status !== 'saved' || typeof r.result !== 'number') {
            setError('Making a new option needs a signal.');
            return;
          }
          id = r.result;
        }
        const vsave: Record<string, unknown> = {};
        if (!def || def.name !== label) vsave.name = label;
        if (!def || def.displayType !== display) vsave.display_type = display;
        if (!def || def.createVariant !== variant) vsave.create_variant = variant;
        if (def?.visibility && def.visibility !== visibility) vsave.visibility = visibility;
        if (!def) delete vsave.name;
        if (catField && cat !== wasCat) vsave[catField.field] = cat || false;
        if (Object.keys(vsave).length) await save(saveAttributeDef(id, label, vsave));
        setWasCat(cat);
        const reach: typeof follow = [];
        for (const [i, v] of vals.entries()) {
          const price = Number(v.priceText);
          if (!Number.isFinite(price)) continue;
          if (v.isNew) {
            const r = await save(newValueDef(id, label, v.name, i));
            if (r.status === 'saved' && typeof r.result === 'number' && (price || v.isCustom)) await save(saveValueDef({ ...v, id: r.result }, label, { default_extra_price: price, is_custom: v.isCustom }));
            continue;
          }
          const change: Partial<{ name: string; is_custom: boolean; default_extra_price: number; sequence: number }> = {};
          if (v.sequence !== i) change.sequence = i;
          if (v.defaultExtra !== price) change.default_extra_price = price;
          if (Object.keys(change).length) await save(saveValueDef(v, label, change));
          if (change.default_extra_price !== undefined && client && !offline) {
            const r = await defaultPriceReach(client, v.id, v.defaultExtra);
            if (r.followIds.length || r.ownNames.length) reach.push({ value: v.name, ids: r.followIds, price, ownNames: r.ownNames });
          }
        }
        setFollow(reach);
        setNote('Saved.');
        const fresher = await loadAttributeDefs(client!);
        setDefs(fresher);
        const again = fresher.find((x) => x.id === id);
        if (again) {
          setOpen(again);
          setVals((await loadAttributeDefValues(client!, id)).map((v) => ({ ...v, priceText: String(v.defaultExtra) })));
        } else setOpen(null);
      } catch (e) {
        setError(`Odoo said no: ${why(e)}`);
      } finally {
        setBusy(false);
      }
    };
    const used = (def?.used ?? 0) > 0;
    return (
      <Screen title={def ? def.name : 'New option'} subtitle="Options, like Odoo’s attribute" testID="options-detail">
        <Card>
          <Field label="Option name" value={name} onChangeText={setName} testID="opt-name" />
          <Body muted>How it shows when picking</Body>
          <Segments options={DISPLAY_TYPES} value={display} onChange={setDisplay} testID="opt-display" />
          <Body muted>Make sizes</Body>
          {used ? (
            <Body>{CREATE_VARIANTS.find((c) => c.id === variant)?.label}. Locked, because {def!.used} product{def!.used === 1 ? ' uses' : 's use'} this option.</Body>
          ) : (
            <Segments options={CREATE_VARIANTS} value={variant} onChange={setVariant} testID="opt-variant" />
          )}
          {def?.visibility ? (
            <>
              <Body muted>Shop filter</Body>
              <Segments
                options={[
                  { id: 'visible', label: 'Visible' },
                  { id: 'hidden', label: 'Hidden' },
                ]}
                value={visibility}
                onChange={setVisibility}
                testID="opt-visibility"
              />
            </>
          ) : null}
          {catField ? (
            <>
              <Body muted>Shop category (groups filters in the shop)</Body>
              <Row title="None" value={cat === 0 ? '✓' : ''} onPress={() => setCat(0)} testID="opt-cat-0" />
              {cats.map((k) => (
                <Row key={k.id} title={k.name} value={cat === k.id ? '✓' : ''} onPress={() => setCat(k.id)} testID={`opt-cat-${k.id}`} />
              ))}
              <Field label="Or a new category" value={newCat} onChangeText={setNewCat} testID="opt-cat-new" />
              <Button
                label="Make category"
                kind="plain"
                disabled={!newCat.trim() || offline || cats.some((k) => sameName(k.name, newCat))}
                onPress={async () => {
                  try {
                    const r = await save(newCategory(catField, newCat));
                    if (r.status === 'saved' && typeof r.result === 'number') {
                      setCats([...cats, { id: r.result, name: newCat.trim() }]);
                      setCat(r.result);
                      setNewCat('');
                    }
                  } catch (e) {
                    setError(`Odoo said no: ${why(e)}`);
                  }
                }}
                testID="opt-cat-make"
              />
            </>
          ) : null}
        </Card>
        <Card title="Values" testID="opt-values">
          <Body muted>Default price is added to a product’s price. A product can set its own.</Body>
          {vals.map((v, i) => (
            <View key={`${v.id}-${i}`} style={{ gap: 6 }} testID={`opt-value-${v.id || `new-${i}`}`}>
              <Field label="Value" value={v.name} onChangeText={(t) => patch(i, { name: t })} editable={!!v.isNew} testID={`opt-vname-${i}`} />
              <Field label="Default extra price" value={v.priceText} onChangeText={(t) => patch(i, { priceText: t })} keyboardType="numeric" testID={`opt-vprice-${i}`} />
              <SwitchRow title="Free text" detail="The customer types their own" value={v.isCustom} onChange={(c) => patch(i, { isCustom: c })} testID={`opt-vcustom-${i}`} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <MiniButton label="Up" onPress={() => move(i, -1)} disabled={i === 0} testID={`opt-vup-${i}`} />
                <MiniButton label="Down" onPress={() => move(i, 1)} disabled={i === vals.length - 1} testID={`opt-vdown-${i}`} />
              </View>
            </View>
          ))}
          <Field label="Add a value" value={fresh} onChangeText={setFresh} testID="opt-fresh" />
          <Button label="Add value" kind="plain" disabled={!fresh.trim()} onPress={addFresh} testID="opt-fresh-add" />
        </Card>
        {follow.map((f) => (
          <Card key={f.value} title={`${f.value} is now ${money(f.price)}`} testID={`opt-follow-${f.value}`}>
            <Body>{f.ids.length} product{f.ids.length === 1 ? '' : 's'} still use the old default.{f.ownNames.length ? ` ${f.ownNames.length} keep their own price (${f.ownNames.slice(0, 4).join(', ')}).` : ''}</Body>
            {f.ids.length ? (
              <Button
                label={`Update those ${f.ids.length} to ${money(f.price)}`}
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  try {
                    await save(followNewDefault(name, f.value, f.ids, f.price));
                    setFollow(follow.filter((x) => x !== f));
                  } catch (e) {
                    setError(`Odoo said no: ${why(e)}`);
                  } finally {
                    setBusy(false);
                  }
                }}
                testID={`opt-follow-go-${f.value}`}
              />
            ) : null}
          </Card>
        ))}
        {error ? <ErrorText>{error}</ErrorText> : null}
        {note ? <Body>{note}</Body> : null}
        <Button label="Save in Odoo" busy={busy} disabled={!name.trim() || (!def && offline)} onPress={onSave} testID="opt-save" />
        <Button label="Back" kind="plain" onPress={() => setOpen(null)} />
      </Screen>
    );
  }

  return (
    <Screen title="Options" subtitle="Sizes, types and other choices" testID="options-screen">
      <Body muted>Every option Odoo has, like Can Size or Jar type. Open one to change its values and default prices.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Card>
        {defs?.map((d) => (
          <Row key={d.id} title={d.name} detail={`${d.used} product${d.used === 1 ? '' : 's'}`} onPress={() => openDef(d)} testID={`opt-${d.id}`} />
        ))}
        {defs && !defs.length ? <Body muted>No options yet.</Body> : null}
        {!defs && !error ? <Body muted>Reading from Odoo…</Body> : null}
      </Card>
      <Button label="Add an option" onPress={() => openDef('new')} testID="opt-new" />
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
