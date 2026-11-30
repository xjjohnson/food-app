import { useEffect, useMemo, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen, Segments, SwitchRow } from '../components/ui';
import { categoryLabel } from '../lib/productHub';
import { loadShop, ShopRow, shopSwitch } from '../lib/shop';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Show = 'all' | 'on' | 'off';
const SHOW: { id: Show; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'on', label: 'On website' },
  { id: 'off', label: 'Off' },
];

/** Finished products, grouped by category (raw materials left out). */
export function groupShop(rows: ShopRow[], text: string, show: Show): { name: string; items: ShopRow[] }[] {
  const q = text.trim().toLowerCase();
  const map = new Map<string, ShopRow[]>();
  for (const r of rows) {
    if (/raw material/i.test(r.category)) continue;
    if (show === 'on' && !r.onShop) continue;
    if (show === 'off' && r.onShop) continue;
    if (q && !r.name.toLowerCase().includes(q)) continue;
    const k = categoryLabel(r.category);
    map.set(k, [...(map.get(k) ?? []), r]);
  }
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, items]) => ({ name, items }));
}

/** Owner page: switch products on or off the online shop. Each switch is saved to Odoo through the queue. */
export function WebsiteScreen({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [rows, setRows] = useState<ShopRow[] | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [openCats, setOpenCats] = useState<string[]>([]);

  useEffect(() => {
    if (!client || offline) return;
    loadShop(client).then(setRows).catch((e) => setError(`Couldn’t read the products. ${why(e)}`));
  }, [client, offline]);

  const groups = useMemo(() => groupShop(rows ?? [], text, show), [rows, text, show]);
  const searching = text.trim().length > 0;
  const toggle = (n: string) => setOpenCats((o) => (o.includes(n) ? o.filter((x) => x !== n) : [...o, n]));

  const flip = async (r: ShopRow, v: boolean) => {
    setError('');
    setNote('');
    try {
      const out = await save(shopSwitch(r.id, r.name, 'is_published', v));
      setRows((list) => list?.map((x) => (x.id === r.id ? { ...x, onShop: v } : x)) ?? null);
      if (out.status === 'queued') setNote('Saved on the phone. It goes to Odoo when signal is back.');
    } catch (e) {
      setError(`Odoo would not take that. ${why(e)}`);
    }
  };

  return (
    <Screen title="Website" subtitle="Which products are on the online shop" testID="website-screen">
      {offline && !rows ? <Body muted>No signal. The list needs Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Field label="Search" placeholder="Product name" value={text} onChangeText={setText} testID="website-search" />
      <Segments options={SHOW} value={show} onChange={setShow} testID="website-filter" />
      {rows && !groups.length ? <Body muted>No products match.</Body> : null}
      {groups.map((g) => {
        const isOpen = searching || show !== 'all' || openCats.includes(g.name);
        const on = g.items.filter((i) => i.onShop).length;
        return (
          <Card key={g.name} testID={`website-cat-${g.name}`}>
            <Row title={g.name} value={`${on} of ${g.items.length} on  ${isOpen ? '⌃' : '⌄'}`} onPress={() => toggle(g.name)} testID={`website-toggle-${g.name}`} />
            {isOpen ? g.items.map((p) => <SwitchRow key={p.id} title={p.name} detail={`$${p.price.toFixed(2)}`} value={p.onShop} onChange={(v) => flip(p, v)} testID={`website-switch-${p.id}`} />) : null}
          </Card>
        );
      })}
      <Body muted>On means customers can see and buy it on the shop. Prices come from Odoo.</Body>
      <Button label="Back" kind="plain" onPress={onBack} testID="website-back" />
    </Screen>
  );
}
