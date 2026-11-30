import { useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Screen, SwitchRow } from '../components/ui';
import { loadSettings, settingChange } from '../lib/appSettings';
import { loadPayJournals, PAY_SETTING, parsePayIds } from '../lib/deliveryPay';
import { loadJournals, type Journal } from '../lib/ingredients';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

/** Owner only: which of Odoo's cash and bank accounts show up when a customer pays at delivery or pickup. */
export function PayAccountsPage({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [all, setAll] = useState<Journal[]>([]);
  const [chosen, setChosen] = useState<number[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!client || offline) return;
    loadJournals(client).then(setAll);
    loadSettings(client).then((s) => setChosen(parsePayIds(s[PAY_SETTING])));
  }, [client, offline]);

  const shown = chosen.length ? chosen : all.map((j) => j.id);
  const dupes = new Set(all.filter((j, i) => all.findIndex((x) => x.name === j.name) !== i).map((j) => j.name));

  const toggle = async (id: number, on: boolean) => {
    const next = on ? [...new Set([...shown, id])] : shown.filter((x) => x !== id);
    if (!next.length) {
      setError('Keep at least one account on.');
      return;
    }
    setError('');
    const value = next.length === all.length ? '' : next.join(',');
    setChosen(value ? next : []);
    try {
      const out = await save(settingChange(PAY_SETTING, value));
      setNote(out.status === 'queued' ? 'Saved on the phone. It goes to Odoo when signal is back.' : 'Saved in Odoo.');
    } catch {
      setError('Could not save. Try again.');
    }
  };

  return (
    <Screen title="Payment accounts" subtitle="Shown when a customer pays" testID="mgmt-pay-accounts">
      <Card title="Payment accounts" testID="pay-accounts-card">
        <Body muted>Pick the Odoo cash and bank accounts to offer when you collect payment at delivery or pickup. Turn off the ones you don’t use.</Body>
        {offline ? <Body muted>Connect to Odoo to change this.</Body> : null}
        {all.map((j) => (
          <SwitchRow key={j.id} title={j.name} detail={dupes.has(j.name) ? 'Odoo has two with this name. Rename or archive one in Odoo, Accounting, Configuration, Journals.' : undefined} value={shown.includes(j.id)} onChange={(v) => toggle(j.id, v)} disabled={offline} testID={`pay-acct-${j.id}`} />
        ))}
        {!all.length && !offline ? <Body muted>Odoo has no cash or bank account yet. Add them in Odoo, Accounting, Configuration, Journals.</Body> : null}
        {note ? <Body muted>{note}</Body> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </Card>
      <Button label="Back" kind="plain" onPress={onBack} testID="mgmt-back" />
    </Screen>
  );
}
