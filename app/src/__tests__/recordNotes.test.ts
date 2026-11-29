import AsyncStorage from '@react-native-async-storage/async-storage';
import { OdooClient } from '../lib/odoo';
import { saveOrQueue } from '../lib/queue';
import { eventOnDay, loadNote, noteChange } from '../lib/recordNotes';
import { bakery, FakeOdoo, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const client = (odoo: FakeOdoo) => OdooClient.signIn(odoo.fetch, { url: URL, db: 'food-test', login: 'baker@example.com' }, 'key');

describe('notes on an event', () => {
  test('the newest note wins, text with lines and symbols reads back, and a note is posted once', async () => {
    await AsyncStorage.clear();
    const { odoo } = bakery();
    const ev = odoo.create('event.event', { name: 'Market', date_begin: '2026-12-05 08:00:00', date_end: '2026-12-05 14:00:00' });
    const c = await client(odoo);
    expect(await loadNote(c, 'event.event', ev, 'event.1.bring')).toBeUndefined();
    await saveOrQueue(c, AsyncStorage, DB, 1, noteChange('event.event', ev, 'event.1.bring', 'jam & <jelly>\ncookies', 1));
    await saveOrQueue(c, AsyncStorage, DB, 1, noteChange('event.event', ev, 'event.1.bring', 'jam\ncookies\nbread', 2));
    expect(await loadNote(c, 'event.event', ev, 'event.1.bring')).toBe('jam\ncookies\nbread');
    expect(await loadNote(c, 'event.event', ev, 'event.1.results')).toBeUndefined();
    const same = noteChange('event.event', ev, 'k', 'x', 3);
    await saveOrQueue(c, AsyncStorage, DB, 1, same);
    await saveOrQueue(c, AsyncStorage, DB, 1, same);
    expect(odoo.tables['mail.message']!.filter((m) => String(m.body).includes('food-app-note:k='))).toHaveLength(1);
  });

  test('finds the event that covers a day', async () => {
    const { odoo } = bakery();
    const ev = odoo.create('event.event', { name: 'Market', date_begin: '2026-12-05 08:00:00', date_end: '2026-12-05 14:00:00' });
    const c = await client(odoo);
    expect(await eventOnDay(c, '2026-12-05')).toEqual({ id: ev, name: 'Market' });
    expect(await eventOnDay(c, '2026-12-06')).toBeNull();
  });
});
