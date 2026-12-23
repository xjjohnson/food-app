/**
 * Days in the phone's own calendar. Odoo keeps times in UTC, so in Texas an
 * evening is already "tomorrow" there: never cut a day out of a UTC time, use these.
 */
import { toOdooTime } from './odoo';

/** "2026-11-25" in the phone's own calendar. Leave the date out for today. */
export function ymd(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The day of a value from Odoo: a date as it is, a time ("2026-12-23 01:00:00", UTC) as the day it was here. '' when empty. */
export function localDay(v: unknown): string {
  if (typeof v !== 'string' || !v) return '';
  if (v.length <= 10) return v;
  const t = Date.parse(`${v.slice(0, 19).replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? v.slice(0, 10) : ymd(new Date(t));
}

const at = (day: string, h: number, m: number, s: number) => {
  const [y, mo, d] = day.split('-').map(Number);
  return toOdooTime(new Date(y!, mo! - 1, d!, h, m, s).getTime());
};

/** When a day starts and ends here, as Odoo's UTC times, for searches. */
export const dayStart = (day: string) => at(day, 0, 0, 0);
export const dayEnd = (day: string) => at(day, 23, 59, 59);
