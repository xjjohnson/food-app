import { useEffect, useState } from 'react';
import { Body, Button, Card, ErrorText, Field, Row, Screen } from '../components/ui';
import { useInnerBack } from '../lib/innerBack';
import { addStandardUnits, allUnitNames, loadUnits, missingStandard, unitDetail, UNIT_SECTIONS, type UnitRow } from '../lib/units';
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
  const [standard, setStandard] = useState<{ name: string; factor: number; of: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useInnerBack(open !== null ? () => setOpen(null) : standard ? () => setStandard(null) : null);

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
  if (standard)
    return (
      <Screen title="Add standard units" subtitle="Common kitchen units, with the right amounts" testID="units-standard">
        <Body muted>This adds these to Odoo. Units Odoo already has are left exactly as they are.</Body>
        {error ? <ErrorText>{error}</ErrorText> : null}
        {note ? <Body>{note}</Body> : null}
        <Card testID="units-standard-list">
          {standard.map((u) => (
            <Row key={u.name} title={u.name} detail={`Contains ${u.factor} ${u.of}`} />
          ))}
          {!standard.length ? <Body>Nothing missing. Odoo has all of them.</Body> : null}
        </Card>
        {standard.length ? (
          <Button
            label={`Add ${standard.length} unit${standard.length === 1 ? '' : 's'} to Odoo`}
            busy={busy}
            disabled={!client || offline}
            testID="units-standard-add"
            onPress={async () => {
              if (!client) return;
              setBusy(true);
              setError('');
              try {
                const r = await addStandardUnits(client);
                setNote(`Added ${r.made.length}.${r.skipped.length ? ` Skipped ${r.skipped.join(', ')}: Odoo has no unit to measure them from.` : ''}`);
                setStandard(missingStandard(await allUnitNames(client)));
              } catch (e) {
                setError(`Odoo would not do that. ${e instanceof Error ? e.message : String(e)}`);
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
        <Button label="Back" kind="plain" onPress={() => setStandard(null)} testID="units-standard-back" />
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
      <Button
        label="Add standard units"
        kind="plain"
        disabled={!client || offline}
        testID="unit-standard"
        onPress={async () => {
          if (!client) return;
          setError('');
          setNote('');
          try {
            setStandard(missingStandard(await allUnitNames(client)));
          } catch (e) {
            setError(`Couldn’t read the units from Odoo. ${e instanceof Error ? e.message : String(e)}`);
          }
        }}
      />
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
