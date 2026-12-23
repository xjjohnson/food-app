import { useInnerBack } from '../lib/innerBack';
import { SupplierBox } from './BuyingPages';
import { useEffect, useState } from 'react';
import { Body, Button, ErrorText, Field, Row, Screen } from '../components/ui';
import { Contact, searchContacts } from '../lib/edit';
import { CONTACT_SECTIONS } from '../lib/forms';
import { useOdoo } from '../lib/useOdoo';
import { MoneyScreen } from './MoneyScreen';
import { RepeatLastButton } from './SellScreen';
import { ReferralBox } from './ShopScreen';
import { GenericForm } from './GenericForm';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Customers and suppliers: search, add and change. */
export function ContactsScreen() {
  const { client, offline } = useOdoo();
  const [text, setText] = useState('');
  const [list, setList] = useState<Contact[]>([]);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<{ id?: number } | null>(null);
  const [hist, setHist] = useState<{ id: number; name: string; kind: 'out' | 'in' } | null>(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  useInnerBack(hist ? () => setHist(null) : form ? () => { setForm(null); setTick((n) => n + 1); } : null);

  useEffect(() => {
    if (!client || offline) return;
    const t = setTimeout(() => {
      searchContacts(client, text)
        .then((r) => { setList(r); setLoaded(true); })
        .catch((e) => setError(`Couldn’t read contacts from Odoo. ${why(e)}`));
    }, 250);
    return () => clearTimeout(t);
  }, [client, offline, text, tick]);

  if (hist) return <MoneyScreen kind={hist.kind} partnerId={hist.id} title={`${hist.name}: ${hist.kind === 'out' ? 'invoices' : 'purchases'}`} onBack={() => setHist(null)} />;

  if (form)
    return (
      <GenericForm
        model="res.partner"
        recordId={form.id ?? null}
        title="Contact"
        noun="Contact"
        sections={CONTACT_SECTIONS}
        required={['name']}
        testID="contact-form"
        extraTabs={form.id ? [{ id: 'history', label: 'History', render: () => (
          <>
            <Button label="Invoices to this contact" onPress={() => setHist({ id: form.id!, name: list.find((c) => c.id === form.id)?.name ?? 'Contact', kind: 'out' })} testID="contact-invoices" />
            <Button label="Purchases from this contact" kind="plain" onPress={() => setHist({ id: form.id!, name: list.find((c) => c.id === form.id)?.name ?? 'Contact', kind: 'in' })} testID="contact-purchases" />
            <ReferralBox partnerId={form.id!} name={list.find((c) => c.id === form.id)?.name ?? 'this customer'} />
            <SupplierBox partnerId={form.id!} name={list.find((c) => c.id === form.id)?.name ?? 'Supplier'} />
            <RepeatLastButton partnerId={form.id!} name={list.find((c) => c.id === form.id)?.name ?? 'this customer'} />
          </>
        ) }] : undefined}
        onBack={() => {
          setForm(null);
          setTick((n) => n + 1);
        }}
      />
    );

  return (
    <Screen title="Customers and suppliers" testID="contacts-screen">
      <Button label="Add a contact" onPress={() => setForm({})} testID="new-contact" />
      {offline ? <Body muted>No signal. The list comes from Odoo; you can still add a contact and it will be sent later.</Body> : <Field label="Search by name" value={text} onChangeText={setText} testID="contact-search" />}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {loaded && !list.length && !error && !offline ? <Body muted>{text.trim() ? 'Nothing found.' : 'No contacts to show. Your login may not be allowed to see them in Odoo.'}</Body> : null}
      {list.map((c) => (
        <Row key={c.id} title={c.name} detail={[c.phone, c.email].filter(Boolean).join(' · ')} onPress={() => setForm({ id: c.id })} testID={`contact-${c.id}`} />
      ))}
    </Screen>
  );
}
