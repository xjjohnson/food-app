/**
 * Odoo 19's newer call style, /json/2/<model>/<method>: an API key in a
 * header and named arguments only. The app's calls are written the old way
 * (positional arguments, as execute_kw takes them), so this turns one into
 * the other. Pure, no network.
 *
 * A call it can't turn into named arguments (a method whose argument names
 * aren't known here, like the add-on's own methods) returns null and goes the
 * old way for that call.
 */

export interface Json2Call {
  /** "res.partner/search_read" */
  path: string;
  body: Record<string, unknown>;
  /** The old call returned one id for a single create; the new one returns a list. */
  unwrapFirst?: boolean;
}

/** Methods that act on the model, not on records: the names of their positional arguments, in order. */
export const MODEL_ARGS: Record<string, string[]> = {
  search_read: ['domain', 'fields', 'offset', 'limit', 'order'],
  search: ['domain', 'offset', 'limit', 'order'],
  search_count: ['domain', 'limit'],
  fields_get: ['allfields', 'attributes'],
  name_search: ['name', 'domain', 'operator', 'limit'],
  read_group: ['domain', 'fields', 'groupby', 'offset', 'limit', 'orderby', 'lazy'],
  create: ['vals_list'],
  default_get: ['fields_list'],
};

/** Methods that act on records (the first old argument is the list of ids): names of the arguments after it. */
export const RECORD_ARGS: Record<string, string[]> = {
  read: ['fields', 'load'],
  write: ['vals'],
  copy: ['default'],
  unlink: [],
  has_group: ['group_ext_id'],
};

const isIds = (a: unknown): a is number[] => Array.isArray(a) && a.every((x) => typeof x === 'number');

/** The new-style call for an old-style one, or null when the names aren't known. */
export function toJson2(model: string, method: string, args: unknown[], kwargs: Record<string, unknown> = {}): Json2Call | null {
  const path = `${model}/${method}`;
  const body: Record<string, unknown> = {};
  const put = (names: string[], values: unknown[]): boolean => {
    if (values.length > names.length) return false;
    values.forEach((v, i) => {
      body[names[i]!] = v;
    });
    return true;
  };

  if (method in MODEL_ARGS) {
    let unwrapFirst = false;
    let list = args;
    if (method === 'create') {
      // The old create took one set of values and gave back one id.
      const first = args[0];
      if (first && typeof first === 'object' && !Array.isArray(first)) {
        list = [[first]];
        unwrapFirst = true;
      }
    }
    if (!put(MODEL_ARGS[method]!, list)) return null;
    Object.assign(body, kwargs);
    return { path, body, ...(unwrapFirst ? { unwrapFirst } : {}) };
  }

  if (args.length === 0) {
    // No arguments at all: a model-level call with only named options (status checks, previews).
    Object.assign(body, kwargs);
    return { path, body };
  }

  if (isIds(args[0])) {
    const names = RECORD_ARGS[method] ?? [];
    if (!put(names, args.slice(1))) return null;
    body.ids = args[0];
    Object.assign(body, kwargs);
    return { path, body };
  }
  return null;
}
