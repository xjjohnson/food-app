import { useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen, Segments } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { fmtQty } from '../lib/production';
import { loadProductList, PRODUCT_FILTERS, type ProductFilter, type ProductItem } from '../lib/productHub';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { ProductForm } from './ProductForm';

/** Every product in one list: search, filter, open one to see its hub, or add a new one. Owner only (it sits in Management). */
export function ProductsScreen({ onBack, sellOnly }: { onBack: () => void; sellOnly?: boolean }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const [filter, setFilter] = useState<ProductFilter>(sellOnly ? 'sold' : 'all');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ProductItem[] | null>(null);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [error, setError] = useState('');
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
      <Segments options={sellOnly ? PRODUCT_FILTERS.filter((f) => f.id === 'sold' || f.id === 'archived') : PRODUCT_FILTERS} value={filter} onChange={setFilter} testID="product-filter" />
      {offline ? <Body muted>No signal. The list comes from Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Card testID="product-list">
        {rows?.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            detail={[p.category, p.tracked ? `${fmtQty(p.onHand)} ${p.unit} on hand` : ''].filter(Boolean).join(' · ') || undefined}
            value={`$${p.price.toFixed(2)}`}
            onPress={() => setOpen(p.id)}
            testID={`product-${p.id}`}
          />
        ))}
        {rows && !rows.length ? <Body muted>No products match.</Body> : null}
        {!rows && !error ? <Body muted>Reading from Odoo…</Body> : null}
      </Card>
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
