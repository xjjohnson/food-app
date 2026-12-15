import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ColumnChart, LineChart, PairBars, SplitBar } from '../components/charts';
import { loadMoney } from '../lib/money';
import { loadBillsDue, loadCash } from '../lib/moneyReports';
import { useBrand } from '../lib/useBrand';
import { Body, Card, ErrorText, Field, Row, Screen, Segments, useUi } from '../components/ui';
import { Button } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { BreakEvenProduct, bestFirst, changePct, loadDaily, thin, breakEvenUnits, findForBreakEven, loadSold, loadStockValue, loadYears, Range, RANGES, rangeDays, slowest, SoldRow, StockValue } from '../lib/reports';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { BillsPage, CashPage, ExpensePage, PacketPage, ShareCsv, TaxPage } from './MoneyPages';
import { soldCells } from '../lib/packet';
import { currencySymbol } from '../lib/lookup';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
// The company's currency sign from Odoo, set once it is read (see ReportsScreen).
let currencySign = '$';
const money = (n: number) => `${n < 0 ? '-' : ''}${currencySign}${Math.abs(n).toFixed(2)}`;
const fmtQty = (n: number) => String(Math.round(n * 100) / 100);
const qty = (n: number) => String(Math.round(n * 100) / 100);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Tab = 'menu' | 'sales' | 'profit' | 'stock' | 'years' | 'even' | 'tax' | 'cash' | 'bills' | 'expense' | 'packet';

/** Owner reports. Odoo's own numbers, side by side; nothing is worked out here beyond adding up. */
export function ReportsScreen() {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const s = useUi();
  const { colors } = useBrand();
  const [tab, setTab] = useState<Tab>('menu');
  const [range, setRange] = useState<Range>('month');
  const [sold, setSold] = useState<SoldRow[] | null>(null);
  const [slow, setSlow] = useState<{ name: string; units: number }[]>([]);
  const [stock, setStock] = useState<StockValue | null>(null);
  const [years, setYears] = useState<{ year: number; thisYear: number[]; lastYear: number[] } | null>(null);
  const [section, setSection] = useState<'reports' | 'money'>('reports');
  const [daily, setDaily] = useState<number[]>([]);
  const [prevSame, setPrevSame] = useState<number | null>(null);
  const [owe, setOwe] = useState<number | null>(null);
  const [due, setDue] = useState<{ total: number; late: number } | null>(null);
  const [cash, setCash] = useState<{ inn: number; out: number } | null>(null);
  const [error, setError] = useState('');
  const [, setSign] = useState('');
  useEffect(() => {
    if (!client || offline) return;
    currencySymbol(client, client.session.companyId).then((x) => { if (x) { currencySign = x; setSign(x); } }).catch(() => undefined);
  }, [client, offline]);
  const back = () => setTab('menu');
  useInnerBack(tab !== 'menu' ? back : null);

  useEffect(() => {
    if (!client || offline || !roles.owner) return;
    setError('');
    const run = async () => {
      try {
        if (tab === 'sales' || tab === 'profit' || tab === 'menu') {
          const { from, to } = rangeDays(tab === 'menu' ? 'month' : range);
          const rows = await loadSold(client, from, to);
          setSold(rows);
          setSlow(tab === 'sales' ? await slowest(client, rows) : []);
          if (tab !== 'profit') {
            setDaily(await loadDaily(client, from, to));
            const now = new Date();
            if (tab === 'menu' && range === 'month') {
              const last = await loadDaily(client, rangeDays('lastmonth').from, rangeDays('lastmonth').to);
              setPrevSame(last.slice(0, now.getDate()).reduce((a, b) => a + b, 0));
            } else setPrevSame(null);
          }
          if (tab === 'menu') {
            const [out, bills, cashRows] = await Promise.all([loadMoney(client, 'out', {}), loadBillsDue(client), loadCash(client, 'month')]);
            setOwe(out.filter((r) => !r.paid && r.state === 'posted').reduce((a, r) => a + r.left, 0));
            setDue({ total: bills.reduce((a, r) => a + r.left, 0), late: bills.filter((r) => (r.late ?? 0) > 0).length });
            setCash({ inn: cashRows.reduce((a, r) => a + r.cashIn, 0), out: cashRows.reduce((a, r) => a + r.cashOut, 0) });
          }
        } else if (tab === 'stock') setStock(await loadStockValue(client));
        else if (tab === 'years') setYears(await loadYears(client));
      } catch (e) {
        setError(`Couldn’t read the report from Odoo. ${why(e)}`);
      }
    };
    run();
  }, [client, offline, roles.owner, tab, range]);

  if (!roles.owner)
    return (
      <Screen title="Reports" testID="reports-screen">
        <Body>Only the owner can open reports.</Body>
      </Screen>
    );

  const best = sold ? bestFirst(sold) : [];
  const pages: Partial<Record<Tab, React.ReactElement>> = {
    tax: <TaxPage onBack={back} />,
    cash: <CashPage onBack={back} />,
    bills: <BillsPage onBack={back} />,
    expense: <ExpensePage onBack={back} />,
    packet: <PacketPage onBack={back} />,
  };
  if (pages[tab]) return pages[tab]!;
  if (tab === 'menu') {
    const total = best.reduce((n, r) => n + r.sales, 0);
    const units = best.reduce((n, r) => n + r.units, 0);
    const pct = prevSame !== null ? changePct(total, prevSame) : null;
    const tile = (letter: string, title: string, detail: string, go: Tab) => (
      <Pressable key={go} onPress={() => setTab(go)} accessibilityRole="button" accessibilityLabel={title} testID={`rep-${go}`} style={{ flexBasis: '47%', flexGrow: 1 }}>
        <Card>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.onAccent, fontWeight: '800' }}>{letter}</Text></View>
          <Text style={[s.rowTitle, { fontSize: 16 }]}>{title}</Text>
          <Text style={[s.muted, { fontSize: 13 }]}>{detail}</Text>
        </Card>
      </Pressable>
    );
    const stat = (label: string, value: string, bg: string, note?: string, id?: string) => (
      <View testID={id} style={{ flex: 1, borderRadius: 14, padding: 12, backgroundColor: bg, gap: 2 }}>
        <Text style={s.muted}>{label}</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{value}</Text>
        {note ? <Text style={[s.muted, { fontSize: 13 }]}>{note}</Text> : null}
      </View>
    );
    return (
      <Screen title="Money and reports" testID="reports-screen">
        <Segments value={section} onChange={setSection} options={[{ id: 'reports', label: 'Reports' }, { id: 'money', label: 'Money' }]} testID="rep-section" />
        {section === 'reports' ? (
          <>
            <Card title="This month" testID="report-numbers">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontSize: 34, fontWeight: '800', color: colors.text }} testID="numbers-sold">{money(total)}</Text>
                {pct !== null ? <Text style={{ fontWeight: '800', color: pct >= 0 ? colors.ok : colors.stop }}>{`${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}%`}</Text> : null}
              </View>
              <LineChart values={thin(daily)} testID="numbers-line" />
              <Text style={s.muted} testID="numbers-units">{`${fmtQty(units)} units out · sold each day${pct !== null ? ' · compared with the same days last month' : ''}`}</Text>
            </Card>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {tile('S', 'Sales', 'Best and slowest', 'sales')}
              {tile('P', 'Profit', 'Cost and margin', 'profit')}
              {tile('$', 'Stock value', 'On the shelves', 'stock')}
              {tile('Y', 'Year vs last', 'Month by month', 'years')}
            </View>
            <Row title="Break-even" detail="Units to cover a cost" onPress={() => setTab('even')} testID="rep-even" />
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {stat('Customers owe', owe === null ? '…' : money(owe), colors.tint, undefined, 'money-owe')}
              {stat('Bills due', due ? money(due.total) : '…', colors.warnBg, due && due.late ? `${due.late} late` : undefined, 'money-due')}
            </View>
            {cash ? (
              <Card title="Where the money went (this month)" testID="money-split">
                <SplitBar a={cash.inn} b={cash.out} />
                <Row title="In" value={money(cash.inn)} />
                <Row title="Out" value={money(cash.out)} />
                <Row title="Left" value={money(cash.inn - cash.out)} />
              </Card>
            ) : null}
            <Row title="Bills due" detail={due && due.late ? `${due.late} late` : 'Unpaid bills, late ones marked'} onPress={() => setTab('bills')} testID="rep-bills" />
            <Row title="Cash in and out" detail="This month" onPress={() => setTab('cash')} testID="rep-cash" />
            <Row title="Sales tax" detail="As Odoo booked it" onPress={() => setTab('tax')} testID="rep-tax" />
            <Row title="Add an expense" detail="With a receipt photo" onPress={() => setTab('expense')} testID="rep-expense" />
            <Row title="Accountant packet" detail="One file for the month" onPress={() => setTab('packet')} testID="rep-packet" />
          </>
        )}
      </Screen>
    );
  }
  return (
    <Screen title="Reports" testID="reports-screen">
      {offline ? <Body muted>No signal. Reports need Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <View testID={`rep-${tab}-page`} />
      {!error && !offline && ((tab === 'stock' && !stock) || (tab === 'years' && !years) || ((tab === 'sales' || tab === 'profit') && !sold)) ? <Body muted>Loading…</Body> : null}
      {tab === 'sales' || tab === 'profit' ? <Segments value={range} onChange={setRange} options={RANGES} testID="reports-range" /> : null}

      {tab === 'sales' && sold ? (
        <>
          <Card title="Sold each day" testID="report-daily">
            <LineChart values={thin(daily)} />
          </Card>
          <Card title="Best sellers" testID="report-best">
            {best.length ? best.slice(0, 10).map((r) => <Row key={r.productId} title={r.name} detail={`${money(r.sales)} sold`} value={`${qty(r.units)}`} />) : <Body muted>Nothing sold in this time.</Body>}
          </Card>
          <Card title="Slowest sellers" testID="report-slow">
            {slow.map((r) => (
              <Row key={r.name} title={r.name} value={qty(r.units)} />
            ))}
          </Card>
        </>
      ) : null}

      {tab === 'profit' && sold ? (
        <>
          <Card title="Sold against cost" testID="report-profit-bars">
            {best.length ? (
              best.slice(0, 5).map((r) => (
                <View key={r.productId} style={{ gap: 4 }}>
                  <Text style={[s.rowTitle, { fontSize: 15 }]}>{r.name}</Text>
                  <PairBars top={r.sales} bottom={r.cost * r.units} max={Math.max(...best.slice(0, 5).map((x) => Math.max(x.sales, x.cost * x.units)))} />
                </View>
              ))
            ) : (
              <Body muted>Nothing sold in this time.</Body>
            )}
            <Text style={s.muted}>Purple is what sold. Orange is Odoo’s cost for each unit, added up for the units sold.</Text>
          </Card>
          <Card title="Price, cost and units" testID="report-profit">
            <Body muted>Sales are Odoo’s own totals. Cost is each product’s Cost in Odoo today.</Body>
            {best.map((r) => (
              <Row key={r.productId} title={r.name} detail={`Sold ${money(r.sales)} · cost each ${money(r.cost)}${r.margin !== null ? ` · Odoo margin ${money(r.margin)}` : ''}`} value={`${qty(r.units)} units`} />
            ))}
          </Card>
        </>
      ) : null}

      {tab === 'stock' && stock ? (
        stock.known ? (
          <Card title={`Stock value ${money(stock.total)}`} testID="report-stock">
            {stock.rows.map((r) => (
              <Row key={r.name} title={r.name} detail={`${qty(r.qty)} on hand`} value={money(r.value)} />
            ))}
          </Card>
        ) : (
          <Body muted>This Odoo does not give a value on stock lines. Turn on Automated inventory valuation in Odoo, then try again.</Body>
        )
      ) : null}

      {tab === 'years' && years ? (
        <>
          <Card title={`${years.year} and ${years.year - 1}, sold by month`} testID="report-years">
            <ColumnChart now={years.thisYear} before={years.lastYear} labels={MONTHS.map((m) => m.charAt(0))} />
            <Text style={s.muted}>{`Dark is ${years.year}. Light is ${years.year - 1}.`}</Text>
          </Card>
          <Card>
            <Row title="Whole year" detail={`${years.year - 1}: ${money(years.lastYear.reduce((a, b) => a + b, 0))}`} value={money(years.thisYear.reduce((a, b) => a + b, 0))} />
          </Card>
          <Card title="Month by month">
            {MONTHS.map((m, i) => (
              <Row key={m} title={m} detail={`${years.year - 1}: ${money(years.lastYear[i]!)}`} value={money(years.thisYear[i]!)} />
            ))}
          </Card>
        </>
      ) : null}

      {tab === 'even' ? <BreakEven /> : null}
      {tab === 'sales' && sold?.length ? <ShareCsv name="sales-by-product" cells={soldCells(best)} /> : null}
      {tab === 'profit' && sold?.length ? <ShareCsv name="profit-by-product" cells={soldCells(best)} /> : null}
      <Button label="Back" kind="plain" onPress={back} />
    </Screen>
  );
}

function BreakEven() {
  const { client, offline } = useOdoo();
  const [text, setText] = useState('');
  const [found, setFound] = useState<BreakEvenProduct[]>([]);
  const [pick, setPick] = useState<BreakEvenProduct | null>(null);
  const [fixed, setFixed] = useState('');

  useEffect(() => {
    if (!client || offline || pick) return;
    const t = setTimeout(() => findForBreakEven(client, text).then(setFound).catch(() => undefined), 250);
    return () => clearTimeout(t);
  }, [client, offline, text, pick]);

  if (!pick)
    return (
      <Card title="Break-even" testID="report-even">
        <Body muted>How many units of a product cover a cost you type, like a market fee.</Body>
        <Field label="Find a product" value={text} onChangeText={setText} testID="even-search" />
        {found.map((p) => (
          <Row key={p.id} title={p.name} detail={`Price ${money(p.price)} · cost ${money(p.cost)}`} onPress={() => setPick(p)} testID={`even-${p.id}`} />
        ))}
      </Card>
    );
  const units = breakEvenUnits(Number(fixed.replace(',', '.')), pick.price, pick.cost);
  return (
    <Card title={pick.name} testID="report-even-result">
      <Row title="Price (Odoo)" value={money(pick.price)} />
      <Row title="Cost (Odoo)" value={money(pick.cost)} />
      <Field label="Cost to cover (for example the market fee)" value={fixed} onChangeText={setFixed} keyboardType="decimal-pad" testID="even-fixed" />
      {fixed && units === null ? <Body>The price is not above the cost, so it never covers the cost.</Body> : null}
      {units !== null ? <Body>{`About ${units} units. Before tax, a count only.`}</Body> : null}
      <Row title="Pick another product" onPress={() => { setPick(null); setFixed(''); }} testID="even-other" />
    </Card>
  );
}
