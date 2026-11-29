import { useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { loadUnits, unitDetail, UNIT_SECTIONS, type UnitRow } from '../lib/units';
import { useOdoo } from '../lib/useOdoo';
import { useRoles } from '../lib/useRoles';
import { GenericForm } from './GenericForm';

/** Odoo's Units and Packagings list: view, add and change. Owner only (it sits in Management). */
export function UnitsScreen({ onBack }: { onBack: () => void }) {
  const { client, offline } = useOdoo();
  const { roles } = useRoles();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<UnitRow[] | null>(null);
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [error, setError] = useState('');
  useInnerBack(open !== null ? () => setOpen(null) : null);

  useEffect(() => {
    if (!client || offline || open !== null) return;
    setError('');
    const t = setTimeout(() => {
      loadUnits(client, text)
        .then(setRows)
        .catch((e) => setError(`Couldn’t read the units from Odoo. ${e instanceof Error ? e.message : String(e)}`));
    }, text ? 250 : 0);
    return () => clearTimeout(t);
  }, [client, offline, text, open]);

  if (!roles.owner)
    return (
      <Screen title="Units">
        <Body>Only the owner can open this.</Body>
      </Screen>
    );
  if (open !== null)
    return (
      <GenericForm
        model="uom.uom"
        recordId={open === 'new' ? null : open}
        title="Unit"
        noun="Unit"
        sections={UNIT_SECTIONS}
        required={['name']}
        defaults={{ active: true }}
        testID="unit-form"
        onBack={() => setOpen(null)}
      />
    );

  return (
    <Screen title="Units" subtitle="Odoo’s Units and Packagings list" testID="units-list-screen">
      <Button label="Add a unit" onPress={() => setOpen('new')} testID="unit-add" />
      <Field label="Search by name" value={text} onChangeText={setText} testID="unit-search" />
      {offline ? <Body muted>No signal. The list comes from Odoo.</Body> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Card testID="unit-list">
        {rows?.map((u) => (
          <Row key={u.id} title={u.name} detail={unitDetail(u) || undefined} onPress={() => setOpen(u.id)} testID={`unit-${u.id}`} />
        ))}
        {rows && !rows.length ? <Body muted>No units match.</Body> : null}
        {!rows && !error ? <Body muted>Reading from Odoo…</Body> : null}
      </Card>
      <Button label="Back" kind="plain" onPress={onBack} testID="units-back" />
    </Screen>
  );
}
