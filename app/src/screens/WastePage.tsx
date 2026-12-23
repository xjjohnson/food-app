import { orKeep } from '../lib/odoo';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, MiniButton, Row, Screen, SectionLabel, Segments, Sheet, useUi } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { fmtQty } from '../lib/production';
import { CountGroup, CountLine, ExpiringLot, groupForCount, InStockRow, loadCountLines, loadExpiring, loadInStock, loadLotUseBy, loadRecentWaste, loadWasteReasons, RecentWaste, StockKind, undoWasteChange, useByText, daysUntil, wasteChange, WasteReason } from '../lib/stock';
import { useCachedLoad } from '../lib/useCachedLoad';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const KINDS: { id: StockKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'made', label: 'Made' },
  { id: 'raw', label: 'Ingredients' },
];

/** "today", "yesterday" or the date, from Odoo's UTC time text. */
export function whenText(when: string, now = new Date()): string {
  const d = new Date(`${when.replace(' ', 'T')}Z`);
  if (!when || Number.isNaN(d.getTime())) return '';
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((b - a) / 86400000);
  if (diff <= 0) return 'today';
  if (diff === 1) return 'yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

interface Target {
  productId: number;
  name: string;
  lotId?: number;
}

/** Waste and spoilage: toss-soon batches first, then products like Count stock, with recent waste and Undo. */
export function WastePage({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<StockKind>('all');
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [soon, setSoon] = useState<ExpiringLot[]>([]);
  const [recent, setRecent] = useState<RecentWaste[]>([]);
  useInnerBack(target ? () => setTarget(null) : null);

  useEffect(() => {
    const t = setTimeout(() => setQ(text), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data: rows, error: loadError } = useCachedLoad<InStockRow[]>(`stock/waste/${kind}/${q.trim().toLowerCase()}`, () => loadInStock(client!, q, kind), [client, q, kind], { enabled: !!client });
  useEffect(() => {
    if (!client || offline) return;
    loadExpiring(client, 7).then(setSoon).catch((e) => setSoon(orKeep(e, [])));
    loadRecentWaste(client).then(setRecent).catch((e) => setRecent(orKeep(e, [])));
  }, [client, offline, tick]);

  const groups: CountGroup[] = rows ? groupForCount(rows) : [];
  const listError = loadError ? `Couldn’t read products from Odoo. ${why(loadError)}` : '';

  const undo = async (w: RecentWaste) => {
    setError('');
    try {
      const out = await save(undoWasteChange(w));
      setNote(out.status === 'queued' ? 'Undo saved on the phone. It goes to Odoo when signal is back.' : 'Put back on the shelf in Odoo.');
      setTick((t) => t + 1);
    } catch (e) {
      setError(`Odoo would not take that. ${why(e)}`);
    }
  };

  return (
    <Screen title="Waste and spoilage" testID="waste-screen">
      {offline ? <Body muted>No signal. Waste is picked from Odoo’s stock, so it shows when the phone is back online.</Body> : null}
      {error || listError ? <ErrorText>{error || listError}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      {!offline && soon.length ? (
        <>
          <SectionLabel>Toss soon</SectionLabel>
          {soon.map((l) => (
            <Card key={l.id} testID={`waste-soon-${l.id}`}>
              <Row title={l.product.replace(/^\[[^\]]*\]\s*/, '')} detail={`Batch ${l.lot} · ${fmtQty(l.qty)} on hand`} value={useByText(l.days)} onPress={() => setTarget({ productId: l.productId, name: l.product, lotId: l.id })} testID={`waste-soon-row-${l.id}`} />
            </Card>
          ))}
        </>
      ) : null}
      {!offline ? <SectionLabel>Something else</SectionLabel> : null}
      {!offline ? <Field label="Find a product" value={text} onChangeText={setText} testID="waste-search" /> : null}
      {!offline ? <Segments options={KINDS} value={kind} onChange={setKind} testID="waste-kind" /> : null}
      {groups.map((g) => {
        const one = g.items.length === 1;
        const expanded = !one && (openGroup === g.key || !!q.trim());
        return (
          <Card key={g.key} testID={`waste-group-${g.key}`}>
            <Row
              title={g.name}
              detail={one ? undefined : `${g.items.length} sizes`}
              value={g.total <= 0 ? 'none' : `${fmtQty(g.total)} ${g.unit}`.trim()}
              onPress={() => (one ? setTarget({ productId: g.items[0]!.id, name: g.items[0]!.name }) : setOpenGroup(expanded && openGroup === g.key ? null : g.key))}
              testID={`waste-row-${g.key}`}
            />
            {expanded ? g.items.map((i) => <Row key={i.id} title={i.label} value={i.onHand <= 0 ? 'none' : `${fmtQty(i.onHand)} ${g.unit}`.trim()} onPress={() => setTarget({ productId: i.id, name: i.name })} testID={`waste-product-${i.id}`} />) : null}
          </Card>
        );
      })}
      {rows && !groups.length ? <Body muted>Nothing found.</Body> : null}
      {!offline && recent.length ? (
        <>
          <SectionLabel>Recent waste</SectionLabel>
          {recent.map((w) => (
            <Card key={w.id} testID={`waste-recent-${w.id}`}>
              <Row
                title={`${fmtQty(w.qty)} × ${w.product}`}
                detail={[w.reasons, w.lot ? `batch ${w.lot}` : '', whenText(w.when)].filter(Boolean).join(' · ')}
                value={w.undone ? 'Put back' : undefined}
                right={w.undone || !w.placeId ? undefined : <MiniButton label="Undo" onPress={() => undo(w)} testID={`waste-undo-${w.id}`} />}
              />
            </Card>
          ))}
          <Body muted>Undo puts the amount back on the shelf in Odoo. Odoo keeps both entries in its history.</Body>
        </>
      ) : null}
      {!offline ? <Button label="Back" kind="plain" onPress={onBack} /> : null}
      {target ? (
        <WasteSheet
          target={target}
          onClose={() => setTarget(null)}
          onSaved={(msg) => {
            setNote(msg);
            setTarget(null);
            setTick((t) => t + 1);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** One product: which batch (soonest use-by first), why, and how many. */
function WasteSheet({ target, onClose, onSaved }: { target: Target; onClose: () => void; onSaved: (msg: string) => void }) {
  const { client } = useOdoo();
  const { save } = useQueue();
  const s = useUi();
  const [lines, setLines] = useState<CountLine[] | null>(null);
  const [useBy, setUseBy] = useState<Record<number, string>>({});
  const [reasons, setReasons] = useState<WasteReason[]>([]);
  const [quant, setQuant] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [qty, setQty] = useState('1');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!client) return;
    (async () => {
      const all = (await loadCountLines(client, target.productId)).filter((l) => l.onHand > 0);
      const dates = await loadLotUseBy(client, all.map((l) => l.lotId ?? 0));
      const sorted = [...all].sort((a, b) => (dates[a.lotId ?? 0] ? 0 : 1) - (dates[b.lotId ?? 0] ? 0 : 1) || (dates[a.lotId ?? 0] ?? '').localeCompare(dates[b.lotId ?? 0] ?? ''));
      setUseBy(dates);
      setLines(sorted);
      const first = target.lotId ? sorted.find((l) => l.lotId === target.lotId) : sorted[0];
      setQuant(first?.quantId ?? 0);
      if (target.lotId && first) setQty(String(first.onHand));
      setReasons(await loadWasteReasons(client));
    })().catch((e) => setError(`Couldn’t read the stock from Odoo. ${why(e)}`));
  }, [client, target.productId, target.lotId]);

  const line = lines?.find((l) => l.quantId === quant);
  const max = line?.onHand ?? 0;
  const n = Number(qty.replace(',', '.'));
  const ok = !!line && n > 0 && n <= max;
  const step = (d: number) => setQty(String(Math.max(0, Math.min(max, (Number.isFinite(n) ? n : 0) + d))));
  const chip = (on: boolean) => [s.segItem, { borderWidth: 1, borderRadius: 22, paddingHorizontal: 16 }, on && s.segOn];

  return (
    <Sheet title={target.name.replace(/^\[[^\]]*\]\s*/, '')} onClose={onClose} testID="waste-sheet">
      {lines && !lines.length ? <Body muted>Odoo has none of this on the shelves.</Body> : null}
      {lines?.length ? <SectionLabel>Which batch (soonest use-by first)</SectionLabel> : null}
      {lines?.map((l) => {
        const d = useBy[l.lotId ?? 0];
        return (
          <Row
            key={l.quantId}
            title={`${l.lot ? `Batch ${l.lot}` : 'No batch number'}${l.quantId === quant ? '  ✓' : ''}`}
            detail={[d ? useByText(daysUntil(d)) : '', l.place].filter(Boolean).join(' · ')}
            value={fmtQty(l.onHand)}
            onPress={() => { setQuant(l.quantId); setQty(String(l.onHand)); }}
            testID={`waste-lot-${l.quantId}`}
          />
        );
      })}
      {reasons.length ? (
        <>
          <SectionLabel>Why</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {reasons.map((r) => {
              const on = picked.includes(r.id);
              return (
                <Pressable key={r.id} onPress={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])} style={chip(on)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={`waste-reason-${r.id}`}>
                  <Text style={[s.segText, on && s.segTextOn]}>{r.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      {line ? (
        <>
          <SectionLabel>How many</SectionLabel>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MiniButton label="−" onPress={() => step(-1)} testID="waste-minus" />
            <View style={{ flex: 1 }}>
              <Field label="Thrown out" value={qty} onChangeText={setQty} keyboardType="decimal-pad" testID="waste-qty" />
            </View>
            <MiniButton label="+" onPress={() => step(1)} testID="waste-plus" />
            <MiniButton label="All" onPress={() => setQty(String(max))} testID="waste-all" />
          </View>
          {n > max ? <ErrorText>{`That is more than is on hand (${fmtQty(max)}).`}</ErrorText> : null}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label={ok ? `Take ${fmtQty(n)} off the stock` : 'Take off the stock'}
        kind="danger"
        disabled={!ok}
        busy={busy}
        testID="waste-save"
        onPress={async () => {
          if (!line) return;
          setBusy(true);
          setError('');
          try {
            const out = await save(wasteChange(target.name, target.productId, line.lotId ?? 0, n, picked));
            onSaved(out.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Done. It is off the stock in Odoo.');
          } catch (e) {
            setError(`Odoo would not take that. ${why(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Sheet>
  );
}
