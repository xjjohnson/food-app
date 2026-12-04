/**
 * Small typed records kept as notes on an Odoo record (an event), so anyone
 * who can open that record can save them, not only an Odoo admin. Each save
 * is one new note "food-app-note:<key>=<value>"; the newest note wins and the
 * older ones stay as a history. Kept free of React; the client is passed in.
 */
import { addonCall, addonHas } from './addon';
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

const EVENT_NOTES = 'fs_crew.food.event.note';
/** How the add-on names an Odoo event. */
const eventRef = (id: number) => `event.event:${id}`;
const prefix = (key: string) => `food-app-note:${key}=`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>');
const unesc = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '')
    .replace(/<p>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** The newest saved value for this key on the record, or undefined when none. */
export async function loadNote(c: Client, model: string, id: number, key: string): Promise<string | undefined> {
  if (model === 'event.event' && addonHas('food_event_notes')) {
    try {
      const mine = (await c.call(EVENT_NOTES, 'food_event_notes', [eventRef(id)], {})) as Record<string, unknown> | null;
      if (mine && typeof mine[key] === 'string') return mine[key] as string;
    } catch {
      // Fall back to the older notes.
    }
  }
  const rows = (await c.call('mail.message', 'search_read', [[['model', '=', model], ['res_id', '=', id], ['body', 'ilike', prefix(key)]]], { fields: ['body'], order: 'id desc', limit: 1 })) as { id: number; body?: unknown }[];
  const body = typeof rows[0]?.body === 'string' ? rows[0].body : '';
  const at = body.indexOf(prefix(key));
  if (at < 0) return undefined;
  const rest = body.slice(at + prefix(key).length);
  const end = rest.indexOf('<small>');
  return unesc(end >= 0 ? rest.slice(0, end) : rest).trim();
}

/** The newest saved value for this key on each of the records, by record id. Records with none are left out. */
export async function loadNotes(c: Client, model: string, ids: number[], key: string): Promise<Record<number, string>> {
  if (!ids.length) return {};
  const rows = (await c.call('mail.message', 'search_read', [[['model', '=', model], ['res_id', 'in', ids], ['body', 'ilike', prefix(key)]]], { fields: ['body', 'res_id'], order: 'id desc', limit: 500 })) as { res_id: number; body?: unknown }[];
  const out: Record<number, string> = {};
  for (const r of rows) {
    if (r.res_id in out || typeof r.body !== 'string') continue;
    const at = r.body.indexOf(prefix(key));
    if (at < 0) continue;
    const rest = r.body.slice(at + prefix(key).length);
    const end = rest.indexOf('<small>');
    out[r.res_id] = unesc(end >= 0 ? rest.slice(0, end) : rest).trim();
  }
  return out;
}

/** Saves a value as a new note on the record. Posted once even if sent twice. */
export function noteChange(model: string, id: number, key: string, value: string, now = Date.now()): NewChange {
  if (model === 'event.event' && addonHas('food_event_notes')) return addonCall(`Save ${key.split('.')[0]} note`, EVENT_NOTES, 'food_save_event_note', [eventRef(id), key, value]);
  return {
    label: `Save ${key.split('.')[0]} note`,
    model,
    method: 'message_post',
    args: [],
    step: { kind: 'note', model, resId: id, tag: `food-app-rev-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, body: `${prefix(key)}${esc(value)}` },
  };
}

/** The Odoo event that covers this day (year-month-day), or null. */
export async function eventOnDay(c: Client, day: string): Promise<{ id: number; name: string } | null> {
  const [e] = (await c.call('event.event', 'search_read', [[['date_begin', '<=', `${day} 23:59:59`], ['date_end', '>=', `${day} 00:00:00`]]], { fields: ['name'], limit: 1 })) as { id: number; name?: string }[];
  return e ? { id: e.id, name: String(e.name ?? '') } : null;
}

/** Makes the Odoo event for a market day, once even if sent twice. It covers the whole day. */
export function eventChange(name: string, day: string): NewChange {
  const begin = `${day} 06:00:00`;
  return {
    label: `New event: ${name}`,
    model: 'event.event',
    method: 'create',
    args: [{ name, date_begin: begin, date_end: `${day} 23:00:00` }],
    already: { model: 'event.event', domain: [['name', '=', name], ['date_begin', '=', begin]] },
  };
}
