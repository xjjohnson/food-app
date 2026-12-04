/**
 * The optional FS Crew add-on on the business's Odoo (xjjohnson/fs-crew-odoo,
 * parts fs_crew and fs_crew_food). The app works without it. After sign-in it
 * asks `fs_crew.status.get_status()`; when Odoo says there is no such model,
 * the add-on is absent and the app keeps its own ways of saving. Otherwise
 * each feature is used only when it is in the answer's `features` list.
 *
 * Reading the status writes nothing. Kept free of React; the client is passed
 * in.
 */
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

/** The add-on's "works with app" number this app was built for. A higher one means a change this app cannot ignore. */
export const APP_COMPATIBLE = 1;

export interface AddonStatus {
  /** The add-on answered. */
  present: boolean;
  version: string;
  /** The add-on's compatibility number. */
  compatible: number;
  /** Feature names the add-on lists. Empty when absent or when it is newer than this app wants. */
  features: string[];
  /** True when the add-on needs a newer app than this one. Its features are then not used. */
  tooNew: boolean;
  /** True when the add-on said it is waiting for a restart to finish an update. */
  restartPending: boolean;
}

export const NO_ADDON: AddonStatus = { present: false, version: '', compatible: 0, features: [], tooNew: false, restartPending: false };

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Turns Odoo's answer into a status; anything unreadable counts as no add-on. */
export function parseStatus(raw: unknown): AddonStatus {
  if (!raw || typeof raw !== 'object') return NO_ADDON;
  const r = raw as Record<string, unknown>;
  if (r.addon !== 'fs_crew') return NO_ADDON;
  const compatible = typeof r.compatible === 'number' ? r.compatible : 0;
  const tooNew = compatible > APP_COMPATIBLE;
  const listed = Array.isArray(r.features) ? r.features.filter((f): f is string => typeof f === 'string') : [];
  return { present: true, version: str(r.version), compatible, features: tooNew ? [] : listed, tooNew, restartPending: r.restart_pending === true };
}

/**
 * Asks the add-on what it can do. `null` means Odoo could not be reached at
 * all (so the last known answer should stay); an Odoo without the add-on gives
 * NO_ADDON.
 */
export async function loadAddonStatus(c: Client): Promise<AddonStatus | null> {
  try {
    return parseStatus(await c.call('fs_crew.status', 'get_status', [], {}));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // "Object fs_crew.status doesn't exist" and similar: the add-on is not installed.
    if (/doesn't exist|does not exist|KeyError|no such model|Unknown model/i.test(msg)) return NO_ADDON;
    // Rights or any other refusal: the add-on is not usable by this person right now.
    if (/access|not allowed|permission/i.test(msg)) return NO_ADDON;
    return null;
  }
}

export const hasFeature = (s: AddonStatus | null | undefined, feature: string): boolean => !!s && s.present && s.features.includes(feature);

/** A fresh request id for an add-on save, made once when the change is queued so a resend does nothing. */
export function newRequestId(now = Date.now(), rnd = Math.random()): string {
  return `food-${now.toString(36)}-${Math.floor(rnd * 36 ** 6).toString(36).padStart(6, '0')}`;
}

let active: AddonStatus = NO_ADDON;

/** Set by the app after each status answer, so code far from a screen can ask whether a feature is on. */
export const setActiveAddon = (s: AddonStatus) => {
  active = s;
};

/** True when the add-on lists this feature right now. False with no add-on or no answer yet. */
export const addonHas = (feature: string): boolean => hasFeature(active, feature);

/** A save made as a plain call to an add-on method, with a request id so a resend does nothing. */
export function addonCall(label: string, model: string, method: string, args: unknown[], kwargs: Record<string, unknown> = {}, requestId = newRequestId()): NewChange {
  return { label, model, method, args, kwargs: { ...kwargs, request_id: requestId } };
}

/** Makes one add-on record, once: `vals` for `model`, remembered by request id (core's create-once call). */
export function addonCreateOnce(label: string, model: string, vals: Record<string, unknown>, requestId = newRequestId()): NewChange {
  return { label, model: 'fs_crew.request.once', method: 'fs_crew_create_once', args: [requestId, model, vals] };
}

export interface Capabilities {
  odooVersion: string;
  /** Which Odoo apps are installed, by the add-on's names (inventory, manufacturing, sales, purchase, pointOfSale, accounting, website, surveys, expiry, ...). */
  apps: Record<string, boolean>;
  /** Which Odoo settings are on (storageLocations, lots, expiry, ...). */
  settings: Record<string, boolean>;
}

const flags = (v: unknown): Record<string, boolean> =>
  v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, x === true])) : {};

/** What this Odoo has, read by one call to the add-on. null when the add-on does not offer it or Odoo would not say. Read only. */
export async function loadCapabilities(c: Client): Promise<Capabilities | null> {
  if (!addonHas('capabilities')) return null;
  try {
    const r = (await c.call('fs_crew.status', 'get_capabilities', [], {})) as Record<string, unknown> | null;
    if (!r || typeof r !== 'object') return null;
    return { odooVersion: str(r.odooVersion), apps: flags(r.apps), settings: flags(r.settings) };
  } catch {
    return null;
  }
}
