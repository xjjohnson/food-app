/**
 * Talking to the business's Odoo 19: signing in and calling any model.
 *
 * Uses Odoo's JSON-RPC endpoint (/jsonrpc) with the person's password or an
 * API key (Odoo: Preferences > Account Security > New API key). Odoo is the
 * single source of truth: every save in the app goes through here.
 *
 * Kept free of React. The network call is passed in, so tests use a fake
 * server.
 */
import { flakyDrop, forceOldConnection, pretendOffline, SLOW_MS, weakSignal } from './devFlags';
import { toJson2 } from './json2';
import { log } from './log';

export const ODOO_STORAGE_KEY = 'odoo/v1';

export interface OdooLogin {
  /** "https://food.example.com" or an odoo.com address. */
  url: string;
  db: string;
  login: string;
}

export interface OdooSession extends OdooLogin {
  uid: number;
  name: string;
  /** The person's company (res.company id). */
  companyId: number;
  /** The person's own contact (res.partner id). */
  partnerId: number;
  /** "19.0" and so on, from Odoo itself. Empty if Odoo wouldn't say. */
  serverVersion: string;
}

export type Fetch = (url: string, init: { method: 'POST' | 'GET'; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** network: no signal or wrong address. login: Odoo said no. server: Odoo refused the change. conflict: the record changed in Odoo after the person opened it. same: Odoo already has one with this name. */
export class OdooError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'login' | 'server' | 'conflict' | 'same',
  ) {
    super(message);
  }
}

/** True when a call failed because Odoo couldn't be reached, so what the screen already shows should stay. */
export const isNoSignal = (e: unknown) => e instanceof OdooError && e.kind === 'network';

/** For a list that couldn't be read: keep what is shown when there is no signal, else show it as empty. */
export const orKeep =
  <T, E>(e: unknown, empty: E) =>
  (shown: T): T | E =>
    isNoSignal(e) ? shown : empty;

/** How long to wait for Odoo before treating a call as no signal. Buttons that make Odoo work (confirm, validate) and photos get longer. */
export const WAIT_MS = { normal: 30_000, action: 60_000, big: 120_000, ping: 8_000 };

function waitFor(name: string, body: string | undefined): number {
  if ((body?.length ?? 0) > 100_000) return WAIT_MS.big;
  return /[./](search_read|read|search|search_count|fields_get|name_search|has_group|write|create|version|sign in)$|^sign in$/.test(name) ? WAIT_MS.normal : WAIT_MS.action;
}

/** A fetch, and reading its answer, that gives up after a while. A phone with one bar can otherwise wait for minutes. */
function limited(fetchFn: Fetch, ms: number): Fetch {
  return async (url, init) => {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Odoo took too long to answer.'));
        stop.abort();
      }, ms);
    });
    late.catch(() => undefined);
    try {
      const res = await Promise.race([fetchFn(url, { ...init, signal: stop.signal }), late]);
      const answer = await Promise.race([res.json().then((v) => ({ v }), (e: unknown) => ({ e })), late]);
      return { ok: res.ok, status: res.status, json: async () => { if ('e' in answer) throw answer.e; return answer.v; } };
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Tidies what was typed: adds https://, drops a trailing slash and /web or /odoo paths. */
export function cleanUrl(url: string): string {
  let u = url.trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  u = u.replace(/[?#].*$/, '').replace(/\/+(web|odoo|shop)(\/.*)?$/i, '').replace(/\/+$/, '');
  return u;
}

/** True for a plain http:// address that isn't this phone or a home network (keys must not travel unprotected). */
export function isInsecureUrl(url: string): boolean {
  const m = cleanUrl(url).match(/^http:\/\/([^/:]+)/i);
  if (!m) return false;
  const h = m[1]!.toLowerCase();
  return !(h === 'localhost' || h === '10.0.2.2' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.endsWith('.local'));
}

/** The database name an odoo.com address usually uses: "acme" for acme.odoo.com. */
export function guessDb(url: string): string {
  const m = cleanUrl(url).match(/^https?:\/\/([^./]+)\.odoo\.com$/i);
  return m ? m[1]! : '';
}

let rpcId = 0;

/** A call this slow is logged even if it is a quick kind of read. */
const SLOW_CALL_MS = 2000;

/** What a call was, for the log: "mrp.production.create" or "sign in". Never what was sent. */
function callName(service: string, method: string, args: unknown[]): string {
  if (service === 'object' && typeof args[3] === 'string' && typeof args[4] === 'string') return `${args[3]}.${args[4]}`;
  if (service === 'common' && method === 'authenticate') return 'sign in';
  return `${service}.${method}`;
}

async function rpc(fetchFn: Fetch, url: string, service: string, method: string, args: unknown[], wait?: number): Promise<unknown> {
  const name = callName(service, method, args);
  const started = Date.now();
  try {
    const result = await rpcOnce(fetchFn, url, service, method, args, wait ?? 0);
    const ms = Date.now() - started;
    // Quick reads are left out: hundreds of them hide what matters. Writes, slow calls and failures stay.
    const quickRead = /\.(search_read|read|search_count|search|fields_get|has_group|name_search|name_get)$/.test(name);
    if (!quickRead || ms >= SLOW_CALL_MS) log.info('odoo', `${name} ok ${ms} ms${ms >= SLOW_CALL_MS ? ' (slow)' : ''}`);
    return result;
  } catch (e) {
    log.error('odoo', `${name} failed after ${Date.now() - started} ms: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  }
}

async function rpcOnce(fetchFn: Fetch, url: string, service: string, method: string, args: unknown[], wait: number): Promise<unknown> {
  let res;
  try {
    if (pretendOffline()) throw new Error('Pretend offline is on (Developer screen).');
    if (weakSignal() === 'slow') await new Promise((r) => setTimeout(r, SLOW_MS));
    if (flakyDrop()) throw new Error('Weak signal test: this call was dropped (Developer screen).');
    const body = JSON.stringify({ jsonrpc: '2.0', method: 'call', params: { service, method, args }, id: ++rpcId });
    res = await limited(fetchFn, wait || waitFor(callName(service, method, args), body))(`${url}/jsonrpc`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  } catch {
    throw new OdooError("Couldn't reach Odoo. Check the address and the phone's internet.", 'network');
  }
  if (!res.ok) {
    // 5xx and gateway errors are usually a passing server problem: treat like no signal, so queued work waits and tries again.
    throw new OdooError(`Odoo answered with an error (${res.status}). Check the address.`, 'network');
  }
  let data: { result?: unknown; error?: { message?: string; data?: { message?: string; name?: string } } };
  try {
    data = (await res.json()) as typeof data;
  } catch {
    throw new OdooError("That address doesn't look like an Odoo server.", 'network');
  }
  if (data.error) {
    const msg = data.error.data?.message || data.error.message || 'Odoo error';
    if (/AccessDenied|Access Denied/i.test(`${data.error.data?.name} ${msg}`)) throw new OdooError('Wrong email, password or API key.', 'login');
    if (/database .* does not exist|KeyError/i.test(msg)) throw new OdooError("That database name isn't on this Odoo.", 'login');
    throw new OdooError(msg, 'server');
  }
  return data.result;
}

/** Odoo has no /json/2 route (an older server, or a proxy that doesn't pass it): use the old way instead. */
class Json2Missing extends Error {}

/** Asks Odoo the newer way: POST /json/2/<model>/<method>, API key in the header, named arguments. */
async function json2Once(fetchFn: Fetch, url: string, db: string, key: string, path: string, body: Record<string, unknown>, wait: number): Promise<unknown> {
  let res;
  try {
    if (pretendOffline()) throw new Error('Pretend offline is on (Developer screen).');
    if (weakSignal() === 'slow') await new Promise((r) => setTimeout(r, SLOW_MS));
    if (flakyDrop()) throw new Error('Weak signal test: this call was dropped (Developer screen).');
    const text = JSON.stringify(body);
    res = await limited(fetchFn, wait || waitFor(path, text))(`${url}/json/2/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: `bearer ${key}`, 'X-Odoo-Database': db },
      body: text,
    });
  } catch {
    throw new OdooError("Couldn't reach Odoo. Check the address and the phone's internet.", 'network');
  }
  let data: unknown = null;
  let readable = true;
  try {
    data = await res.json();
  } catch {
    data = null;
    readable = false;
  }
  const err = data && typeof data === 'object' && !Array.isArray(data) && 'message' in data ? (data as { name?: string; message?: string }) : null;
  if (res.ok) {
    // A real JSON null is a good answer: Odoo methods that give nothing back (stock count, cost from recipe) answer null.
    if (!readable) throw new OdooError("That address doesn't look like an Odoo server.", 'network');
    return data;
  }
  if (res.status === 401) throw new OdooError('Wrong email, password or API key.', 'login');
  if (err) {
    const msg = String(err.message || 'Odoo error');
    if (/AccessDenied|Access Denied/i.test(`${err.name} ${msg}`)) throw new OdooError('Wrong email, password or API key.', 'login');
    if (/database.*does not exist|KeyError|no such database/i.test(msg)) throw new OdooError("That database name isn't on this Odoo.", 'login');
    throw new OdooError(msg, 'server');
  }
  // An answer that isn't Odoo's own error format: no such route on this server.
  if (res.status === 404 || res.status === 405) throw new Json2Missing();
  throw new OdooError(`Odoo answered with an error (${res.status}). Check the address.`, 'network');
}

async function json2(fetchFn: Fetch, url: string, db: string, key: string, path: string, body: Record<string, unknown>, wait = 0): Promise<unknown> {
  const started = Date.now();
  try {
    const result = await json2Once(fetchFn, url, db, key, path, body, wait);
    const ms = Date.now() - started;
    const quickRead = /\/(search_read|read|search_count|search|fields_get|has_group|name_search|name_get)$/.test(path);
    if (!quickRead || ms >= SLOW_CALL_MS) log.info('odoo', `${path.replace('/', '.')} ok ${ms} ms${ms >= SLOW_CALL_MS ? ' (slow)' : ''}`);
    return result;
  } catch (e) {
    if (!(e instanceof Json2Missing)) log.error('odoo', `${path.replace('/', '.')} failed after ${Date.now() - started} ms: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  }
}

/** Odoo wants datetimes as "2026-11-12 14:00:00" in UTC. */
export function toOdooTime(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

/** The id of a many2one value ([id, "Name"] or false). 0 when empty. */
export const m2oId = (v: unknown): number => (Array.isArray(v) && typeof v[0] === 'number' ? v[0] : typeof v === 'number' ? v : 0);

/** When reading, Odoo is asked for plain product names, without "[00000039]" in front. Never on a save: Odoo writes those names on orders and bills. */
const READS = new Set(['read', 'search_read', 'name_search']);

export class OdooClient {
  /** Set by the app: called once Odoo has really stopped accepting this person's key. */
  onKeyExpired?: () => void;
  /** Set by the app: called with false once Odoo really can't be reached, and with true as soon as it answers. */
  onSignal?: (ok: boolean) => void;
  private pinging: Promise<boolean> | null = null;

  /**
   * Which way calls go. 'json2' is Odoo 19's newer way (the old /jsonrpc is going away in Odoo 20).
   * 'auto' tries the new way and settles on the old one if this Odoo or this key can't use it.
   */
  mode: 'auto' | 'json2' | 'jsonrpc';

  constructor(
    private readonly fetchFn: Fetch,
    readonly session: OdooSession,
    private readonly secret: string,
    mode: 'auto' | 'json2' | 'jsonrpc' = 'auto',
  ) {
    this.mode = mode;
  }

  /** Signs in and reads who the person is and which company they belong to. */
  static async signIn(fetchFn: Fetch, login: OdooLogin, secret: string): Promise<OdooClient> {
    const url = cleanUrl(login.url);
    const db = login.db.trim();
    const email = login.login.trim();
    if (!url || !db || !email || !secret) throw new OdooError('Fill in the address, database, email and password or API key.', 'login');
    if (isInsecureUrl(url)) throw new OdooError('Use an address that starts with https:// so your key stays private.', 'login');
    type Me = { id?: number; name?: unknown; company_id?: unknown; partner_id?: unknown };
    let uid = 0;
    let me: Me | undefined;
    let mode: 'json2' | 'jsonrpc' = 'jsonrpc';
    if (!forceOldConnection()) {
      try {
        // The newer way: the key alone says who is asking, so find the person by their email.
        const rows = (await json2(fetchFn, url, db, secret, 'res.users/search_read', { domain: [['login', '=ilike', email]], fields: ['name', 'company_id', 'partner_id'], limit: 1 })) as Me[];
        if (Array.isArray(rows) && typeof rows[0]?.id === 'number') {
          me = rows[0];
          uid = me.id!;
          mode = 'json2';
        }
      } catch (e) {
        // No route on this Odoo, or the key is really a password: the old sign-in decides. Anything else is real.
        const fallThrough = e instanceof Json2Missing || (e instanceof OdooError && e.kind === 'login');
        if (!fallThrough) throw e;
      }
    }
    if (mode === 'jsonrpc') {
      const id = await rpc(fetchFn, url, 'common', 'authenticate', [db, email, secret, {}]);
      if (typeof id !== 'number' || id <= 0) throw new OdooError('Wrong email, password or API key.', 'login');
      uid = id;
    }
    let serverVersion = '';
    try {
      if (mode === 'json2') {
        const res = await limited(fetchFn, WAIT_MS.ping)(`${url}/web/version`, { method: 'GET', headers: {} });
        const v = (await res.json()) as { version?: unknown; server_version?: unknown } | null;
        serverVersion = typeof v?.version === 'string' ? v.version : typeof v?.server_version === 'string' ? v.server_version : '';
      }
      if (!serverVersion) {
        const v = (await rpc(fetchFn, url, 'common', 'version', [])) as { server_version?: unknown } | null;
        if (typeof v?.server_version === 'string') serverVersion = v.server_version;
      }
    } catch {
      // Not knowing the version is not a reason to refuse the sign-in.
    }
    const base: OdooSession = { url, db, login: email, uid, name: email, companyId: 0, partnerId: 0, serverVersion };
    if (!me) {
      const probe = new OdooClient(fetchFn, base, secret, 'jsonrpc');
      [me] = (await probe.call('res.users', 'read', [[uid]], { fields: ['name', 'company_id', 'partner_id'] })) as Me[];
    }
    return new OdooClient(fetchFn, { ...base, name: typeof me?.name === 'string' ? me.name : email, companyId: m2oId(me?.company_id), partnerId: m2oId(me?.partner_id) }, secret, mode);
  }

  /** Any model method: call('mrp.production', 'search_read', [domain], { fields }). */
  async call(model: string, method: string, args: unknown[] = [], kwargs: Record<string, unknown> = {}): Promise<unknown> {
    try {
      const r = await this.send(model, method, args, kwargs);
      this.onSignal?.(true);
      return r;
    } catch (e) {
      // One slow or dropped call is not "no signal": ask Odoo something tiny to be sure. The caller doesn't wait for it.
      if (isNoSignal(e)) void this.ping();
      else this.onSignal?.(true);
      if (e instanceof OdooError && e.kind === 'login' && this.onKeyExpired) {
        // Odoo says "access denied": is the key dead, or is this just something this person may not do?
        const works = await this.keyStillWorks();
        if (works === true) throw new OdooError("You don't have permission to do that in Odoo.", 'server');
        if (works === false) this.onKeyExpired();
      }
      throw e;
    }
  }

  /** Asks Odoo for almost nothing, to learn whether it can be reached, and tells the app. */
  ping(): Promise<boolean> {
    this.pinging ??= (async () => {
      const ask = { domain: [['id', '=', this.session.uid]], fields: ['id'], limit: 1 };
      let ok = true;
      try {
        const { url, db, uid } = this.session;
        if (this.mode === 'json2' && !forceOldConnection()) await json2(this.fetchFn, url, db, this.secret, 'res.users/search_read', ask, WAIT_MS.ping);
        else await rpc(this.fetchFn, url, 'object', 'execute_kw', [db, uid, this.secret, 'res.users', 'search_read', [ask.domain], { fields: ask.fields, limit: 1 }], WAIT_MS.ping);
      } catch (e) {
        ok = !isNoSignal(e);
      }
      this.pinging = null;
      this.onSignal?.(ok);
      return ok;
    })();
    return this.pinging;
  }

  /** One call, the new way when it can be, the old way when it can't. */
  private async send(model: string, method: string, args: unknown[], kwargs: Record<string, unknown>): Promise<unknown> {
    const { url, db, uid } = this.session;
    if (READS.has(method)) kwargs = { ...kwargs, context: { display_default_code: false, ...(kwargs.context as object | undefined) } };
    if (this.mode !== 'jsonrpc' && !forceOldConnection()) {
      const t = toJson2(model, method, args, kwargs);
      if (t) {
        try {
          const r = await json2(this.fetchFn, url, db, this.secret, t.path, t.body);
          return t.unwrapFirst && Array.isArray(r) ? r[0] : r;
        } catch (e) {
          if (e instanceof Json2Missing) this.mode = 'jsonrpc';
          // Not sure yet which way works: a refused key may be a password, which only the old way takes.
          else if (this.mode === 'auto' && e instanceof OdooError && e.kind === 'login') this.mode = 'jsonrpc';
          else throw e;
        }
      }
    }
    return rpc(this.fetchFn, url, 'object', 'execute_kw', [db, uid, this.secret, model, method, args, kwargs]);
  }

  /** true: the key still signs in. false: Odoo refuses it. null: couldn't ask (no signal). */
  private async keyStillWorks(): Promise<boolean | null> {
    if (this.mode === 'json2' && !forceOldConnection()) {
      try {
        await json2(this.fetchFn, this.session.url, this.session.db, this.secret, 'res.users/search_read', { domain: [['id', '=', this.session.uid]], fields: ['id'], limit: 1 });
        return true;
      } catch (e) {
        return e instanceof OdooError ? (e.kind === 'login' ? false : e.kind === 'server' ? true : null) : null;
      }
    }
    try {
      const uid = await rpc(this.fetchFn, this.session.url, 'common', 'authenticate', [this.session.db, this.session.login, this.secret, {}]);
      return typeof uid === 'number' && uid > 0;
    } catch (e) {
      return e instanceof OdooError && e.kind === 'login' ? false : null;
    }
  }

  /** True when the person belongs to this Odoo group ("base.group_system"). False if Odoo won't say. */
  async hasGroup(xmlid: string): Promise<boolean> {
    try {
      return (await this.call('res.users', 'has_group', [[this.session.uid], xmlid])) === true;
    } catch {
      return false;
    }
  }

  /** True when this Odoo has the model (its app is installed and the person may read it). */
  async hasModel(model: string): Promise<boolean> {
    try {
      const n = await this.call('ir.model', 'search_count', [[['model', '=', model]]]);
      return typeof n === 'number' && n > 0;
    } catch {
      return false;
    }
  }
}
