import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Row, Screen } from '../components/ui';
import { loadNeedRows, loadPlanned, loadShoppingList, planNeeds } from '../lib/plan';
import { loadRules } from '../lib/ingredients';
import { loadRecipes } from '../lib/production';
import { canSee } from '../lib/roles';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';

/** The Buy tab: record a purchase first, then one card of everyday pages. Deliveries and purchase orders are less common, so they sit behind one row. */
export function BuyScreen() {
  const { roles } = useRoles();
  const { client, offline } = useOdoo();
  const [shopCount, setShopCount] = useState(0);
  const [lowCount, setLowCount] = useState(0);
  // The number of things on the shopping list, read again each time this tab comes into view.
  useFocusEffect(
    useCallback(() => {
      if (!client || offline) return;
      loadRules(client, true).then((r) => setLowCount(r.length)).catch(() => undefined);
      (async () => {
        const planned = await loadPlanned(client, await loadRecipes(client));
        setShopCount((await loadShoppingList(client, await loadNeedRows(client, planNeeds(planned)))).length);
      })().catch(() => undefined);
    }, [client, offline]),
  );
  const go = (g: string) => router.push(`/area/ingredients?go=${g}`);
  if (!canSee(roles, 'inventory')) return <Screen title="Buy" back={false} testID="tab-screen-buy"><View /></Screen>;
  return (
    <Screen title="Buy" back={false} testID="tab-screen-buy">
      <Button label="I bought something" onPress={() => go('bought')} testID="buy-bought" />
      <Card>
        <Row title="Running low" detail="What to order, and the levels that mean low" badge={lowCount} onPress={() => go('low')} testID="buy-low" />
        <Row title="Shopping list" detail="What planned batches need, by supplier" badge={shopCount} onPress={() => go('shop')} testID="buy-shop" />
        <Row title="Ingredient list" detail="See, add and change ingredients, cost and vendors" onPress={() => go('list')} testID="buy-list" />
        <Row title="Purchase history" detail="Every purchase and bill: date, store, total, paid or not" onPress={() => go('history')} testID="buy-history" />
      </Card>
      <Card>
        <Row title="Deliveries and orders" detail="Check in a delivery, purchase orders" onPress={() => go('deliveries')} testID="buy-deliveries" />
      </Card>
    </Screen>
  );
}
