/**
 * The app's own few small records (unit matches, market day, test batches,
 * events, delivery routes), kept in Odoo so every phone sees the same. Each
 * one is one line in Odoo's own system settings (Settings, Technical, System
 * Parameters), named "food_app.<key>". Only Odoo admins can read and write
 * those. The app never changes an Odoo setting; this is only its own data.
 *
 * Older versions kept these as "key=value" lines in the notes of a contact
 * called "Food app settings". The owner moves them across once with a button
 * in Management; until then they are read from the contact.
 *
 * Kept free of React; the client is passed in.
 */
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

/** The contact older versions used. Only read, to move its lines across. */
export const SETTINGS_NAME = 'Food app settings';
export const PARAM_PREFIX = 'food_app.';
const MOVED_KEY = `${PARAM_PREFIX}moved_from_contact`;

export type Settings = Record<string, string>;

const strip = (html: string) =>
  html
    .replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');

/** Reads old "key=value" lines from a contact's notes. */
export function parseSettings(comment: unknown): Settings {
  const out: Settings = {};
  if (typeof comment !== 'string') return out;
  for (const line of strip(comment).split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export const writeSettings = (s: Settings) =>
  Object.entries(s)
    .map(([k, v]) => `<p>${k}=${v}</p>`)
    .join('');

async function loadLegacy(c: Client): Promise<Settings> {
  try {
    const [p] = (await c.call('res.partner', 'search_read', [[['name', '=', SETTINGS_NAME]]], { fields: ['comment'], limit: 1 })) as { comment?: unknown }[];
    return parseSettings(p?.comment);
  } catch {
    return {};
  }
}

async function loadParams(c: Client): Promise<{ id: number; key: string; value: string }[]> {
  const rows = (await c.call('ir.config_parameter', 'search_read', [[['key', '=like', `${PARAM_PREFIX}%`]]], { fields: ['key', 'value'] })) as { id: number; key: string; value: unknown }[];
  return rows.map((r) => ({ id: r.id, key: r.key, value: typeof r.value === 'string' ? r.value : '' }));
}

/** The settings. Before the move, the old contact's lines are read as well. {} when nothing can be read. */
export async function loadSettings(c: Client): Promise<Settings> {
  let params: { key: string; value: string }[] = [];
  try {
    params = await loadParams(c);
  } catch {
    params = [];
  }
  const moved = params.some((p) => p.key === MOVED_KEY);
  const out: Settings = moved ? {} : await loadLegacy(c);
  for (const p of params) if (p.key !== MOVED_KEY && p.value !== '') out[p.key.slice(PARAM_PREFIX.length)] = p.value;
  return out;
}

/** Saves one setting in Odoo's system settings. An empty value removes it. Goes through the queue. */
export function settingChange(key: string, value: string): NewChange {
  return {
    label: `Setting ${key} = ${value}`,
    model: 'ir.config_parameter',
    method: 'write',
    args: [],
    step: { kind: 'setting', key, value },
  };
}

/** Runs a setting step: finds the one line and changes it. Safe to run twice. */
export async function runSetting(c: Client, key: string, value: string): Promise<void> {
  const full = `${PARAM_PREFIX}${key}`;
  const [p] = (await c.call('ir.config_parameter', 'search_read', [[['key', '=', full]]], { fields: ['value'], limit: 1 })) as { id: number }[];
  if (!value) {
    if (p) await c.call('ir.config_parameter', 'unlink', [[p.id]], {});
    return;
  }
  if (p) await c.call('ir.config_parameter', 'write', [[p.id], { value }], {});
  else await c.call('ir.config_parameter', 'create', [{ key: full, value }], {});
}

/**
 * Owner tap: copies every line of the old contact into system settings
 * (never over one already there), then marks the move done so the contact is
 * no longer read. Safe to run twice. Returns how many lines were copied.
 */
export async function moveFromContact(c: Client): Promise<number> {
  const old = await loadLegacy(c);
  const have = new Set((await loadParams(c)).map((p) => p.key));
  let n = 0;
  for (const [k, v] of Object.entries(old)) {
    if (!v || have.has(`${PARAM_PREFIX}${k}`)) continue;
    await runSetting(c, k, v);
    n++;
  }
  await runSetting(c, 'moved_from_contact', '1');
  return n;
}

/** True when the move was done, so the old contact can be deleted. */
export async function movedFromContact(c: Client): Promise<boolean> {
  try {
    return (await loadParams(c)).some((p) => p.key === MOVED_KEY);
  } catch {
    return false;
  }
}
