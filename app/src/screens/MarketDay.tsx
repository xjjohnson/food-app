import { cash, niceDay } from '../lib/format';
import { isNoSignal, orKeep } from '../lib/odoo';
import { localDay } from '../lib/dates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SwitchRow } from '../components/ui';
import { loadSettings, settingChange } from '../lib/appSettings';
import { DaySheetRow, loadDaySheet, loadResults, loadSessions, marketKey, Session, SessionResults, takeFromLine, takeToLine, TakeRow, totalsFromLine, totalsKey, totalsMatch, totalsToLine, sellThrough } from '../lib/marketDay';
import { eventChange, eventOnDay, loadNote, noteChange } from '../lib/recordNotes';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useProductSearch } from './StockExtras';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = cash;
const qty = (n: number) => String(Math.round(n * 100) / 100);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function Page({ title, onBack, children, testID }: { title: string; onBack: () => void; children: React.ReactNode; testID: string }) {
  return (
    <Screen title={title} testID={testID}>
      {children}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

/**
 * One typed line kept in Odoo and on the phone, so counts made at the market
 * without signal are not lost. Saving goes through the offline queue. With a
 * record (an event) it is a note on that record; without one it is an Odoo
 * system setting. Lines saved before the change are still read.
 */
export function useTyped(key: string, on?: { model: string; id: number } | null) {
  const { client, db, offline } = useOdoo();
  const { save } = useQueue();
  const [value, setValue] = useState<string | undefined>(undefined);
  const local = `markettyped/v1/${db}/${on ? `${on.model}.${on.id}.` : ''}${key}`;
  const onModel = on?.model;
  const onId = on?.id;
  const shownFor = useRef('');
  useEffect(() => {
    let live = true;
    // Losing signal must not clear what is on screen; only another day or market does.
    if (shownFor.current === local && offline) return;
    if (shownFor.current !== local) setValue(undefined);
    const show = (v: string) => {
      shownFor.current = local;
      setValue(v);
    };
    (async () => {
      const mine = await AsyncStorage.getItem(local).catch(() => null);
      if (live && mine !== null) show(mine);
      if (client && !offline) {
        let theirs: string | undefined;
        try {
          if (onModel && onId) theirs = await loadNote(client, onModel, onId, key);
          if (theirs === undefined) theirs = (await loadSettings(client))[key];
        } catch (e) {
          if (isNoSignal(e) && shownFor.current === local) return;
          theirs = undefined;
        }
        if (live && mine === null) show(theirs ?? '');
      } else if (live && mine === null) show('');
    })();
    return () => {
      live = false;
    };
  }, [client, offline, key, local, onModel, onId]);
  const put = useCallback(
    async (line: string) => {
      await AsyncStorage.setItem(local, line);
      setValue(line);
      return save(onModel && onId ? noteChange(onModel, onId, key, line) : settingChange(key, line));
    },
    [local, key, save, onModel, onId],
  );
  return { value, put };
}

/** The Odoo event on this day, if there is one (so market day lines can be saved on it). Remembered on the phone for days without signal. */
export function useEventOnDay(day: string, version = 0): { id: number; name: string } | null {
  const { client, db, offline } = useOdoo();
  const [ev, setEv] = useState<{ id: number; name: string } | null>(null);
  const shownDay = useRef('');
  useEffect(() => {
    let live = true;
    if (shownDay.current !== day) setEv(null);
    shownDay.current = day;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const mem = `eventday/v1/${db}/${day}`;
    (async () => {
      if (!client || offline) {
        const saved = await AsyncStorage.getItem(mem).catch(() => null);
        if (live && saved) setEv(JSON.parse(saved));
        return;
      }
      try {
        const found = await eventOnDay(client, day);
        if (live) setEv(found);
        if (found) await AsyncStorage.setItem(mem, JSON.stringify(found)).catch(() => undefined);
      } catch (e) {
        if (live) setEv(orKeep(e, null));
      }
    })();
    return () => {
      live = false;
    };
  }, [client, db, offline, day, version]);
  return ev;
}

/**
 * Top of every market-day page: says which Odoo event the lists are saved on,
 * or, when there is none, makes one in a tap (name filled in, the day's date).
 */
export function EventCheck({ day, ev, onMade }: { day: string; ev: { id: number; name: string } | null; onMade: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setName(`Market day, ${day}`), [day]);
  if (ev)
    return (
      <Card testID="event-found">
        <Body>{`✓ ${ev.name}`}</Body>
        <Body muted>Your lists for this day are saved on this event.</Body>
      </Card>
    );
  if (!client || offline) return <Body muted>No signal and no event saved on the phone for this day. Entries will wait until the phone can check for one.</Body>;
  const begin = `${day} 06:00:00`;
  return (
    <Card title="No event for this day" testID="event-missing">
      <Body muted>Your lists are saved on an Odoo event. Make one now and carry on.</Body>
      <Field label="Event name" value={name} onChangeText={setName} testID="event-name" />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label="Make event and continue"
        busy={busy}
        disabled={!name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(day)}
        testID="event-make"
        onPress={async () => {
          setBusy(true);
          setError('');
          try {
            await save(eventChange(name.trim(), day));
            onMade();
          } catch (e) {
            setError(`Odoo would not make the event. ${why(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

export const NO_EVENT = 'There is no event for that day yet. Make one first in Make, Events, then save again.';

export function ResultsPage({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [list, setList] = useState<Session[] | null>(null);
  const [res, setRes] = useState<SessionResults | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (client && !offline) loadSessions(client).then(setList).catch((e) => setError(`Couldn’t read the markets. ${why(e)}`));
  }, [client, offline]);
  if (res)
    return (
      <Page title={`${res.session.register} ${niceDay(res.session.stop || res.session.start)}`} onBack={() => setRes(null)} testID="results-page">
        <Card title={`Sold ${money(res.total)}`} testID="results-total">
          <Row title="Orders" value={String(res.orders)} />
          {res.byWay.map((w) => (
            <Row key={w.way} title={w.way} value={money(w.amount)} />
          ))}
        </Card>
        <Card title="Best sellers">{res.best.length ? res.best.map((b) => <Row key={b.name} title={b.name} value={qty(b.qty)} />) : <Body muted>Nothing sold.</Body>}</Card>
        <Card title="Left in stock now">{res.leftovers.map((b) => <Row key={b.name} title={b.name} value={qty(b.onHand)} />)}</Card>
      </Page>
    );
  return (
    <Page title="Market results" onBack={onBack} testID="results-list">
      {error ? <ErrorText>{error}</ErrorText> : null}
      {offline ? <Body muted>No signal. Results need Odoo.</Body> : null}
      {list && !list.length ? <Body muted>No market days yet.</Body> : null}
      {list?.map((s) => (
        <Row
          key={s.id}
          title={`${s.register || s.name}`}
          detail={`${niceDay(s.stop || s.start)} · ${s.state === 'closed' ? 'closed' : 'open'}`}
          testID={`session-${s.id}`}
          onPress={async () => {
            try {
              setRes(await loadResults(client!, s));
            } catch (e) {
              setError(`Couldn’t read the results. ${why(e)}`);
            }
          }}
        />
      ))}
    </Page>
  );
}

export function DaySheetPage({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [sheet, setSheet] = useState<{ rows: DaySheetRow[]; dates: string[] } | null>(null);
  const [ticked, setTicked] = useState<Record<number, boolean>>({});
  const [error, setError] = useState('');
  useEffect(() => {
    if (client && !offline) loadDaySheet(client).then(setSheet).catch((e) => setError(`Couldn’t read past markets. ${why(e)}`));
  }, [client, offline]);
  return (
    <Page title="Market day sheet" onBack={onBack} testID="daysheet-page">
      <Body muted>What sold at the last markets and what is in stock now. Tick things as you pack them. The ticks stay on this phone.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {sheet && !sheet.rows.length ? <Body muted>No closed markets to learn from yet.</Body> : null}
      {sheet?.rows.map((r) => (
        <SwitchRow key={r.productId} title={r.name} detail={`Sold ${r.last.map(qty).join(' / ')} (newest first) · in stock ${qty(r.onHand)}`} value={!!ticked[r.productId]} onChange={(v) => setTicked({ ...ticked, [r.productId]: v })} testID={`bring-${r.productId}`} />
      ))}
    </Page>
  );
}

export function TakePage({ onBack }: { onBack: () => void }) {
  const [date, setDate] = useState(today());
  const [ver, setVer] = useState(0);
  const ev = useEventOnDay(date, ver);
  const { value, put } = useTyped(marketKey(date), ev ? { model: 'event.event', id: ev.id } : null);
  const [rows, setRows] = useState<TakeRow[]>([]);
  const [sold, setSold] = useState<Record<number, number>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const { client, offline } = useOdoo();
  const search = useProductSearch(true);
  useEffect(() => {
    if (value !== undefined) setRows(takeFromLine(value));
  }, [value]);
  useEffect(() => {
    if (!client || offline) return;
    loadDaySheetSold(client, date).then(setSold).catch(() => undefined);
  }, [client, offline, date]);
  const set = (i: number, patch: Partial<TakeRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Page title="Check out and check in" onBack={onBack} testID="take-page">
      <EventCheck day={date} ev={ev} onMade={() => setVer((v) => v + 1)} />
      <Body muted>Type what you take to the market, then what came back. Odoo’s stock is not changed here; fix stock with Count stock.</Body>
      <Field label="Market day (year-month-day)" value={date} onChangeText={setDate} testID="take-date" />
      {rows.map((r, i) => {
        const t = sellThrough(r, sold[r.productId] ?? 0);
        return (
          <Card key={r.productId} title={r.name}>
            <Field label="Took" value={r.out} onChangeText={(v) => set(i, { out: v })} keyboardType="decimal-pad" testID={`take-out-${r.productId}`} />
            <Field label="Came back" value={r.back} onChangeText={(v) => set(i, { back: v })} keyboardType="decimal-pad" testID={`take-back-${r.productId}`} />
            {r.out ? <Body>{`Left to sell ${qty(t.left)} · Odoo says sold ${qty(t.sold)}${r.back && t.gap !== 0 ? ` · ${qty(Math.abs(t.gap))} ${t.gap > 0 ? 'not rung up' : 'more than taken'}` : ''}`}</Body> : null}
          </Card>
        );
      })}
      <Field label="Add a product" value={search.text} onChangeText={search.setText} testID="take-search" />
      {search.text
        ? search.found.filter((p) => !rows.some((r) => r.productId === p.id)).map((p) => <Row key={p.id} title={p.name} onPress={() => { setRows([...rows, { productId: p.id, name: p.name, out: '', back: '' }]); search.setText(''); }} testID={`take-add-${p.id}`} />)
        : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Button
        label="Save"
        testID="take-save"
        onPress={async () => {
          try {
            if (client && !offline && !ev) return setError(NO_EVENT);
            const r = await put(takeToLine(rows));
            setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
          } catch (e) {
            setError(`Odoo would not take that. ${why(e)}`);
          }
        }}
      />
    </Page>
  );
}

/** Units rung up on one date, by product id, from the Point of Sale. */
async function loadDaySheetSold(c: NonNullable<ReturnType<typeof useOdoo>['client']>, date: string): Promise<Record<number, number>> {
  const sessions = (await loadSessions(c, 40)).filter((s) => localDay(s.stop || s.start) === date);
  const out: Record<number, number> = {};
  for (const s of sessions) {
    const orders = (await c.call('pos.order', 'search_read', [[['session_id', '=', s.id]]], { fields: ['id'] })) as { id: number }[];
    if (!orders.length) continue;
    const lines = (await c.call('pos.order.line', 'search_read', [[['order_id', 'in', orders.map((o) => o.id)]]], { fields: ['product_id', 'qty'] })) as { product_id: unknown; qty?: number }[];
    for (const l of lines) {
      const id = Array.isArray(l.product_id) ? (l.product_id[0] as number) : 0;
      if (id) out[id] = (out[id] ?? 0) + (l.qty ?? 0);
    }
  }
  return out;
}

export function TotalsPage({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const [date, setDate] = useState(today());
  const [ver, setVer] = useState(0);
  const ev = useEventOnDay(date, ver);
  const { value, put } = useTyped(totalsKey(date), ev ? { model: 'event.event', id: ev.id } : null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [ways, setWays] = useState<{ way: string; amount: number }[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (value !== undefined) setTyped(totalsFromLine(value));
  }, [value]);
  useEffect(() => {
    if (!client || offline) return;
    (async () => {
      const sessions = (await loadSessions(client, 40)).filter((s) => localDay(s.stop || s.start) === date);
      const by = new Map<string, number>();
      for (const s of sessions) for (const w of (await loadResults(client, s)).byWay) by.set(w.way, (by.get(w.way) ?? 0) + w.amount);
      setWays([...by.entries()].map(([way, amount]) => ({ way, amount })));
    })().catch(() => undefined);
  }, [client, offline, date]);
  return (
    <Page title="Day totals" onBack={onBack} testID="totals-page">
      <EventCheck day={date} ev={ev} onMade={() => setVer((v) => v + 1)} />
      <Body muted>Type the total your Cash App or Venmo shows for the day. It is checked against what Odoo has for that way to pay.</Body>
      <Field label="Market day (year-month-day)" value={date} onChangeText={setDate} testID="totals-date" />
      {ways.map((w) => (
        <Card key={w.way} title={w.way}>
          <Row title="Odoo total" value={money(w.amount)} />
          <Field label="Total in the app" value={typed[w.way] ?? ''} onChangeText={(v) => setTyped({ ...typed, [w.way]: v })} keyboardType="decimal-pad" testID={`totals-${w.way}`} />
          {typed[w.way] ? <Body>{totalsMatch(typed[w.way]!, w.amount) ? 'Matches.' : 'Does not match yet.'}</Body> : null}
        </Card>
      ))}
      {!ways.length ? <Body muted>No payments from Odoo for this day yet.</Body> : null}
      {note ? <Body>{note}</Body> : null}
      <Button
        label="Save"
        testID="totals-save"
        onPress={async () => {
          if (client && !offline && !ev) return setNote(NO_EVENT);
          const r = await put(totalsToLine(typed));
          setNote(r.status === 'queued' ? 'Saved on the phone.' : 'Saved in Odoo.');
        }}
      />
    </Page>
  );
}
