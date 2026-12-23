import { TabTools } from '../components/TabTools';
import { useCachedLoad } from '../lib/useCachedLoad';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Row, Screen, SectionLabel, useUi } from '../components/ui';
import { loadNeedsYou, loadSetupSteps, NeedsYou, SetupStep } from '../lib/needsYou';
import { roleNames } from '../lib/roles';
import { CustomerStatus, loadCustomerStatus } from '../lib/sellStatus';
import { tabAreas } from '../lib/tabs';
import { useOdoo } from '../lib/useOdoo';
import { useBrand } from '../lib/useBrand';
import { useRoles } from '../lib/useRoles';

/** A big quick button under the header: a small picture, the name, and a short line. */
function Quick({ icon, label, detail, onPress, testID }: { icon: string; label: string; detail?: string; onPress: () => void; testID: string }) {
  const s = useUi();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} style={({ pressed }) => [s.card, { flexBasis: '47%', flexGrow: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }, pressed && s.pressed]}>
      <View style={s.tile}>
        <Text style={s.tileText}>{icon}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{label}</Text>
        {detail ? <Text style={s.muted}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

/** One thing that needs the owner now: a warm card that opens the place to deal with it. */
function Need({ icon, title, detail, onPress, testID }: { icon: string; title: string; detail: string; onPress: () => void; testID: string }) {
  const s = useUi();
  const { colors } = useBrand();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} testID={testID} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.warnBg, borderRadius: 14, padding: 12 }, pressed && s.pressed]}>
      <Text style={{ fontSize: 22 }}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[s.rowTitle, { color: colors.warn }]}>{title}</Text>
        <Text style={{ fontSize: 13, color: colors.warn }}>{detail}</Text>
      </View>
      <Text style={{ fontSize: 20, color: colors.warn }}>›</Text>
    </Pressable>
  );
}

/** More: your business at the top, quick buttons, and the owner-only items in their own box (hidden from other roles). */
export function MoreScreen() {
  const { roles } = useRoles();
  const { brand, name, colors } = useBrand();
  const s = useUi();
  const who = roleNames(roles) || 'No role yet';
  const { client } = useOdoo();
  const money = tabAreas('sell', roles).some((a) => a.id === 'invoices');
  // The last saved numbers show at once, and stay when there is no signal; Odoo's fresh ones replace them.
  const own = { enabled: !!client, ownerOnly: true, isOwner: roles.owner };
  const { data: people, reload: reloadPeople } = useCachedLoad<CustomerStatus>('sell/customer-status', () => loadCustomerStatus(client!), [client], { enabled: !!client && money });
  const { data: need, reload: reloadNeed } = useCachedLoad<NeedsYou>('more/needs-you', () => loadNeedsYou(client!), [client], own);
  const { data: steps, reload: reloadSteps } = useCachedLoad<SetupStep[]>('more/setup-steps', () => loadSetupSteps(client!), [client], own);
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reloadPeople();
      reloadNeed();
      reloadSteps();
    }, [reloadPeople, reloadNeed, reloadSteps]),
  );
  return (
    <Screen title="More" back={false} right={<TabTools />} testID="more-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.accent, borderRadius: 16, padding: 14 }} testID="more-header">
        {brand.logo ? (
          <Image source={{ uri: brand.logo }} style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: '#FFFFFF' }} resizeMode="contain" accessibilityLabel={`${name} logo`} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.onAccent }} numberOfLines={2}>{name}</Text>
          <Text style={{ fontSize: 15, color: colors.onAccent }}>{who}</Text>
        </View>
      </View>
      {roles.owner ? (
        <>
          <SectionLabel>Needs you</SectionLabel>
          {need && need.overdue ? <Need icon="⚠️" title={`${need.overdue} ${need.overdue === 1 ? 'invoice is' : 'invoices are'} overdue`} detail="See who owes you" onPress={() => router.push('/contacts')} testID="need-overdue" /> : null}
          {need && need.orders ? <Need icon="📦" title={`${need.orders} new online ${need.orders === 1 ? 'order' : 'orders'}`} detail="From the last 3 days" onPress={() => router.push({ pathname: '/shop', params: { tab: 'orders' } })} testID="need-orders" /> : null}
          {need && need.carts ? <Need icon="🛒" title={`${need.carts} ${need.carts === 1 ? 'cart' : 'carts'} left behind`} detail="Send a reminder" onPress={() => router.push({ pathname: '/shop', params: { tab: 'orders' } })} testID="need-carts" /> : null}
          {need && !need.overdue && !need.orders && !need.carts ? <Text style={s.muted} testID="need-clear">All clear. Nothing needs you right now.</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Quick icon="👤" label="Customers" detail={people ? `${people.customers} customers${people.overdue ? `, ${people.overdue} overdue ${people.overdue === 1 ? 'invoice' : 'invoices'}` : ''}` : undefined} onPress={() => router.push('/contacts')} testID="open-contacts" />
            <Quick icon="💰" label="Money" detail="Sales and reports" onPress={() => router.push('/reports')} testID="open-reports" />
            <Quick icon="🛍️" label="Online shop" detail="Products, orders, setup" onPress={() => router.push('/shop')} testID="open-shop" />
            <Quick icon="⚙️" label="Settings" detail="This phone" onPress={() => router.push('/settings')} testID="open-settings" />
          </View>
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Quick icon="⚙️" label="Settings" onPress={() => router.push('/settings')} testID="open-settings" />
          </View>
          <Row
            title="Customers"
            detail={people ? `${people.customers} customers, ${people.owe} unpaid ${people.owe === 1 ? 'invoice' : 'invoices'}${people.overdue ? `, ${people.overdue} overdue` : ''}` : 'Find, add or change a customer or supplier'}
            onPress={() => router.push('/contacts')}
            testID="open-contacts"
          />
        </>
      )}
      {roles.owner ? (
        <View style={{ backgroundColor: colors.tint, borderRadius: 16, padding: 14, gap: 4 }} testID="owner-box">
          <Text style={s.label}>OWNER ONLY</Text>
          <Row icon="🛠️" title="Business setup" detail={steps && steps.length ? `${steps.filter((x) => x.ok).length} of ${steps.length} steps done` : 'Products, people, brand, Odoo'} onPress={() => router.push('/management')} testID="open-management" />
        </View>
      ) : null}
    </Screen>
  );
}
