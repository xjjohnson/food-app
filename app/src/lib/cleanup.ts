/**
 * Clean up test data (Developer screen, owner only). Odoo itself does the
 * deleting, through the small "food_test_reset" addon on the server (kept on the test server, not in this repo): Odoo
 * refuses to delete posted invoices, done batches and lots with stock, so the
 * addon does it. The phone only asks, shows counts first and, afterwards,
 * forgets its own saved copies and waiting changes for this database so
 * nothing old is ever sent back. Kept free of React.
 */
import { clearCache } from './dataCache';
import { OdooError } from './odoo';

export const CLEANUP_MODEL = 'food.test.reset';

export interface CleanupCount {
  label: string;
  count: number;
}
export interface CleanupArea {
  id: string;
  label: string;
  counts: CleanupCount[];
}
export interface CleanupPreview {
  database: string;
  armed: boolean;
  secondsLeft: number;
  lastRun: string;
  areas: CleanupArea[];
}

interface Caller {
  call(model: string, method: string, args?: unknown[], kwargs?: Record<string, unknown>): Promise<unknown>;
}

/** Shown when the addon is not on this Odoo. The addon is not in the repo; it is kept on the test server only. */
export const INSTALL_STEPS = [
  'The cleanup addon (“Food app: clean up test data”) is kept on the test server only. It is not in the app’s code.',
  'To use it on another Odoo, install it there first (Apps, Update Apps List, Install), after a backup.',
  'Then come back here and press Check again.',
];

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** What is there, or null when the addon is not installed. Other problems are thrown. */
export async function readCleanup(c: Caller): Promise<CleanupPreview | null> {
  let raw: unknown;
  try {
    raw = await c.call(CLEANUP_MODEL, 'preview');
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/doesn't exist|does not exist|object .* doesn't exist|KeyError|Unknown model|not found/i.test(m)) return null;
    throw e;
  }
  const r = (raw ?? {}) as { database?: unknown; armed?: unknown; seconds_left?: unknown; last_run?: unknown; areas?: unknown };
  const areas = Array.isArray(r.areas) ? r.areas : [];
  return {
    database: typeof r.database === 'string' ? r.database : '',
    armed: r.armed === true,
    secondsLeft: num(r.seconds_left),
    lastRun: typeof r.last_run === 'string' ? r.last_run : '',
    areas: areas.map((a: { id?: unknown; label?: unknown; counts?: unknown }) => ({
      id: String(a.id ?? ''),
      label: String(a.label ?? ''),
      counts: (Array.isArray(a.counts) ? a.counts : []).map((x: { label?: unknown; count?: unknown }) => ({ label: String(x.label ?? ''), count: num(x.count) })),
    })),
  };
}

export const areaTotal = (a: CleanupArea) => a.counts.reduce((n, x) => n + x.count, 0);

/** The typed name must match the database exactly (spaces at the ends do not count). */
export const nameMatches = (typed: string, database: string) => !!database && typed.trim() === database;

/** Cleanup mode on: Odoo checks the typed name too. */
export async function armCleanup(c: Caller, typed: string): Promise<void> {
  await c.call(CLEANUP_MODEL, 'arm', [typed.trim()]);
}

export async function disarmCleanup(c: Caller): Promise<void> {
  await c.call(CLEANUP_MODEL, 'disarm');
}

/** Sentence for the confirm box: "42 sales orders, 17 payments" for the chosen areas. */
export function summary(areas: CleanupArea[], chosen: string[]): string {
  const lines = areas
    .filter((a) => chosen.includes(a.id))
    .map((a) => `${a.label}: ${a.counts.filter((x) => x.count > 0).map((x) => `${x.count} ${x.label.toLowerCase()}`).join(', ') || 'nothing there'}`);
  return lines.join('\n');
}

/**
 * Deletes the chosen areas in Odoo, then forgets the phone's saved copies
 * (they show records that no longer exist). The screen also drops the
 * waiting changes for this database, through the queue.
 */
export async function runCleanup(c: Caller, storage: Parameters<typeof clearCache>[0], chosen: string[], typed: string): Promise<void> {
  if (!chosen.length) throw new OdooError('Pick at least one area.', 'server');
  await c.call(CLEANUP_MODEL, 'run', [chosen, typed.trim()]);
  await clearCache(storage);
}
