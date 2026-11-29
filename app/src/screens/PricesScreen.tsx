import { useEffect, useState } from 'react';
import { Body, Button, ErrorText, Field, Row, Screen } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { GROUP_RULES, GROUP_SECTIONS, Group, loadGroups } from '../lib/shop';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';
import { useRoles } from '../lib/useRoles';
import { GenericForm } from './GenericForm';
import { LinesScreen } from './SubRecordsEditor';
import { useProductSearch } from './StockExtras';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Page = { p: 'menu' } | { p: 'groups' } | { p: 'group'; id?: number; rules?: boolean };

/** Prices, for the owner: customer groups (price lists). */
export function PricesScreen() {
  const { roles } = useRoles();
  const [page, setPage] = useState<Page>({ p: 'menu' });
  const menu = () => setPage({ p: 'menu' });
  useInnerBack(page.p === 'menu' ? null : page.p === 'group' && page.rules ? () => setPage({ p: 'group', id: page.id }) : page.p === 'group' ? () => setPage({ p: 'groups' }) : menu);
  if (!roles.owner)
    return (
      <Screen title="Prices" testID="prices-screen">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );
  if (page.p === 'groups') return <Groups onBack={menu} onOpen={(id) => setPage({ p: 'group', id })} />;
  if (page.p === 'group') {
    if (page.rules && page.id) return <LinesScreen title="Rules" onBack={() => setPage({ p: 'group', id: page.id })} spec={GROUP_RULES} domain={[['pricelist_id', '=', page.id]]} base={{ pricelist_id: page.id }} label="Customer group" addLabel="Add a rule" canEdit lockedNote="" />;
    return (
      <GenericForm
        model="product.pricelist"
        recordId={page.id ?? null}
        title="Customer group"
        noun="Group"
        sections={GROUP_SECTIONS}
        required={['name']}
        testID="group-form"
        onBack={() => setPage({ p: 'groups' })}
        extraTabs={page.id ? [{ id: 'rules', label: 'Rules', render: () => <Button label="Edit the price rules" onPress={() => setPage({ p: 'group', id: page.id, rules: true })} testID="group-rules" /> }] : undefined}
      />
    );
  }
  return (
    <Screen title="Prices" testID="prices-screen">
      <Row title="Customer groups" detail="Price lists, like Wholesale. Set a customer’s group on their page" onPress={() => setPage({ p: 'groups' })} testID="prices-groups" />
    </Screen>
  );
}

function Groups({ onBack, onOpen }: { onBack: () => void; onOpen: (id?: number) => void }) {
  const { client, offline } = useOdoo();
  const [rows, setRows] = useState<Group[] | null>(null);
  const [off, setOff] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!client || offline) return;
    client.hasGroup('product.group_product_pricelist').then((on) => {
      setOff(!on);
      if (on) loadGroups(client).then(setRows).catch((e) => setError(`Couldn’t read price lists. ${why(e)}`));
    }).catch(() => loadGroups(client).then(setRows).catch((e) => setError(why(e))));
  }, [client, offline]);
  return (
    <Screen title="Customer groups" testID="groups-page">
      {off ? <Body>Turn on Pricelists in Odoo first: Sales, Settings, Pricing. Then come back here.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {rows?.map((g) => (
        <Row key={g.id} title={g.name} detail={`${g.currency} · ${g.rules} rules`} onPress={() => onOpen(g.id)} testID={`group-${g.id}`} />
      ))}
      {!off ? <Button label="New customer group" onPress={() => onOpen(undefined)} testID="group-new" /> : null}
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}

