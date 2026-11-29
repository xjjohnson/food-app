import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, Segments } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { fmtQty } from '../lib/production';
import { categoryLabel, groupByCategory, loadProductList, PRODUCT_FILTERS, SELL_FILTERS, sellableCategoryNames, type ProductFilter, type ProductItem } from '../lib/productHub';
import { loadCategories, newCategoryChange } from '../lib/ingredientList';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';
import { ProductForm } from './ProductForm';

/** Small tags for a product row: For sale or Not for sale, and POS. */
function Tags({ p }: { p: ProductItem }) {
  const pill = (label: string, bg: string, fg: string) => (
    <View key={label} style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ alignItems: 'flex-end', gap: 3 }} testID={`tags-${p.id}`}>
      {p.canSell ? pill('For sale', '#D7EFE0', '#1C6B3A') : pill('Not for sale', '#E7E5EB', '#6B6874')}
      {p.inPos ? pill('POS', '#E6DBF3', '#4B2477') : null}
    </View>
  );
}

/** Every product in one list: search, filter, open one to see its hub, or add a new one. Owner only (it sits in Management). */
export function ProductsScreen({ onBack, sellOnly }: { onBack: () => void; sellOnly?: boolean }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const [filter, setFilter] = useState<ProductFilter>(sellOnly ? 'sold' : 'all');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ProductItem[] | null>(null);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [error, setError] = useState('');
  const { save } = useQueue();
  // Sell list only: categories open one at a time, and a person can add one.
  const [openCats, setOpenCats] = useState<string[]>([]);
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [made, setMade] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [catNote, setCatNote] = useState('');
  const [catTick, setCatTick] = useState(0);
  useInnerBack(open !== null ? () => setOpen(null) : null);

  useEffect(() => {
    if (!client || offline || open !== null) return;
    setError('');
    const t = setTimeout(() => {
      loadProductList(client, filter, text)
        .then(setRows)
        .catch((e) => setError(`Couldn’t read the products from Odoo. ${e instanceof Error ? e.message : String(e)}`));
    }, 250);
    return () => clearTimeout(t);
  }, [client, offline, filter, text, open]);

  useEffect(() => {
    if (!sellOnly || !client || offline) return;
    loadCategories(client).then(setCats).catch(() => undefined);
  }, [sellOnly, client, offline, catTick]);

  const addCategory = async () => {
    const n = newName.trim();
    if (!n) return;
    setCatNote('');
    const parent = cats.find((c) => /^all$/i.test(c.name.trim()))?.id ?? null;
    try {
      await save(newCategoryChange(n, parent));
      setMade((m) => [...m, n]);
      setOpenCats((o) => [...o, categoryLabel(n)]);
      setNewName('');
      setAdding(false);
      setCatNote(offline ? 'Saved on the phone. It goes to Odoo when there is signal.' : 'Category added.');
      setCatTick((t) => t + 1);
    } catch (e) {
      setCatNote(`Couldn’t add it. ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const toggle = (name: string) => setOpenCats((o) => (o.includes(name) ? o.filter((x) => x !== name) : [...o, name]));
  const groups = sellOnly && filter === 'sold' && !text.trim() && rows ? groupByCategory(rows, [...sellableCategoryNames(cats.map((c) => c.name)), ...made]) : null;

  if (!roles.owner && !sellOnly)
    return (
      <Screen title="Products">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );
  if (open === 'new') return <ProductForm onBack={() => setOpen(null)} />;
  if (open !== null) return <ProductForm templateId={open} onBack={() => setOpen(null)} />;

  return (
    <Screen title={sellOnly ? 'Products to sell' : 'Products'} subtitle={sellOnly ? 'Finished products you sell: change them or add new ones' : 'Every product, with its recipes, stock and batches'} testID={sellOnly ? 'sell-products-screen' : 'products-screen'}>
      <Button label="Add product" onPress={() => setOpen('new')} testID="product-add" />
      <Field label="Search by name, reference or barcode" value={text} onChangeText={setText} testID="product-search" />
      <Segments options={sellOnly ? SELL_FILTERS : PRODUCT_FILTERS} value={filter} onChange={setFilter} testID="product-filter" />
      {offline ? <Body muted>No signal. The list comes from Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {groups ? (
        <>
          {groups.map((g) => {
            const isOpen = openCats.includes(g.name);
            return (
              <Card key={g.name} testID={`category-${g.name}`}>
                <Row title={g.name} value={`${g.items.length}  ${isOpen ? '⌃' : '⌄'}`} onPress={() => toggle(g.name)} testID={`category-toggle-${g.name}`} />
                {isOpen
                  ? g.items.map((p) => (
                      <Row key={p.id} title={p.name} detail={p.tracked ? `${fmtQty(p.onHand)} ${p.unit} on hand` : undefined} value={`$${p.price.toFixed(2)}`} right={<Tags p={p} />} onPress={() => setOpen(p.id)} testID={`product-${p.id}`} />
                    ))
                  : null}
                {isOpen && !g.items.length ? <Body muted>Nothing here yet. Open a product and pick this category.</Body> : null}
              </Card>
            );
          })}
          {adding ? (
            <Card testID="category-add-card">
              <Field label="New category name" value={newName} onChangeText={setNewName} testID="category-name" />
              <Button label="Add category" onPress={addCategory} disabled={!newName.trim()} testID="category-save" />
              <Button label="Cancel" kind="plain" onPress={() => { setAdding(false); setNewName(''); }} />
            </Card>
          ) : (
            <Button label="Add category" kind="plain" onPress={() => setAdding(true)} testID="category-add" />
          )}
          {catNote ? <Body muted>{catNote}</Body> : null}
        </>
      ) : null}
      <Card testID="product-list">
        {(groups ? [] : rows)?.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            detail={[p.category, p.tracked ? `${fmtQty(p.onHand)} ${p.unit} on hand` : ''].filter(Boolean).join(' · ') || undefined}
            value={`$${p.price.toFixed(2)}`}
            right={<Tags p={p} />}
            onPress={() => setOpen(p.id)}
            testID={`product-${p.id}`}
          />
        ))}
        {!groups && rows && !rows.length ? <Body muted>No products match.</Body> : null}
        {!rows && !error ? <Body muted>Reading from Odoo…</Body> : null}
      </Card>
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
