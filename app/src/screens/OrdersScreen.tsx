import { niceDay } from '../lib/format';
import { orKeep } from '../lib/odoo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Card, Chip, ErrorText, ListRow, MiniButton, Row, Screen, Sheet } from '../components/ui';
import { fmtQty } from '../lib/production';
import { router } from 'expo-router';
import { Checkout, handOverChanges, loadCheckout, loadFree, loadLotStock, loadOrders, loadPackLines, loadToMake, LotPick, LotStock, makeLink, makeShort, oldestFirst, Order, PackLine, picksFromAmounts, planMakeChange, readyToPack, shortWords, stateWords, ToMake } from '../lib/orders';
import { DeliveryBoardScreen } from './DeliveryBoardScreen';
import { useInnerBack, useLeaveAtBase } from '../lib/innerBack';
import { useOdoo } from '../lib/useOdoo';
import { useSteady } from '../lib/useSteady';
import { useQueue } from '../lib/useQueue';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const copyKey = (db: string) => `orders/v1/${db}`;

/** Website orders: what is waiting to be packed, and handing each over. */
export function OrdersScreen({ go }: { go?: string } = {}) {
  const { client, db, offline } = useOdoo();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [open, setOpen] = useState<Order | null>(null);
  const [fromPhone, setFromPhone] = useState(false);
  const [board, setBoard] = useState(!!go && go.startsWith('board'));
  const [waiting, setWaiting] = useState(go === 'waiting');
  useLeaveAtBase(!!go && go.startsWith('board'), !board);
  useInnerBack(waiting && go !== 'waiting' ? () => setWaiting(false) : null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toMake, setToMake] = useState<ToMake[]>([]);
  const [planned, setPlanned] = useState<Record<number, boolean>>({});
  const { save } = useQueue();

  /** Adds a product that is short to the planned batches on Make: a draft batch from its recipe. */
  const addToPlan = async (m: ToMake) => {
    if (!client) return;
    setError('');
    try {
      const change = await planMakeChange(client, m.productId, m.short);
      if (!change) {
        setError(`${m.name} has no recipe yet, so it can’t be planned. Add a recipe first.`);
        return;
      }
      await save(change);
      setPlanned((p) => ({ ...p, [m.productId]: true }));
    } catch (e) {
      setError(`Odoo would not take that. ${why(e)}`);
    }
  };

  const load = useCallback(async () => {
    if (!db) return;
    setError('');
    if (client && !offline) {
      setBusy(true);
      try {
        const list = await loadOrders(client, waiting);
        setOrders(list);
        setFromPhone(false);
        loadToMake(client, list.filter((o) => !readyToPack(o) || o.short)).then(setToMake).catch((e) => setToMake(orKeep(e, [])));
        if (!waiting) await AsyncStorage.setItem(copyKey(db), JSON.stringify(list));
        return;
      } catch (e) {
        setError(`Couldn’t read orders from Odoo. ${why(e)}`);
      } finally {
        setBusy(false);
      }
    }
    try {
      const raw = await AsyncStorage.getItem(copyKey(db));
      if (raw) {
        setOrders(JSON.parse(raw) as Order[]);
        setFromPhone(true);
      }
    } catch {
      // No copy.
    }
  }, [client, db, offline, waiting]);

  useEffect(() => {
    load();
  }, [load]);

  // From an alert: open the delivery of one sale order (by its name, like S00012).
  const saleName = go && go.startsWith('sale:') ? go.slice(5) : '';
  useEffect(() => {
    if (saleName && orders && !open) {
      const found = orders.find((x) => x.origin === saleName);
      if (found) setOpen(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleName, orders]);

  // From the Sell page: open one order's packing step straight away.
  const packId = go && go.startsWith('pack:') ? Number(go.slice(5)) : 0;
  useEffect(() => {
    if (packId && orders && !open) {
      const found = orders.find((x) => x.id === packId);
      if (found) setOpen(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId, orders]);

  if (board && !waiting) return <DeliveryBoardScreen start={go?.split(':')[1]} onWaiting={() => setWaiting(true)} onBack={() => setBoard(false)} onPack={(b) => { setBoard(false); const found = orders?.find((x) => x.id === b.id); if (found) setOpen(found); }} />;

  if (open)
    return (
      <PackOrder
        order={open}
        onBack={() => {
          if (packId) {
            router.canGoBack() ? router.back() : router.replace('/');
            return;
          }
          setOpen(null);
          load();
        }}
      />
    );

  return (
    <Screen title={waiting ? 'Waiting for stock' : 'Website orders'} testID="orders-screen">
      {fromPhone ? <Body muted>No signal. Showing what the phone saw last.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!orders ? <Body muted>{busy ? 'Loading…' : 'Nothing to show yet. Connect to Odoo to load orders.'}</Body> : null}
      {orders && !orders.length ? <Body muted>Nothing to pack right now. Orders from the online shop show here as soon as they are ready to pack. Tap Refresh to look again.</Body> : null}
      {waiting && orders?.length && !orders.some((o) => !readyToPack(o)) ? <Body muted>Nothing needs product right now.</Body> : null}
      {(waiting ? orders?.filter((o) => !readyToPack(o)) : orders)?.map((o) => (
        <ListRow key={o.id} title={o.customer || o.origin || o.name} detail={`${o.origin || o.name} · ${o.pickup ? 'Pickup' : 'Delivery'}${o.date ? ` · ${niceDay(o.date)}` : ''}`} tag={{ label: o.short && o.state === 'assigned' ? 'Needs product' : stateWords(o.state), tone: readyToPack(o) ? 'good' : 'warn' }} onPress={() => setOpen(o)} testID={`order-${o.id}`} />
      ))}
      {toMake.length ? (
        <Card title="What to make" testID="to-make">
          <Body muted>These orders are waiting on product. Add one to the planned batches on Make, or tap it to start a batch now with the amount filled in.</Body>
          {toMake.map((m) => (
            <View key={m.productId} style={{ gap: 8 }}>
              <Row title={m.short > 0 ? `${fmtQty(m.short)} ${m.name}` : m.name} detail={`Waiting orders need ${fmtQty(m.need)}, ${fmtQty(m.free)} free${m.planned > 0 ? `, ${fmtQty(m.planned)} already planned` : ''}`} onPress={() => router.push(makeLink(m.productId, m.short > 0 ? m.short : m.planned))} testID={`tomake-${m.productId}`} />
              {m.short > 0 && !planned[m.productId] ? <Button label="Add to planned batches" kind="main" onPress={() => addToPlan(m)} testID={`tomake-plan-${m.productId}`} /> : <Body muted>Already in the planned batches ✓</Body>}
            </View>
          ))}
        </Card>
      ) : null}
      <Button label="Refresh" kind="plain" onPress={load} busy={busy} />
    </Screen>
  );
}

interface Planned {
  line: PackLine;
  picks: LotPick[];
  short: number;
  /** The batches on the shelves, for changing which one is taken. */
  stock: LotStock[];
}

/** Pick which batches an order line is taken from, and how much from each. */
function LotSheet({ item, onSave, onClose }: { item: Planned; onSave: (picks: LotPick[], short: number) => void; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<number, number>>(() => Object.fromEntries(item.picks.map((p) => [p.lotId, p.qty])));
  const total = item.stock.reduce((n, s) => n + (amounts[s.lotId] ?? 0), 0);
  const left = Math.round((item.line.qty - total) * 1000) / 1000;
  const set = (s: LotStock, v: number) => setAmounts((a) => ({ ...a, [s.lotId]: Math.max(0, Math.min(v, s.qty)) }));
  return (
    <Sheet title={`Which batch? ${item.line.name}`} onClose={onClose} testID="lot-sheet">
      <Body>{`Need ${fmtQty(item.line.qty)}. ${left > 0 ? `${fmtQty(left)} still to choose.` : left < 0 ? `${fmtQty(-left)} too many.` : 'All chosen.'}`}</Body>
      {item.stock.map((s) => {
        const n = amounts[s.lotId] ?? 0;
        return (
          <View key={s.lotId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Body>{`Batch ${s.lot}`}</Body>
              <Body muted>{`${fmtQty(s.qty)} on the shelf${s.useBy ? `, use by ${niceDay(s.useBy)}` : ''}`}</Body>
            </View>
            <MiniButton label="−" accessibilityLabel={`Less from ${s.lot}`} onPress={() => set(s, n - 1)} disabled={n <= 0} testID={`lot-less-${s.lotId}`} />
            <View style={{ minWidth: 36, alignItems: 'center' }}><Body>{fmtQty(n)}</Body></View>
            <MiniButton label="+" accessibilityLabel={`More from ${s.lot}`} onPress={() => set(s, n + 1)} disabled={n >= s.qty || left <= 0} testID={`lot-more-${s.lotId}`} />
          </View>
        );
      })}
      <Button label="Use this" disabled={left < 0 || total <= 0} testID="lot-use" onPress={() => { const r = picksFromAmounts(item.stock, amounts, item.line.qty); onSave(r.picks, r.short); }} />
      <Button label="Back to the suggestion" kind="plain" onPress={() => { const r = oldestFirst(item.stock, item.line.qty); onSave(r.picks, r.short); }} testID="lot-reset" />
    </Sheet>
  );
}

function PackOrder({ order, onBack }: { order: Order; onBack: () => void }) {
  const { client, offline: noSignal } = useOdoo();
  const { save } = useQueue();
  const [plan, setPlan] = useState<Planned[] | null>(null);
  // What is typed stays when signal goes or comes back.
  const offline = useSteady(noSignal, !!plan);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [free, setFree] = useState<Map<number, number>>(new Map());
  const [editing, setEditing] = useState<number | null>(null);

  useEffect(() => {
    if (!client || offline) return;
    // Delivery or pickup is whatever the order says in Odoo.
    loadCheckout(client, order.id).then(setCheckout);
    (async () => {
      try {
        const lines = await loadPackLines(client, order.id);
        setFree(await loadFree(client, lines.map((l) => l.productId)));
        const out: Planned[] = [];
        for (const line of lines) {
          const stock = await loadLotStock(client, line.productId);
          // Products with no batch numbers are packed as Odoo set them aside.
          const r = stock.length ? oldestFirst(stock, line.qty) : { picks: [], short: 0 };
          out.push({ line, ...r, stock });
        }
        setPlan(out);
      } catch (e) {
        setError(`Couldn’t read this order from Odoo. ${why(e)}`);
      }
    })();
  }, [client, offline, order.id]);

  const ready = readyToPack(order) && !!plan && !note;
  return (
    <Screen title={order.customer || order.origin || order.name} testID="pack-screen">
      <Chip label={`${order.origin || order.name} · ${order.short && order.state === 'assigned' ? 'Needs product' : stateWords(order.state)}`} />
      {offline ? <Body muted>No signal. Packing needs the batch list from Odoo, so open this order again with signal.</Body> : null}
      {!readyToPack(order) ? <Body muted>This order needs product first, so it can’t be packed yet.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {plan?.some((x) => x.picks.some((p) => p.expired)) ? <ErrorText>One of these batches is past its use-by date. Check it before you pack it, and fix the date in Odoo if it was a typing mistake.</ErrorText> : null}
      <Card title="Pack these">
        {!plan ? <Body muted>{offline ? '' : 'Loading…'}</Body> : null}
        {plan?.map(({ line, picks, short, stock }) => (
          <Row
            key={line.moveId}
            onPress={stock.length && readyToPack(order) && !note ? () => setEditing(line.moveId) : undefined}
            title={`${fmtQty(line.qty)} ${line.name}`}
            detail={
              picks.length
                ? `Take: ${picks.map((p) => `${fmtQty(p.qty)} from batch ${p.lot}${p.useBy ? ` (use by ${p.useBy}${p.expired ? ', EXPIRED' : ''})` : ''}`).join(', ')}${short ? `. Short by ${fmtQty(short)}.` : ''}`
                : readyToPack(order)
                  ? 'No batch numbers on this product.'
                  : shortWords(line.qty, free.get(line.productId)) || 'No batch numbers on this product.'
            }
            testID={`line-${line.moveId}`}
          />
        ))}
        {!readyToPack(order)
          ? plan?.map(({ line }) => {
              const short = makeShort(line.qty, free.get(line.productId));
              return short > 0 ? <Button key={line.moveId} label={`Make a batch for this: ${fmtQty(short)} ${line.name}`} kind="plain" onPress={() => router.push(makeLink(line.productId, short))} testID={`make-${line.moveId}`} /> : null;
            })
          : null}
      </Card>
      {plan && readyToPack(order) && plan.some((x) => x.stock.length) ? <Body muted>Taking from a different batch? Tap the line to change it or split it.</Body> : null}
      {editing !== null && plan?.find((x) => x.line.moveId === editing) ? (
        <LotSheet
          item={plan.find((x) => x.line.moveId === editing)!}
          onClose={() => setEditing(null)}
          onSave={(picks, short) => {
            setPlan((p) => p && p.map((x) => (x.line.moveId === editing ? { ...x, picks, short } : x)));
            setEditing(null);
          }}
        />
      ) : null}
      {checkout ? <Body>{`${checkout.how === 'pickup' ? 'Pickup' : 'Delivery'} (set in Odoo): ${checkout.label}`}</Body> : null}
      {note ? <Body>{note}</Body> : null}
      <Button
        label="Pack"
        disabled={!ready || plan.some((p) => p.short > 0)}
        busy={busy}
        testID="hand-over"
        onPress={async () => {
          if (!plan) return;
          setBusy(true);
          setError('');
          try {
            let queued = false;
            for (const change of handOverChanges(order, plan)) if ((await save(change)).status === 'queued') queued = true;
            if (queued) {
              setNote('Saved on the phone. It goes to Odoo when signal is back.');
              setTimeout(onBack, 1500);
            } else onBack();
          } catch (e) {
            setError(`Odoo said no: ${why(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button label="Back to orders" kind="plain" onPress={onBack} />
    </Screen>
  );
}
