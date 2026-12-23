import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AppState } from 'react-native';
import { renderRouter } from 'expo-router/testing-library';
import { dayEnd, dayStart, localDay, ymd } from '../lib/dates';
import { setDbKind } from '../lib/dbSwitch';
import { ODOO_STORAGE_KEY, OdooClient, toOdooTime, WAIT_MS } from '../lib/odoo';
import { addSameName, enqueue, loadQueue, NewChange, saveOrQueue, sendQueue } from '../lib/queue';
import { NO_ROLES } from '../lib/roles';
import { deviceSecrets } from '../lib/secrets';
import { loadToday } from '../lib/today';
import { useSteady } from '../lib/useSteady';
import { bakery, URL } from '../testing/fakeOdoo';

const DB = 'https://test.food.example.com|food-test';
const T0 = Date.parse('2026-12-23T01:00:00Z');

/** Just enough Odoo to keep who changed a record and when. `drop` does the work but loses the answer. */
function tinyOdoo(uid = 7) {
  let now = T0;
  const rows: Record<string, unknown>[] = [];
  const o = {
    rows,
    drop: false,
    session: { uid } as OdooClient['session'],
    add: (vals: Record<string, unknown>, by = uid) => {
      const id = rows.length + 1;
      rows.push({ id, ...vals, create_uid: [by, 'x'], write_uid: [by, 'x'], create_date: toOdooTime(now), write_date: toOdooTime(now) });
      return id;
    },
    change: (id: number, vals: Record<string, unknown>, by = uid) => {
      now += 60_000;
      Object.assign(rows.find((r) => r.id === id)!, vals, { write_uid: [by, 'x'], write_date: toOdooTime(now) });
    },
    call: async (_m: string, method: string, args: unknown[]) => {
      await new Promise((r) => setTimeout(r, 1));
      if (method === 'read') return rows.filter((r) => (args[0] as number[]).includes(r.id as number));
      if (method === 'search') {
        const val = (r: Record<string, unknown>, f: string) => (Array.isArray(r[f]) ? (r[f] as unknown[])[0] : r[f]);
        return rows.filter((r) => (args[0] as [string, string, unknown][]).every(([f, op, v]) => (op === '>=' ? String(val(r, f)) >= String(v) : val(r, f) === v))).map((r) => r.id);
      }
      let result: unknown = true;
      if (method === 'create') result = o.add(args[0] as Record<string, unknown>);
      else o.change((args[0] as number[])[0]!, args[1] as Record<string, unknown>);
      if (o.drop) {
        o.drop = false;
        const { OdooError } = jest.requireActual('../lib/odoo') as typeof import('../lib/odoo');
        throw new OdooError('lost', 'network');
      }
      return result;
    },
  };
  return o;
}
const contact = (name: string): NewChange => ({ label: name, model: 'res.partner', method: 'create', args: [{ name }], already: { model: 'res.partner', domain: [['name', '=', name]], byName: true } });
const edit = (id: number, vals: Record<string, unknown>, writeDate: string): NewChange => ({ label: 'edit', model: 'res.partner', method: 'write', args: [[id], vals], expect: { model: 'res.partner', id, writeDate } });

describe('the queue, one change at a time', () => {
  beforeEach(() => AsyncStorage.clear());

  test('saves made at the same moment are all kept', async () => {
    await Promise.all(['a', 'b', 'c'].map((n) => enqueue(AsyncStorage, DB, 7, contact(n))));
    expect((await loadQueue(AsyncStorage)).map((x) => x.label)).toEqual(['a', 'b', 'c']);
  });

  test('a save made while older ones are being sent is sent too, once', async () => {
    for (let wait = 0; wait < 12; wait++) {
      await AsyncStorage.clear();
      const o = tinyOdoo();
      await enqueue(AsyncStorage, DB, 7, contact('a'));
      const sending = sendQueue(o as never, AsyncStorage, DB);
      await new Promise((r) => setTimeout(r, wait));
      await enqueue(AsyncStorage, DB, 7, contact('b'));
      await sending;
      await sendQueue(o as never, AsyncStorage, DB);
      expect(o.rows.map((r) => r.name)).toEqual(['a', 'b']);
      expect(await loadQueue(AsyncStorage)).toEqual([]);
    }
  });

  test('two edits of one record without signal do not block each other', async () => {
    const o = tinyOdoo();
    const id = o.add({ name: 'Peach jelly' });
    const seen = o.rows[0]!.write_date as string;
    await enqueue(AsyncStorage, DB, 7, edit(id, { price: 5 }, seen));
    await enqueue(AsyncStorage, DB, 7, edit(id, { note: 'x' }, seen));
    expect(await sendQueue(o as never, AsyncStorage, DB)).toMatchObject({ sent: 2, left: 0 });
    expect(o.rows[0]).toMatchObject({ price: 5, note: 'x' });
  });

  test('someone else’s change still stops an edit', async () => {
    const o = tinyOdoo();
    const id = o.add({ name: 'Peach jelly' });
    const seen = o.rows[0]!.write_date as string;
    await enqueue(AsyncStorage, DB, 7, edit(id, { price: 5 }, seen), T0);
    o.change(id, { price: 9 }, 3);
    expect((await sendQueue(o as never, AsyncStorage, DB)).stuck).toMatchObject({ conflict: true });
    expect(o.rows[0]).toMatchObject({ price: 9 });
  });

  test('an edit whose answer was lost is not a conflict with itself, nor for the edit behind it', async () => {
    const o = tinyOdoo();
    const id = o.add({ name: 'Peach jelly' });
    const seen = o.rows[0]!.write_date as string;
    o.drop = true;
    expect((await saveOrQueue(o as never, AsyncStorage, DB, 7, edit(id, { price: 5 }, seen), T0)).status).toBe('queued');
    await enqueue(AsyncStorage, DB, 7, edit(id, { note: 'x' }, seen), T0);
    expect(await sendQueue(o as never, AsyncStorage, DB)).toMatchObject({ sent: 2, left: 0 });
  });
});

describe('a new record with a name Odoo already has', () => {
  beforeEach(() => AsyncStorage.clear());

  test('asks, and adds it when the person says it is a different one', async () => {
    const o = tinyOdoo();
    o.add({ name: 'Maria Garcia' }, 3);
    await enqueue(AsyncStorage, DB, 7, contact('Maria Garcia'), T0);
    const r = await sendQueue(o as never, AsyncStorage, DB);
    expect(r.stuck).toMatchObject({ sameName: true });
    expect(o.rows).toHaveLength(1);
    await addSameName(AsyncStorage, r.stuck!.id);
    // Even when the answer to that is lost, it is made once.
    o.drop = true;
    expect((await sendQueue(o as never, AsyncStorage, DB, T0)).offline).toBe(true);
    expect(await sendQueue(o as never, AsyncStorage, DB, T0)).toMatchObject({ sent: 1, left: 0 });
    expect(o.rows).toHaveLength(2);
  });

  test('one that reached Odoo with the answer lost is not made twice and asks nothing', async () => {
    const o = tinyOdoo();
    o.drop = true;
    await saveOrQueue(o as never, AsyncStorage, DB, 7, contact('Maria Garcia'), T0);
    expect(await sendQueue(o as never, AsyncStorage, DB)).toMatchObject({ sent: 1, left: 0 });
    expect(o.rows).toHaveLength(1);
  });
});

describe('noticing signal', () => {
  const signIn = async () => {
    const f = bakery();
    const c = await OdooClient.signIn(f.odoo.fetch, { url: URL, db: 'food-test', login: f.owner.login }, 'key');
    return { ...f, c };
  };

  test('a call that hangs gives up, and one slow answer alone is not "no signal"', async () => {
    const { odoo } = await signIn();
    let hang = false;
    const c = await OdooClient.signIn((u, i) => (hang && !i.body?.includes('"limit":1') ? new Promise(() => undefined) : odoo.fetch(u, i)), { url: URL, db: 'food-test', login: 'owner@example.com' }, 'key').catch(() => null);
    const client = c ?? (await signIn()).c;
    if (c) hang = true;
    else (client as unknown as { fetchFn: unknown }).fetchFn = (u: string, i: { body?: string }) => (i.body?.includes('"limit":1') ? odoo.fetch(u, i as never) : new Promise(() => undefined));
    const heard: boolean[] = [];
    client.onSignal = (ok) => heard.push(ok);
    jest.useFakeTimers();
    try {
      const p = client.call('res.partner', 'search_read', [[]], { fields: ['name'] }).catch((e) => e);
      await jest.advanceTimersByTimeAsync(WAIT_MS.normal + 10);
      expect(await p).toMatchObject({ kind: 'network' });
      await jest.advanceTimersByTimeAsync(10);
      expect(heard).toEqual([true]);
    } finally {
      jest.useRealTimers();
    }
  });

  test('losing and finding signal are both reported', async () => {
    const { odoo, c } = await signIn();
    const heard: boolean[] = [];
    c.onSignal = (ok) => heard.push(ok);
    odoo.offline = true;
    await c.call('res.partner', 'search', [[]]).catch(() => undefined);
    await c.ping();
    expect(heard).toEqual([false]);
    odoo.offline = false;
    expect(await c.ping()).toBe(true);
    expect(heard).toEqual([false, true]);
  });

  test('the Home counts are not read as empty without signal', async () => {
    const { odoo, c } = await signIn();
    odoo.offline = true;
    await expect(loadToday(c, { ...NO_ROLES, owner: true })).rejects.toMatchObject({ kind: 'network' });
  });

  test('signal lost while the app is open: it says so, keeps the lists, and recovers', async () => {
    await AsyncStorage.clear();
    const { odoo, owner } = bakery();
    const t = odoo.create('product.template', { name: 'Peach jelly' });
    const p = odoo.create('product.product', { name: 'Peach jelly', product_tmpl_id: [t, 'Peach jelly'] });
    odoo.create('mrp.bom', { product_tmpl_id: [t, 'Peach jelly'], product_id: [p, 'Peach jelly'], product_qty: 6, product_uom_id: [1, 'Units'], bom_line_ids: [], type: 'normal', active: true });
    globalThis.fetch = ((u: string, i: never) => odoo.fetch(u, i)) as never;
    const login = { url: URL, db: 'food-test', login: owner.login };
    await AsyncStorage.setItem(ODOO_STORAGE_KEY, JSON.stringify(login));
    await deviceSecrets().set('odoo.secret', 'key');
    await setDbKind(AsyncStorage, login, 'test');
    const settle = async () => {
      for (let i = 0; i < 40; i++) await act(async () => undefined);
    };
    const listeners: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
      listeners.push(fn);
      return { remove: () => undefined };
    }) as never);
    await renderRouter('src/app', { initialUrl: '/make/recipes' });
    await settle();
    expect(screen.getByText('Peach jelly')).toBeTruthy();
    // Signal goes: the next page tries Odoo, and the app notices by itself.
    odoo.offline = true;
    await act(async () => router.push('/make/batches'));
    await settle();
    expect(screen.getAllByText(/No signal/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No batches yet/)).toBeNull();
    await act(async () => router.back());
    await settle();
    expect(screen.getByText('Peach jelly')).toBeTruthy();
    expect(screen.queryByText('No recipes yet.')).toBeNull();
    // Signal is back: coming back to the app is enough to notice.
    odoo.offline = false;
    await act(async () => listeners.forEach((fn) => fn('active')));
    await settle();
    expect(screen.queryByText(/No signal/)).toBeNull();
  });
});

test('a form being typed in is not read again when signal changes, until it is saved or left', async () => {
  const h = await renderHook(({ off, typing }: { off: boolean; typing: boolean }) => useSteady(off, typing), { initialProps: { off: false, typing: false } });
  await h.rerender({ off: true, typing: true });
  expect(h.result.current).toBe(false);
  await h.rerender({ off: true, typing: false });
  expect(h.result.current).toBe(true);
});

describe('days are the phone’s days', () => {
  test('a time from Odoo becomes the day it was here', () => {
    const evening = new Date(2026, 11, 22, 21, 30);
    expect(localDay(toOdooTime(evening.getTime()))).toBe('2026-12-22');
    expect(localDay('2026-12-22')).toBe('2026-12-22');
    expect(localDay(false)).toBe('');
    expect(ymd(evening)).toBe('2026-12-22');
  });
  test('a day is searched from its own start to its own end', () => {
    expect(dayStart('2026-12-22')).toBe(toOdooTime(new Date(2026, 11, 22, 0, 0, 0).getTime()));
    expect(dayEnd('2026-12-22')).toBe(toOdooTime(new Date(2026, 11, 22, 23, 59, 59).getTime()));
  });
});
