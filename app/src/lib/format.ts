/** How dates and money read on screen, the same on every page. Boxes people type in, and files, keep their own form. */
import { localDay } from './dates';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-09" (or a time from Odoo) as "Dec 9"; the year only when it is not this year. Anything else stays as it is. */
export function niceDay(v: string, now = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDay(v));
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return v;
  return `${month} ${Number(m[3])}${Number(m[1]) === now.getFullYear() ? '' : `, ${m[1]}`}`;
}

let sign = '$';

/** The company's currency sign, once Odoo has given it. */
export function setCurrencySign(s: string) {
  if (s) sign = s;
}

/** 2912.7 as "$2,912.70". */
export function cash(n: number): string {
  const [whole, cents] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 && Number(n.toFixed(2)) !== 0 ? '-' : ''}${sign}${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
}
