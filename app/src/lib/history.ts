/** Who changed what and when, from a record's chatter. Kept free of React. */
import type { OdooClient } from './odoo';

type Client = Pick<OdooClient, 'call'>;

const strip = (s: unknown) => (typeof s === 'string' ? s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : '');

export interface HistoryLine {
  id: number;
  date: string;
  who: string;
  text: string;
}

/** Who changed what and when, from the record's chatter (messages and tracked changes). */
export async function loadHistory(c: Client, model: string, resId: number): Promise<HistoryLine[]> {
  const msgs = (await c.call('mail.message', 'search_read', [[['model', '=', model], ['res_id', '=', resId]]], { fields: ['date', 'author_id', 'body', 'tracking_value_ids'], limit: 50 })) as Record<string, unknown>[];
  const ids = msgs.flatMap((m) => (Array.isArray(m.tracking_value_ids) ? (m.tracking_value_ids as number[]) : []));
  let tracks: Record<string, unknown>[] = [];
  if (ids.length) {
    try {
      tracks = (await c.call('mail.tracking.value', 'read', [ids], { fields: ['field_id', 'old_value_char', 'new_value_char', 'old_value_float', 'new_value_float', 'old_value_integer', 'new_value_integer', 'mail_message_id'] })) as Record<string, unknown>[];
    } catch {
      tracks = [];
    }
  }
  const field = (t: Record<string, unknown>) => (Array.isArray(t.field_id) ? String(t.field_id[1] ?? '') : String(t.field_id ?? ''));
  return msgs
    .map((m) => {
      const mine = tracks.filter((t) => (Array.isArray(t.mail_message_id) ? t.mail_message_id[0] : t.mail_message_id) === m.id);
      // Skip changes where nothing really changed (Odoo re-counts totals and tracks them as empty to empty).
      const val = (t: Record<string, unknown>, w: 'old' | 'new') => {
        const c = t[`${w}_value_char`];
        if (c) return String(c);
        const f = t[`${w}_value_float`];
        if (typeof f === 'number' && f !== 0) return String(f);
        const i = t[`${w}_value_integer`];
        if (typeof i === 'number' && i !== 0) return String(i);
        return '';
      };
      const changes = mine.filter((t) => val(t, 'old') !== val(t, 'new')).map((t) => `${field(t)}: ${val(t, 'old') || 'empty'} → ${val(t, 'new') || 'empty'}`);
      const text = changes.length ? changes.join('; ') : strip(m.body);
      return { id: m.id as number, date: String(m.date || ''), who: Array.isArray(m.author_id) ? String(m.author_id[1] ?? '') : '', text };
    })
    .filter((l) => l.text)
    .sort((a, z) => z.date.localeCompare(a.date));
}
