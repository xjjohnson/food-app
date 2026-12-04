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
import { addonHas, newRequestId } from './addon';
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

/** The contact older versions used. Only read, to move its lines across. */
export const SETTINGS_NAME = 'Food app settings';
export const PARAM_PREFIX = 'food_app.';
const MOVED_KEY = `${PARAM_PREFIX}moved_from_contact`;

export type Settings = Record<string, string>;

/** In the add-on's settings every key of the app starts with this. */
export const ADDON_PREFIX = 'food.';
const SETTING_MODEL = 'fs_crew.app.setting';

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

/** What the add-on's settings hold for this app, without the prefix. Empty values are left out. */
export async function loadAddonSettings(c: Client): Promise<Settings> {
  const all = (await c.call(SETTING_MODEL, 'fs_crew_settings', [], {})) as Record<string, unknown> | null;
  const out: Settings = {};
  for (const [k, v] of Object.entries(all ?? {})) if (k.startsWith(ADDON_PREFIX) && typeof v === 'string' && v !== '') out[k.slice(ADDON_PREFIX.length)] = v;
  return out;
}

/** The settings kept the older way: system parameters, and before them the old contact's lines. {} when nothing can be read. */
export async function loadOldSettings(c: Client): Promise<Settings> {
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

/** The settings. With the add-on's settings on, what it holds wins and older lines not moved yet still show. */
export async function loadSettings(c: Client): Promise<Settings> {
  const old = await loadOldSettings(c);
  if (!addonHas('settings')) return old;
  try {
    return { ...old, ...(await loadAddonSettings(c)) };
  } catch {
    return old;
  }
}

/** Saves one setting in Odoo's system settings. An empty value removes it. Goes through the queue. */
/** Kept so a save queued by an earlier version still goes through. Nothing new uses it. */
export function settingChange(key: string, value: string): NewChange {
  const addon = addonHas('settings');
  return {
    label: `Setting ${key} = ${value}`,
    model: addon ? SETTING_MODEL : 'ir.config_parameter',
    method: addon ? 'fs_crew_save_setting' : 'write',
    args: [],
    step: { kind: 'setting', key, value, ...(addon ? { via: 'addon' as const, requestId: newRequestId() } : {}) },
  };
}

/** Runs a setting step: finds the one line and changes it. Safe to run twice. */
export async function runSetting(c: Client, key: string, value: string, via?: 'addon', requestId?: string): Promise<void> {
  if (via === 'addon') {
    // The add-on cannot delete a key: a cleared setting is saved empty, and empty reads as not set.
    await c.call(SETTING_MODEL, 'fs_crew_save_setting', [`${ADDON_PREFIX}${key}`, value], requestId ? { request_id: requestId } : {});
    return;
  }
  const full = `${PARAM_PREFIX}${key}`;
  const [p] = (await c.call('ir.config_parameter', 'search_read', [[['key', '=', full]]], { fields: ['value'], limit: 1 })) as { id: number }[];
  if (!value) {
    if (p) await c.call('ir.config_parameter', 'unlink', [[p.id]], {});
    return;
  }
  if (p) await c.call('ir.config_parameter', 'write', [[p.id], { value }], {});
  else await c.call('ir.config_parameter', 'create', [{ key: full, value }], {});
}

/** Marks the old contact as fully moved, so it is no longer read and can be deleted. */
export const markMoved = (c: Client) => runSetting(c, 'moved_from_contact', '1');

/** True when the move was done, so the old contact can be deleted. */
export async function movedFromContact(c: Client): Promise<boolean> {
  try {
    return (await loadParams(c)).some((p) => p.key === MOVED_KEY);
  } catch {
    return false;
  }
}

/** Keys the add-on should have before anyone but the Owner saves them (the others are made when the Owner first saves). */
export const KNOWN_KEYS = ['pay_journals', 'cottage.rules'];

export interface AddonMovePlan {
  /** Older lines the add-on does not hold yet. */
  toMove: { key: string; value: string }[];
  /** Lines the add-on already holds (left alone, never overwritten). */
  already: number;
  /** Keys that will be made empty so helpers can save them later. */
  toMake: string[];
}

/** What the owner's tap would do, counted first. Writes nothing. */
export async function planAddonMove(c: Client): Promise<AddonMovePlan> {
  const old = await loadOldSettings(c);
  const mine = await loadAddonSettings(c);
  const all = (await c.call(SETTING_MODEL, 'fs_crew_settings', [], {})) as Record<string, unknown> | null;
  const have = (k: string) => Object.prototype.hasOwnProperty.call(all ?? {}, `${ADDON_PREFIX}${k}`);
  const toMove = Object.entries(old).filter(([k]) => !(k in mine)).map(([key, value]) => ({ key, value }));
  const toMake = KNOWN_KEYS.filter((k) => !have(k) && !(k in old));
  return { toMove, already: Object.keys(mine).length, toMake };
}

/** Copies older lines into the add-on and makes the known keys. Never overwrites a value the add-on has. Safe to run twice. */
export async function moveToAddon(c: Client): Promise<{ moved: number; failed: number }> {
  const plan = await planAddonMove(c);
  let moved = 0;
  let failed = 0;
  for (const { key, value } of plan.toMove) {
    try {
      await runSetting(c, key, value, 'addon', `move-${key}`);
      moved++;
    } catch {
      failed++;
    }
  }
  for (const key of plan.toMake) {
    try {
      await runSetting(c, key, '', 'addon', `make-${key}`);
    } catch {
      failed++;
    }
  }
  return { moved, failed };
}
