import { TabTools } from '../components/TabTools';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useCachedLoad } from '../lib/useCachedLoad';
import { DeliveryBoardScreen } from './DeliveryBoardScreen';
import { Row, Screen, SectionLabel } from '../components/ui';
import { CustomerStatus, loadCustomerStatus, loadOrderStatus, OrderStatus } from '../lib/sellStatus';
import { tabAreas } from '../lib/tabs';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';

/** The Sell tab: one sales page (the board of sold orders sits inline, with its colored count boxes as tabs; Market is a row under Sell). */
export function SellTab() {
  const { roles } = useRoles();
  const { client, offline } = useOdoo();
  const has = (id: string) => tabAreas('sell', roles).some((a) => a.id === id);
  // The last saved numbers show at once; Odoo's fresh ones replace them.
  const ordersLoad = useCachedLoad<OrderStatus>('sell/order-status', () => loadOrderStatus(client!), [client], { enabled: !!client && has('orders') });
  const peopleLoad = useCachedLoad<CustomerStatus>('sell/customer-status', () => loadCustomerStatus(client!), [client], { enabled: !!client && has('invoices') });
  const people = peopleLoad.data;
  const open = (area: string, go?: string) => router.push(`/area/${area}${go ? `?go=${go}` : ''}` as never);

  // The counts are read again each time this tab comes into view.
  useFocusEffect(
    useCallback(() => {
      ordersLoad.reload();
      peopleLoad.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [client, offline, roles]),
  );

  return (
    <Screen title="Sell" back={false} right={<TabTools />} testID="tab-screen-sell">
      <>
          {has('orders') ? (
            <DeliveryBoardScreen inline counts={ordersLoad.data} onBack={() => undefined} onPack={(o) => open('orders', `pack:${o.id}`)} onWaiting={() => open('orders', 'waiting')} />
          ) : null}
          {has('market') || has('sell') ? <SectionLabel>Sell</SectionLabel> : null}
          {has('market') ? <Row title="Market" detail="Before, selling and after: the register, cash and results" onPress={() => open('market')} testID="area-market" /> : null}
          {has('sell') ? (
            <>
              <Row title="Quotes and open orders" detail="New quote, open, confirm, share, invoice" onPress={() => open('sell', 'list')} testID="sell-list-tab" />
              <Row title="Products to sell" detail="Change finished products or add new ones" onPress={() => open('sell', 'products')} testID="sell-products-tab" />
            </>
          ) : null}
          {has('invoices') ? (
            <>
              <SectionLabel>Money</SectionLabel>
              <Row title="Invoices" detail={people ? `${people.owe} owed${people.overdue ? `, ${people.overdue} overdue` : ''}` : 'Who owes you, who has paid'} onPress={() => open('invoices')} testID="area-invoices" />
            </>
          ) : null}
      </>
    </Screen>
  );
}
