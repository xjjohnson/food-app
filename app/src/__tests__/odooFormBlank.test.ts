import { changedValues, blankValue, type FieldDef } from '../lib/odooForm';

test('blank Internal reference and Barcode are not sent on create', () => {
  const defs: FieldDef[] = [
    { name: 'name', label: 'Name', kind: 'text' },
    { name: 'default_code', label: 'Internal reference', kind: 'text' },
    { name: 'barcode', label: 'Barcode', kind: 'text' },
  ];
  const blank = Object.fromEntries(defs.map((d) => [d.name, blankValue(d)]));
  expect(changedValues(defs, blank, { ...blank, name: 'Cookie' }, true)).toEqual({ name: 'Cookie' });
});
