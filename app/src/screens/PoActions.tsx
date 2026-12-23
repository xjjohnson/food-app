import { ymd } from '../lib/dates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Body, Button, Card, ErrorText, Field } from '../components/ui';
import { payMethods } from '../lib/deliveryPay';
import { loadJournals, type Journal } from '../lib/ingredients';
import { loadPoState, orderBillChange, type PoState } from '../lib/poBill';
import { emailOrder } from '../lib/poEmail';
import { loadReturnable, returnToSupplier, type Returnable } from '../lib/supplierReturn';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { useQueue } from '../lib/useQueue';
import { PhotosCard } from './PhotosCard';

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
const journalKey = (db: string) => `money/journals/${db}`;
const today = () => ymd();

/**
 * What to do next on a purchase order, in order: Confirm it, Check in the
 * delivery, then make the bill and say how it was paid. Shown on the order's
 * Lines tab and on the lines screen. Odoo does the work; the app only asks.
 */
export function PoActions({ id, onCheckIn }: { id: number; onCheckIn: () => void }) {
  const { client, db, offline } = useOdoo();
  const { save } = useQueue();
  const [po, setPo] = useState<PoState | null>(null);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const { roles } = useRoles();
  const [backing, setBacking] = useState<Returnable[] | null>(null);
  const [backQty, setBackQty] = useState<Record<number, string>>({});
  const [backBusy, setBackBusy] = useState(false);
  const [backNote, setBackNote] = useState('');
  const [backError, setBackError] = useState('');
  const [mailBusy, setMailBusy] = useState(false);
  const [mailNote, setMailNote] = useState('');
  const [mailError, setMailError] = useState('');
  const read = () => {
    if (!client || offline) return;
    loadPoState(client, id).then(setPo).catch(() => undefined);
  };
  useEffect(read, [client, offline, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!db) return;
    if (client && !offline) {
      loadJournals(client).then((j) => {
        setJournals(j);
        AsyncStorage.setItem(journalKey(db), JSON.stringify(j)).catch(() => undefined);
      }).catch(() => undefined);
    } else {
      AsyncStorage.getItem(journalKey(db)).then((raw) => raw && setJournals(JSON.parse(raw) as Journal[])).catch(() => undefined);
    }
  }, [client, db, offline]);

  if (!po) return null;
  const emailCard = (
    <Card title="Email this order" testID="po-email-card">
      <Body muted>Sends the order to the vendor from Odoo, with Odoo’s own email. Needs signal and an email address on the vendor’s contact.</Body>
      {mailError ? <ErrorText>{mailError}</ErrorText> : null}
      {mailNote ? <Body>{mailNote}</Body> : null}
      <Button
        label="Email the order to the vendor"
        kind="plain"
        busy={mailBusy}
        disabled={!client || offline}
        testID="po-email"
        onPress={() =>
          Alert.alert('Email this order?', 'Odoo sends the order to the vendor now.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Send',
              onPress: async () => {
                if (!client) return;
                setMailBusy(true);
                setMailError('');
                setMailNote('');
                try {
                  const r = await emailOrder(client, id);
                  setMailNote(`Sent to ${r.to}.`);
                  read();
                } catch (e) {
                  setMailError(`Odoo said no: ${why(e)}`);
                } finally {
                  setMailBusy(false);
                }
              },
            },
          ])
        }
      />
    </Card>
  );

  const confirm = async () => {
    setError('');
    try {
      const r = await save({ label: 'Confirm purchase order', model: 'purchase.order', method: 'button_confirm', args: [[id]], already: { model: 'purchase.order', domain: [['id', '=', id], ['state', 'not in', ['draft', 'sent']]] } });
      setNote(r.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Confirmed. Odoo made the delivery.');
      read();
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
    }
  };
  const bill = async (label: string, journalId: number | null) => {
    setError('');
    try {
      const r = await save(orderBillChange(id, po.name || `order ${id}`, journalId, label, today()));
      const wait = r.status === 'queued' ? ' Saved on the phone; it goes to Odoo when signal is back.' : '';
      setNote(journalId ? `Bill made and paid with ${label}.${wait}` : `Bill made. It is open under Purchase history.${wait}`);
      read();
    } catch (e) {
      setError(`Odoo said no: ${why(e)}`);
    }
  };

  if (po.state === 'draft' || po.state === 'sent')
    return (
      <>
      <Card title="Confirm this order">
        <Body muted>Odoo makes the delivery when you confirm. Then Check in the delivery is ready for it.</Body>
        {error ? <ErrorText>{error}</ErrorText> : null}
        {note ? <Body>{note}</Body> : null}
        <Button label="Confirm order" testID="po-confirm" onPress={confirm} />
      </Card>
      {emailCard}
    </>
    );
  if (po.state !== 'purchase' && po.state !== 'done') return null;

  const sendBack = async () => {
    if (!client || !backing) return;
    setBackBusy(true);
    setBackError('');
    try {
      const byDelivery = new Map<number, { moveId: number; qty: number }[]>();
      for (const l of backing) {
        const q = Number((backQty[l.moveId] ?? '').replace(',', '.'));
        if (!(q > 0)) continue;
        byDelivery.set(l.pickingId, [...(byDelivery.get(l.pickingId) ?? []), { moveId: l.moveId, qty: Math.min(q, l.qty) }]);
      }
      if (!byDelivery.size) throw new Error('Type how many to send back.');
      for (const [pickingId, wanted] of byDelivery) await returnToSupplier(client, pickingId, wanted);
      setBackNote('Sent back. Odoo made the return and took it out of stock. Make the supplier’s credit note in Odoo.');
      setBacking(null);
      read();
    } catch (e) {
      setBackError(`Odoo said no: ${why(e)}`);
    } finally {
      setBackBusy(false);
    }
  };

  const methods = payMethods(journals);
  const unpaid = po.bills.filter((b) => !b.paid);
  const allPaid = po.bills.length > 0 && !unpaid.length;
  return (
    <>
      {po.state === 'purchase' ? emailCard : null}
      {po.openReceipts > 0 ? (
        <Card title="Delivery">
          <Body muted>{po.doneReceipts > 0 ? 'Part of this order has arrived. Odoo is still waiting for the rest. Check it in when it arrives.' : 'Waiting for the delivery. Check it in when it arrives.'}</Body>
          <Button label="Check in the delivery" onPress={onCheckIn} testID="po-checkin" />
        </Card>
      ) : null}
      {po.openReceipts === 0 && po.doneReceipts > 0 ? (
        <Card title="Bill and payment" testID="po-bill-card">
          {allPaid ? <Body>{`Paid: ${po.bills.map((b) => b.name).join(', ')}.`}</Body> : null}
          {!allPaid ? (
            <>
              <Body>{po.bills.length ? `The bill is not paid yet. How did you pay?` : 'The delivery is in. Make the bill and say how you paid.'}</Body>
              {methods.map((m) => (
                <Button key={m.key} label={m.label} onPress={() => bill(m.label, m.journal.id)} testID={`po-pay-${m.key}`} />
              ))}
              {!methods.length ? <Body muted>Odoo has no cash or bank account yet. Add them in Odoo, Accounting, Configuration, Journals.</Body> : null}
              {!po.bills.length ? <Button label="Make the bill, not paid yet" kind="plain" onPress={() => bill('', null)} testID="po-pay-none" /> : null}
            </>
          ) : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          {note ? <Body>{note}</Body> : null}
        </Card>
      ) : null}
      {po.openReceipts === 0 && po.doneReceipts > 0 ? (
        po.bills.length ? (
          <PhotosCard model="account.move" resId={po.bills[0]!.id} recordName={`bill ${po.bills[0]!.name}`} title="Photo of the bill" about="Bill photo" button="Take a photo of the bill" testID="po-bill-photos" />
        ) : (
          <PhotosCard model="purchase.order" resId={id} recordName={`order ${po.name}`} title="Photo of the bill" about="Bill photo" button="Take a photo of the bill" testID="po-bill-photos" />
        )
      ) : null}
      {po.doneReceipts > 0 && (roles.owner || roles.inventory) ? (
        <Card title="Send something back" testID="po-return-card">
          {backError ? <ErrorText>{backError}</ErrorText> : null}
          {backing ? (
            <>
              <Body muted>How many to send back to the supplier (leave blank for none). Needs signal.</Body>
              {backing.map((l) => (
                <Field key={l.moveId} label={`${l.name} (received ${l.qty})`} value={backQty[l.moveId] ?? ''} onChangeText={(v) => setBackQty({ ...backQty, [l.moveId]: v })} keyboardType="decimal-pad" testID={`return-qty-${l.moveId}`} />
              ))}
              <Button
                label="Send back"
                kind="danger"
                busy={backBusy}
                testID="return-go"
                onPress={() => Alert.alert('Send these back in Odoo?', 'Odoo makes a return for the supplier and takes the goods out of your stock.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Send back', style: 'destructive', onPress: sendBack }])}
              />
              <Button label="Cancel" kind="plain" onPress={() => setBacking(null)} />
            </>
          ) : (
            <>
              <Body muted>Something wrong with what came? Return it to the supplier through Odoo.</Body>
              {backNote ? <Body>{backNote}</Body> : null}
              <Button
                label="Return goods to the supplier"
                kind="plain"
                disabled={!client || offline}
                testID="po-return"
                onPress={async () => {
                  if (!client) return;
                  setBackError('');
                  setBackNote('');
                  try {
                    const lines = await loadReturnable(client, id);
                    if (!lines.length) setBackError('Odoo shows nothing received on this order to send back.');
                    else setBacking(lines);
                  } catch (e) {
                    setBackError(`Couldn’t read the delivery from Odoo. ${why(e)}`);
                  }
                }}
              />
            </>
          )}
        </Card>
      ) : null}
      {error && po.openReceipts > 0 ? <ErrorText>{error}</ErrorText> : null}
    </>
  );
}
