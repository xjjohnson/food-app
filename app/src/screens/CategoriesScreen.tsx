import { useEffect, useState } from 'react';
import { Body, Button, Card, Field, Screen } from '../components/ui';
import { categoryLabel, sellableCategoryNames } from '../lib/productHub';
import { loadCategories, newCategoryChange } from '../lib/ingredientList';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

/** Management: see the categories you sell from and add a new one (saved to Odoo through the queue). */
export function CategoriesScreen({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [cats, setCats] = useState<{ id: number; name: string }[]>([]);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!client || offline) return;
    loadCategories(client).then(setCats).catch(() => undefined);
  }, [client, offline, tick]);

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    setNote('');
    const parent = cats.find((c) => /^all$/i.test(c.name.trim()))?.id ?? null;
    try {
      await save(newCategoryChange(n, parent));
      setName('');
      setNote(offline ? 'Saved on the phone. It goes to Odoo when there is signal.' : 'Category added.');
      setTick((t) => t + 1);
    } catch (e) {
      setNote(`Couldn’t add it. ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const names = sellableCategoryNames(cats.map((c) => c.name)).map(categoryLabel);
  return (
    <Screen title="Product categories" subtitle="Groups for the products you sell" testID="categories-screen">
      <Card title="Add a category">
        <Field label="New category name" value={name} onChangeText={setName} testID="category-name" />
        <Button label="Add category" onPress={add} disabled={!name.trim()} testID="category-save" />
        {note ? <Body muted>{note}</Body> : null}
      </Card>
      <Card title="Categories now">
        {names.length ? names.map((n) => <Body key={n}>{n}</Body>) : <Body muted>None yet.</Body>}
      </Card>
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
