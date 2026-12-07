import { useState } from 'react';
import { Body, Button, ErrorText, Field, Screen } from '../components/ui';
import { freeProductCode } from '../lib/codes';
import { useInnerBack } from '../lib/innerBack';
import { useOdoo } from '../lib/useOdoo';
import { useQueue } from '../lib/useQueue';

/**
 * Copy a product: Odoo's own copy carries everything over. Only the name is typed.
 * The copy gets a fresh Internal reference and no barcode (both must be unique).
 * It goes through the queue like every other save.
 */
export function DuplicateProduct({ templateId, name, onBack, onDone }: { templateId: number; name: string; onBack: () => void; onDone: () => void }) {
  const { client, offline } = useOdoo();
  const { save } = useQueue();
  const [text, setText] = useState(`${name} copy`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  useInnerBack(onBack);
  const newName = text.trim();
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const defaults: Record<string, unknown> = { name: newName, barcode: false };
      if (client && !offline) {
        const code = await freeProductCode(client, newName).catch(() => '');
        if (code) defaults.default_code = code;
      } else defaults.default_code = false;
      const r = await save({ label: `Copy of ${name}: ${newName}`, model: 'product.template', method: 'copy', args: [[templateId], defaults], already: { model: 'product.template', domain: [['name', '=', newName]] } });
      setNote(r.status === 'queued' ? 'Saved on the phone. The copy is made in Odoo when signal is back.' : 'Copy made in Odoo.');
      setTimeout(onDone, 800);
    } catch (e) {
      setError(`Odoo said no: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };
  return (
    <Screen title="Duplicate product" subtitle={name} testID="duplicate-product">
      <Body muted>Everything is copied: price, category, photo, tags and settings. Only the name changes. The copy gets its own new code and no barcode. Recipes are not copied.</Body>
      <Field label="Name of the copy" value={text} onChangeText={setText} testID="dup-name" />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Body>{note}</Body> : null}
      <Button label="Make copy" disabled={!newName || newName.toLowerCase() === name.trim().toLowerCase() || busy || !!note} busy={busy} onPress={go} testID="dup-go" />
      <Button label="Back" kind="plain" onPress={onBack} />
    </Screen>
  );
}
