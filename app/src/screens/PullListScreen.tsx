import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Screen, Segments } from '../components/ui';
import { fmtQty } from '../lib/production';
import { loadPull, PullData, PullFilter, pullOrders, PullRow, pullRows, toggleRow } from '../lib/pullList';
import { useBrand } from '../lib/useBrand';
import { useCachedLoad } from '../lib/useCachedLoad';
import { useOdoo } from '../lib/useOdoo';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const ticksKey = (db: string) => `pull/ticks/${db}`;

/** Everything to take off the shelf for the orders to pack, added up, with a tick for each. */
export function PullListScreen() {
  const { client, db, offline } = useOdoo();
  const { data, error, refreshing, reload } = useCachedLoad<PullData>('sell/pull-list', () => loadPull(client!), [client], { enabled: !!client });
  const [filter, setFilter] = useState<PullFilter>('all');
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!db) return;
    AsyncStorage.getItem(ticksKey(db))
      .then((raw) => raw && setTicks(new Set(JSON.parse(raw) as string[])))
      .catch(() => undefined);
  }, [db]);
  const rows = useMemo(() => (data ? pullRows(data, filter, ticks) : []), [data, filter, ticks]);
  const count = (f: PullFilter) => (data ? pullOrders(data, f).length : 0);
  const toggle = (row: PullRow) => {
    if (!data) return;
    const next = toggleRow(data, ticks, row);
    setTicks(next);
    if (db) AsyncStorage.setItem(ticksKey(db), JSON.stringify([...next])).catch(() => undefined);
  };
  const n = count(filter);
  return (
    <Screen title="Pull list" testID="pull-screen" onRefresh={reload}>
      {offline ? <Body muted>{data ? 'No signal. Showing what the phone saw last.' : 'No signal. The list comes from Odoo, so it shows when the phone is back online.'}</Body> : null}
      {error && !offline ? <ErrorText>{`Couldn’t read the orders from Odoo. ${why(error)}`}</ErrorText> : null}
      {!data && refreshing ? <Body muted>Loading…</Body> : null}
      {data && data.orders.length ? (
        <>
          <Body muted>{`For ${n} ${n === 1 ? 'order' : 'orders'} to pack. Tap a line when it is off the shelf.`}</Body>
          <Segments<PullFilter>
            options={[
              { id: 'all', label: `All (${count('all')})` },
              { id: 'due', label: `Due today (${count('due')})` },
              { id: 'pickup', label: `Pickups (${count('pickup')})` },
            ]}
            value={filter}
            onChange={setFilter}
            testID="pull-filter"
          />
        </>
      ) : null}
      {rows.length ? (
        <Card testID="pull-rows">
          {rows.map((r, i) => (
            <PullLine key={r.productId} row={r} first={i === 0} onPress={() => toggle(r)} />
          ))}
        </Card>
      ) : null}
      {data && !rows.length ? <Body muted>{data.orders.length ? 'Nothing to pull for these.' : 'Nothing to pull. No orders are ready to pack.'}</Body> : null}
      {rows.length ? <Button label="Start packing ›" onPress={() => (router.canGoBack() ? router.back() : router.replace('/sell'))} testID="pull-pack" /> : null}
      {rows.length ? <Body muted>Ticks stay on this phone. Stock changes in Odoo when an order is packed.</Body> : null}
    </Screen>
  );
}

function PullLine({ row, first, onPress }: { row: PullRow; first: boolean; onPress: () => void }) {
  const { colors } = useBrand();
  const short = row.onShelf !== null && row.onShelf < row.qty && !row.done;
  const detail = short
    ? `Only ${fmtQty(Math.max(0, row.onShelf!))} on the shelf, ${fmtQty(row.qty - Math.max(0, row.onShelf!))} short`
    : [`${row.orders} ${row.orders === 1 ? 'order' : 'orders'}`, row.onShelf === null ? '' : `${fmtQty(row.onShelf)} on the shelf`].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: row.done }}
      accessibilityLabel={`${fmtQty(row.qty)} ${row.name}`}
      testID={`pull-${row.productId}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8, borderTopWidth: first ? 0 : 1, borderTopColor: colors.line, opacity: row.done ? 0.5 : 1 }}
    >
      <View style={{ width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', backgroundColor: row.done ? colors.accent : 'transparent' }}>
        {row.done ? <Text style={{ color: colors.onAccent, fontSize: 15, fontWeight: '800' }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text, textDecorationLine: row.done ? 'line-through' : 'none' }}>{row.name}</Text>
        <Text style={{ fontSize: 14, color: short ? colors.stop : colors.muted, fontWeight: short ? '700' : '400' }}>{detail}</Text>
        {row.pulled > 0 && !row.done ? <Text style={{ fontSize: 14, color: colors.muted }}>{`${fmtQty(row.pulled)} already pulled`}</Text> : null}
      </View>
      <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>{fmtQty(row.qty)}</Text>
    </Pressable>
  );
}
