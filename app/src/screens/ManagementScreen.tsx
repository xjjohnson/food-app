import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { movedFromContact } from '../lib/appSettings';
import { useAddon } from '../lib/useAddon';
import { moveSettings } from '../lib/moveSettings';
import { useQueue } from '../lib/useQueue';
import { Image, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Row, Screen, SectionLabel, SwitchRow } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { PayAccountsPage } from './PayAccountsPage';
import { ProductsScreen } from './ProductsScreen';
import { CategoriesScreen } from './CategoriesScreen';
import { UnitsScreen } from './UnitsScreen';
import { OptionsScreen } from './OptionsScreen';
import { WebsiteScreen } from './WebsiteScreen';
import { accessSummary, createEmployee, linkLogin, listPeople, NO_ROLES, Person, roleNames, ROLES, Roles, saveRoles, sendInvite } from '../lib/roles';
import { setUpMarketStock } from '../lib/marketStock';
import { Alert } from 'react-native';
import { SWITCHES, switchStates, turnOn, type SwitchState } from '../lib/odooSwitches';
import { loadCosting, notAverage, setAverageCost } from '../lib/costing';
import { useBrand } from '../lib/useBrand';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';

type Page = 'products' | 'categories' | 'options' | 'units' | 'website' | 'pos' | 'sales' | 'people' | 'brand' | 'setup' | 'odoo' | 'payaccts';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Owner only: Odoo settings the app can switch on. Each button says what it changes and asks first. */
function OdooSwitchesCard() {
  const { client, offline } = useOdoo();
  const [states, setStates] = useState<Record<string, SwitchState>>({});
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (client && !offline) setStates(await switchStates(client));
  }, [client, offline]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (id: (typeof SWITCHES)[number]['id'], label: string) => {
    if (!client) return;
    setBusy(id);
    setError('');
    setNote('');
    try {
      await turnOn(client, id);
      await load();
      setNote(`${label} is now on in Odoo.`);
    } catch (e) {
      setError(`Odoo would not do that. ${why(e)}`);
    } finally {
      setBusy('');
    }
  };
  return (
    <Card title="Odoo settings" testID="odoo-switches-card">
      <Body muted>Settings the app can turn on for you. Nothing changes until you tap a button and say yes. You need to be an Odoo admin.</Body>
      {SWITCHES.map((s) => {
        const st = states[s.id];
        return (
          <View key={s.id} style={{ gap: 6 }}>
            <Row title={s.label} detail={st ? (st.on === null ? st.note : st.on ? 'On' : st.note ? `Off. ${st.note}` : 'Off') : 'Checking…'} testID={`switch-${s.id}`} />
            {st && st.on === false ? (
              <Button
                label={`Turn on: ${s.label}`}
                kind="plain"
                disabled={!client || offline || !!busy}
                busy={busy === s.id}
                testID={`turn-on-${s.id}`}
                onPress={() => Alert.alert('Change this in Odoo?', s.does, [{ text: 'Cancel', style: 'cancel' }, { text: 'Turn on', onPress: () => run(s.id, s.label) }])}
              />
            ) : null}
          </View>
        );
      })}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
    </Card>
  );
}

/** Owner only: put categories on Average Cost so batches get their cost from the ingredients. Says what it changes and asks first. */
function CostingCard() {
  const { client, offline } = useOdoo();
  const [todo, setTodo] = useState<{ id: number; name: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!client || offline) return;
    try {
      setTodo(notAverage(await loadCosting(client)).map((r) => ({ id: r.id, name: r.name })));
    } catch (e) {
      setError(why(e));
    }
  }, [client, offline]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async () => {
    if (!client || !todo) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      await setAverageCost(client, todo.map((t) => t.id));
      await load();
      setNote('Done. Odoo will now work out batch costs from the ingredients.');
    } catch (e) {
      setError(`Odoo would not do that. ${why(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Cost of a batch" testID="costing-card">
      <Body muted>A batch gets its cost from the ingredients when its category uses Average cost.</Body>
      {todo === null ? <Body muted>Checking…</Body> : todo.length ? <Body>Not on Average cost: {todo.map((t) => t.name).join(', ')}</Body> : <Body>Every category is on Average cost.</Body>}
      {todo && todo.length ? (
        <Button
          label="Switch these to Average cost"
          kind="plain"
          disabled={!client || offline || busy}
          busy={busy}
          testID="costing-average"
          onPress={() => Alert.alert('Change this in Odoo?', `Sets Costing Method to Average Cost on ${todo.length} product categor${todo.length === 1 ? 'y' : 'ies'}: ${todo.map((t) => t.name).join(', ')}.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Switch', onPress: run }])}
        />
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
    </Card>
  );
}

/** Owner-tap setup for market stock. It says exactly what it changes in Odoo; nothing runs unless this button is tapped. */
function MarketStockCard() {
  const { client, offline } = useOdoo();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  return (
    <Card title="Market stock" testID="market-stock-card">
      <Body muted>Makes Check out and Check in real Odoo stock transfers. Tapping the button changes these things in Odoo:</Body>
      <Body>1. Turns on Inventory, Settings, Storage Locations, if it is off.</Body>
      <Body>2. Adds a storage place called Market in your warehouse, if there is none.</Body>
      <Body>3. Sets each register’s stock operation to take sold items from Market, so sales come off what you took.</Body>
      <Body muted>Safe to tap again. You need to be an Odoo admin.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Button
        label="Set up market stock in Odoo"
        disabled={!client || offline}
        busy={busy}
        testID="market-stock-setup"
        onPress={async () => {
          if (!client) return;
          setBusy(true);
          setError('');
          try {
            const r = await setUpMarketStock(client);
            setNote(`Done. ${r.storageLocationsWasOn ? 'Storage Locations was already on.' : 'Storage Locations is now on.'} ${r.placeMade ? 'The Market place was added.' : 'The Market place was already there.'} ${r.registers} register${r.registers === 1 ? '' : 's'} now sell from Market.`);
          } catch (e) {
            setError(`Odoo would not do that. ${why(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

/** Sign-in for one person: add one when they have none, or send Odoo's invite email when they do. */
function SignIn({ person, onSaved }: { person: Person; onSaved: (p: Person) => void }) {
  const { client, offline } = useOdoo();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  if (person.login)
    return (
      <View style={{ gap: 4 }}>
        <Row title="Sign-in email" value={person.login} />
        {person.userId ? (
          <Button
            label="Ask Odoo to email them an invite"
            kind="plain"
            busy={busy}
            disabled={!client || offline}
            testID={`invite-${person.id}`}
            onPress={async () => {
              if (!client || !person.userId) return;
              setBusy(true);
              setError('');
              try {
                await sendInvite(client, person.userId);
                setNote(`Odoo emailed ${person.login} a link to pick a password.`);
              } catch (e) {
                setError(`Odoo would not do that. ${why(e)}`);
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
        {note ? <Body>{note}</Body> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </View>
    );
  return (
    <View style={{ gap: 6 }}>
      <Body muted>No sign-in yet, so they can’t open the app. Type their email. If Odoo has no user with that email, one is made (a normal staff user).</Body>
      <Field label="Sign-in email" value={email} onChangeText={setEmail} keyboardType="email-address" testID={`link-email-${person.id}`} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label="Add sign-in in Odoo"
        disabled={!email.trim() || !client || offline}
        busy={busy}
        testID={`link-login-${person.id}`}
        onPress={async () => {
          if (!client) return;
          setBusy(true);
          setError('');
          try {
            onSaved(await linkLogin(client, person, email));
          } catch (e) {
            setError(why(e));
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}

/** Owner: adds a person in Odoo (Employee, optional sign-in, roles). */
function AddEmployee({ onAdded }: { onAdded: (p: Person) => void }) {
  const { client, offline } = useOdoo();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', jobTitle: '', workEmail: '', workPhone: '', workMobile: '', login: '' });
  const [roles, setRoles] = useState<Roles>(NO_ROLES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const add = async () => {
      if (!client) return;
      setBusy(true);
      setError('');
      try {
        const p = await createEmployee(client, { ...f, roles });
        onAdded(p);
        setNote(`${p.name} is added.${p.login ? ' Open them below and tap the invite button so they can pick a password.' : ''}`);
        setF({ name: '', jobTitle: '', workEmail: '', workPhone: '', workMobile: '', login: '' });
        setRoles(NO_ROLES);
        setOpen(false);
      } catch (e) {
        setError(why(e));
      } finally {
        setBusy(false);
      }
  };
  if (!open)
    return (
      <View style={{ gap: 6 }}>
        {note ? <Body>{note}</Body> : null}
        <Button label="Add employee" disabled={offline} onPress={() => { setOpen(true); setNote(''); }} testID="add-employee" />
      </View>
    );
  return (
    <View style={{ gap: 8 }} testID="add-employee-form">
      <Body muted>This makes the Employee in Odoo. Add a sign-in email so they can use the app.</Body>
      <Field label="Name" value={f.name} onChangeText={set('name')} autoCapitalize="words" testID="emp-name" />
      <Field label="Job title" value={f.jobTitle} onChangeText={set('jobTitle')} autoCapitalize="words" testID="emp-job" />
      <Field label="Work email" value={f.workEmail} onChangeText={set('workEmail')} keyboardType="email-address" testID="emp-work-email" />
      <Field label="Work phone" value={f.workPhone} onChangeText={set('workPhone')} keyboardType="phone-pad" testID="emp-work-phone" />
      <Field label="Work mobile" value={f.workMobile} onChangeText={set('workMobile')} keyboardType="phone-pad" testID="emp-work-mobile" />
      <Field label="Sign-in email (optional)" value={f.login} onChangeText={set('login')} keyboardType="email-address" testID="emp-login" />
      {ROLES.map((r) => (
        <SwitchRow key={r.id} title={r.label} detail={r.detail} value={roles[r.id]} onChange={(v) => setRoles({ ...roles, [r.id]: v })} testID={`new-role-${r.id}`} />
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label="Add in Odoo"
        disabled={!f.name.trim() || !client || offline}
        busy={busy}
        testID="emp-save"
        onPress={() => {
          const access = f.login.trim() ? accessSummary(roles, NO_ROLES) : '';
          if (!access) return void add();
          Alert.alert('Change this in Odoo?', `Makes the Employee and their Odoo user (if there is none yet). ${access}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Add', onPress: add }]);
        }}
      />
      <Button label="Cancel" kind="plain" onPress={() => setOpen(false)} testID="emp-cancel" />
    </View>
  );
}

function PersonRoles({ person, onSaved }: { person: Person; onSaved: (p: Person) => void }) {
  const { client } = useOdoo();
  const [want, setWant] = useState<Roles>(person.roles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = ROLES.some((r) => want[r.id] !== person.roles[r.id]);
  return (
    <View style={{ gap: 4 }} testID={`person-${person.id}`}>
      <SignIn person={person} onSaved={onSaved} />
      {ROLES.map((r) => (
        <SwitchRow key={r.id} title={r.label} detail={r.detail} value={want[r.id]} onChange={(v) => setWant({ ...want, [r.id]: v })} testID={`role-${person.id}-${r.id}`} />
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        label="Save roles in Odoo"
        disabled={!changed || !client}
        busy={busy}
        onPress={() => {
          if (!client) return;
          const save = async () => {
            setBusy(true);
            setError('');
            try {
              const roles = await saveRoles(client, person.id, want);
              onSaved({ ...person, roles });
            } catch (e) {
              setError(why(e));
            } finally {
              setBusy(false);
            }
          };
          const access = person.userId ? accessSummary(want, person.roles) : '';
          if (!access) return void save();
          Alert.alert('Change this in Odoo?', `Saves the roles as Tags on ${person.name} and changes their Odoo user. ${access}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Save', onPress: save }]);
        }}
        testID={`save-roles-${person.id}`}
      />
    </View>
  );
}

/** Owner tap: moves what the app used to keep on the old "Food app settings" contact to its new homes, so the contact can be deleted. */
function MoveSettingsCard() {
  const { client, offline } = useOdoo();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (client && !offline) movedFromContact(client).then(setDone);
  }, [client, offline]);
  return (
    <Card title="Move saved settings" testID="move-settings-card">
      <Body muted>Older versions kept the app’s saved details in the notes of a contact called Food app settings. Tapping the button changes this in Odoo:</Body>
      <Body>1. Puts each unit match on its ingredient, each recipe test in the Test batches survey (made if missing), and each market day and event list on its event, as notes. Anything already saved there is left alone.</Body>
      <Body>2. Leaves the contact as it is. When this says Done, you can delete the contact yourself. A market day with no event stays behind until you make the event.</Body>
      <Body muted>Safe to tap again. You need to be an Odoo admin.</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      {done ? <Body>Done. The contact is no longer used and can be deleted.</Body> : null}
      <Button
        label="Move settings to Odoo"
        disabled={!client || offline}
        busy={busy}
        testID="move-settings"
        onPress={async () => {
          if (!client) return;
          setBusy(true);
          setError('');
          try {
            const r = await moveSettings(client);
            setNote(`Moved ${r.moved} line${r.moved === 1 ? '' : 's'}.${r.left.length ? ` ${r.left.length} market day line${r.left.length === 1 ? ' has' : 's have'} no event yet and stayed behind: make the event, then tap again.` : ''}`);
            setDone(!r.left.length);
          } catch (e) {
            setError(`Odoo would not do that. ${why(e)}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Card>
  );
}

/** The owner's area: who does what, the company brand, and setup. Hidden from everyone else. */
export function ManagementScreen() {
  const { client, offline } = useOdoo();
  const { roles, reload: reloadMine } = useRoles();
  const { brand, name, colors, refresh } = useBrand();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  useInnerBack(page ? () => setPage(null) : null);

  const load = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setError('');
    try {
      setPeople(await listPeople(client));
    } catch (e) {
      setError(`Couldn’t read the employees from Odoo. ${why(e)}`);
    } finally {
      setBusy(false);
    }
  }, [client]);

  useEffect(() => {
    if (roles.owner && !offline) load();
  }, [roles.owner, offline, load]);

  if (!roles.owner)
    return (
      <Screen title="Management">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );

  if (page === 'products') return <ProductsScreen onBack={() => setPage(null)} />;
  if (page === 'categories') return <CategoriesScreen onBack={() => setPage(null)} />;
  if (page === 'units') return <UnitsScreen onBack={() => setPage(null)} />;
  if (page === 'pos') return <WebsiteScreen channel="pos" onBack={() => setPage(null)} />;
  if (page === 'sales') return <WebsiteScreen channel="sales" onBack={() => setPage(null)} />;
  if (page === 'website') return <WebsiteScreen onBack={() => setPage(null)} />;
  if (page === 'payaccts') return <PayAccountsPage onBack={() => setPage(null)} />;
  if (page === 'options') return <OptionsScreen onBack={() => setPage(null)} />;

  const back = <Button label="Back" kind="plain" onPress={() => setPage(null)} testID="mgmt-back" />;

  if (page === 'people')
    return (
      <Screen title="People" subtitle="Who does what in the app" testID="mgmt-people">
        <Card title="People and roles">
          <Body muted>Roles decide which parts of the app each person sees. They are saved as Tags on each Employee in Odoo, so you can also change them there. What someone may change is still up to their Odoo access rights.</Body>
          {offline ? <Body muted>No signal: roles can be changed once the phone is back online.</Body> : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          {people?.map((p) => (
            <View key={p.id}>
              <Row title={p.name} detail={roleNames(p.roles) || 'No role'} value={open === p.id ? '▲' : '▼'} onPress={() => setOpen(open === p.id ? null : p.id)} testID={`open-person-${p.id}`} />
              {open === p.id ? (
                <PersonRoles
                  person={p}
                  onSaved={(np) => {
                    setPeople((list) => list?.map((x) => (x.id === np.id ? np : x)) ?? null);
                    if (np.login && np.login === client?.session.login) reloadMine();
                  }}
                />
              ) : null}
            </View>
          ))}
          {people && !people.length ? <Body>No employees in Odoo yet.</Body> : null}
          <AddEmployee onAdded={(np) => setPeople((list) => [...(list ?? []), np].sort((a, b) => a.name.localeCompare(b.name)))} />
          <Button label="Read again from Odoo" kind="plain" busy={busy} disabled={offline} onPress={load} testID="reload-people" />
        </Card>
        {back}
      </Screen>
    );

  if (page === 'brand')
    return (
      <Screen title="Brand" subtitle="Name, logo and colors" testID="mgmt-brand">
        <Card title="Company brand" testID="brand-card">
          <Body muted>The app’s name, logo and colors come from your company in Odoo (Settings, Companies, and Configure Document Layout for the colors). Change them there; the app follows.</Body>
          <Row title="Name" value={name} />
          {brand.logo ? <Image source={{ uri: brand.logo }} style={{ width: 120, height: 60 }} resizeMode="contain" accessibilityLabel="Company logo" /> : <Row title="Logo" value="None in Odoo" />}
          <Row title="Main color" value={brand.primary || 'None in Odoo'} right={<View style={{ width: 28, height: 28, borderRadius: 6, backgroundColor: colors.head }} />} />
          <Row title="Second color" value={brand.secondary || 'None in Odoo'} right={<View style={{ width: 28, height: 28, borderRadius: 6, backgroundColor: colors.second }} />} />
          <Button label="Read the brand again" kind="plain" disabled={offline} onPress={() => refresh()} testID="refresh-brand" />
        </Card>
        {back}
      </Screen>
    );

  if (page === 'setup')
    return (
      <Screen title="Odoo setup" subtitle="Changes in Odoo, only when you tap" testID="mgmt-setup">
        <OdooSwitchesCard />
        <CostingCard />
        <MarketStockCard />
        <MoveSettingsCard />
        {back}
      </Screen>
    );

  if (page === 'odoo')
    return (
      <Screen title="Odoo connection" subtitle="Check and test database" testID="mgmt-odoo">
        <Card title="Odoo connection" testID="odoo-card">
          <Body muted>Check that Odoo is set up the way the app needs, and use the test database. The check only reads. It never changes Odoo.</Body>
          <Row title="Connection check and test database" detail="Developer screen" onPress={() => router.push('/developer')} testID="open-developer" />
        </Card>
        {back}
      </Screen>
    );

  return (
    <Screen title="Management" subtitle="Owner only" testID="management-screen">
      <SectionLabel>Products</SectionLabel>
      <Row title="Products" detail="Every product with its recipes, stock and batches" onPress={() => setPage('products')} testID="open-products" />
      <Row title="Product categories" detail="Add a category for the products you sell" onPress={() => setPage('categories')} testID="open-categories" />
      <Row title="Options" detail="Sizes and types, like Can Size and Jar type, with default prices" onPress={() => setPage('options')} testID="open-options" />
      <SectionLabel>People and look</SectionLabel>
      <Row title="Units" detail="Odoo’s units and packagings, like lb, oz and case" onPress={() => setPage('units')} testID="open-units" />
      <Row title="People" detail="Roles for each person" onPress={() => setPage('people')} testID="open-people" />
      <Row title="Suppliers" detail="Find, add or change a supplier" onPress={() => router.push('/contacts')} testID="open-suppliers" />
      <Row title="Brand" detail="Name, logo and colors from Odoo" onPress={() => setPage('brand')} testID="open-brand" />
      <SectionLabel>Selling</SectionLabel>
      <Row title="Website" detail="Switch products on or off the online shop" onPress={() => setPage('website')} testID="open-website" />
      <Row title="Point of Sale" detail="Switch products on or off the register" onPress={() => setPage('pos')} testID="open-pos" />
      <Row title="Sales" detail="Switch products on or off for sale" onPress={() => setPage('sales')} testID="open-sales" />
      <Row title="Prices" detail="Customer groups and price lists" onPress={() => router.push('/prices')} testID="open-prices" />
      <Row title="Events and booths" detail="Dates, place, bring-list and results" onPress={() => router.push('/events')} testID="open-events" />
      <Row title="Payment accounts" detail="Which cash and bank accounts show when a customer pays" onPress={() => setPage('payaccts')} testID="open-payaccts" />
      <Row title="Mileage" detail="Odometer readings with Odoo’s free Fleet app" onPress={() => router.push('/mileage')} testID="open-mileage" />
      <SectionLabel>Odoo</SectionLabel>
      <Row title="Odoo setup" detail="Odoo settings, market stock and saved settings" onPress={() => setPage('setup')} testID="open-setup" />
      <Row title="Odoo connection" detail="Check and test database" onPress={() => setPage('odoo')} testID="open-odoo" />
    </Screen>
  );
}
