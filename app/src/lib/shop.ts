/**
 * The online shop (Odoo's Website): which products are on it, new website
 * orders, specials (discount codes), delivery and pickup, closed days, how an
 * order went, and who sent a customer.
 *
 * Odoo does all price, discount and delivery math. The app saves what a person
 * typed or switched and reads the rest. Nothing is sent to customers.
 *
 * Kept free of React; the client is passed in.
 */
import { dayStart, ymd } from './dates';
import { loadSettings, settingChange } from './appSettings';
import type { Section } from './odooForm';
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

export interface ShopRow {
  id: number;
  name: string;
  price: number;
  onShop: boolean;
  sellWhenOut: boolean;
  category: string;
}

export type Channel = 'website' | 'pos' | 'sales';

/** The Odoo switch behind each channel page. */
export const CHANNEL_FIELD = { website: 'is_published', pos: 'available_in_pos', sales: 'sale_ok' } as const;

/** Products with their switch for one channel. Sales lists every finished product, so ones switched off do not vanish. */
export async function loadShop(c: Client, channel: Channel = 'website'): Promise<ShopRow[]> {
  const fields = (await c.call('product.template', 'fields_get', [], { attributes: ['string'] })) as Record<string, unknown>;
  const f = CHANNEL_FIELD[channel];
  if (!(f in fields)) throw new Error(channel === 'pos' ? 'This Odoo has no Point of Sale app, so there is nothing to switch.' : 'This Odoo has no Website app, so there is no shop to switch.');
  const domain = channel === 'sales' ? [['active', '=', true], '|', ['sale_ok', '=', true], ['purchase_ok', '=', false]] : [['sale_ok', '=', true]];
  const rows = (await c.call('product.template', 'search_read', [domain], { fields: ['name', 'list_price', f, 'categ_id', ...('allow_out_of_stock_order' in fields ? ['allow_out_of_stock_order'] : [])], order: 'name asc, id asc', limit: 200 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), price: Number(r.list_price ?? 0), onShop: !!r[f], sellWhenOut: !!r.allow_out_of_stock_order, category: Array.isArray(r.categ_id) ? String(r.categ_id[1] ?? '') : '' }));
}

/** One of a product's own shop switches. Always a person's tap. */
export function shopSwitch(id: number, name: string, field: 'is_published' | 'available_in_pos' | 'sale_ok' | 'allow_out_of_stock_order', value: boolean): NewChange {
  const words = field === 'is_published' ? (value ? 'On the shop' : 'Off the shop') : field === 'available_in_pos' ? (value ? 'On the register' : 'Off the register') : field === 'sale_ok' ? (value ? 'Can be sold' : 'Not for sale') : value ? 'Sell when out of stock' : 'Sold out when empty';
  return { label: `${name}: ${words}`, model: 'product.template', method: 'write', args: [[id], { [field]: value }] };
}

export interface WebOrder {
  id: number;
  name: string;
  customer: string;
  total: number;
  date: string;
  state: string;
}

/** Website orders from the last few days, newest first. */
export async function loadWebOrders(c: Client, days = 3, now = new Date()): Promise<WebOrder[]> {
  const since = dayStart(ymd(new Date(now.getTime() - days * 86400000)));
  const rows = (await c.call('sale.order', 'search_read', [[['website_id', '!=', false], ['state', 'in', ['draft', 'sent', 'sale']], ['date_order', '>=', since]]], { fields: ['name', 'partner_id', 'amount_total', 'date_order', 'state'], order: 'id desc', limit: 50 })) as Record<string, unknown>[];
  return rows.slice().sort((a, b) => (b.id as number) - (a.id as number)).map((r) => ({ id: r.id as number, name: String(r.name), customer: Array.isArray(r.partner_id) ? String(r.partner_id[1] ?? '') : '', total: Number(r.amount_total ?? 0), date: String(r.date_order ?? '').slice(0, 16), state: String(r.state) }));
}

export interface Special {
  id: number;
  name: string;
  active: boolean;
  from: string;
  to: string;
  code: string;
}

/** Discount programs Odoo has. */
export async function loadSpecials(c: Client): Promise<Special[]> {
  const rows = (await c.call('loyalty.program', 'search_read', [[['program_type', 'in', ['promo_code', 'coupons', 'next_order_coupons']]]], { fields: ['name', 'active', 'date_from', 'date_to', 'rule_ids'], order: 'id desc', limit: 50 })) as Record<string, unknown>[];
  const ruleIds = rows.flatMap((r) => (r.rule_ids as number[]) ?? []);
  const rules = ruleIds.length ? ((await c.call('loyalty.rule', 'read', [ruleIds], { fields: ['code'] })) as { id: number; code?: string }[]) : [];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), active: r.active !== false, from: typeof r.date_from === 'string' ? r.date_from.slice(0, 10) : '', to: typeof r.date_to === 'string' ? r.date_to.slice(0, 10) : '', code: rules.find((x) => ((r.rule_ids as number[]) ?? []).includes(x.id) && x.code)?.code ?? '' }));
}

export interface SpecialInput {
  name: string;
  code: string;
  percent: number;
  from: string;
  to: string;
  maxUses: number | null;
}

export function specialProblems(i: { name: string; code: string; percentText: string; from: string; to: string }): string[] {
  const out: string[] = [];
  const pct = Number(i.percentText.replace(',', '.'));
  if (!i.name.trim()) out.push('Give the special a name.');
  if (!/^[A-Za-z0-9_-]{3,}$/.test(i.code.trim())) out.push('The code needs at least 3 letters or numbers, no spaces.');
  if (!(pct > 0 && pct <= 100)) out.push('The percent off must be between 1 and 100.');
  for (const d of [i.from, i.to]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) out.push('Dates look like 2026-12-01.');
  if (i.from && i.to && i.to < i.from) out.push('The end date is before the start date.');
  return out;
}

/** A code for a percent off the whole order. Odoo does the discount math; made once per code. */
export function specialChange(i: SpecialInput): NewChange {
  const code = i.code.trim();
  return {
    label: `Special ${i.name.trim()} (${code})`,
    model: 'loyalty.program',
    method: 'create',
    args: [
      {
        name: i.name.trim(),
        program_type: 'promo_code',
        trigger: 'with_code',
        applies_on: 'current',
        date_from: i.from || false,
        date_to: i.to || false,
        limit_usage: i.maxUses !== null,
        max_usage: i.maxUses ?? 0,
        rule_ids: [[0, 0, { mode: 'with_code', code, minimum_amount: 0 }]],
        reward_ids: [[0, 0, { reward_type: 'discount', discount_mode: 'percent', discount: i.percent, discount_applicability: 'order' }]],
      },
    ],
    already: { model: 'loyalty.program', domain: [['name', '=', i.name.trim()], ['program_type', '=', 'promo_code']] },
  };
}

/** Turn a special off (or on again) without deleting it. */
export const specialActive = (id: number, name: string, active: boolean): NewChange => ({ label: `${active ? 'Turn on' : 'Turn off'} special ${name}`, model: 'loyalty.program', method: 'write', args: [[id], { active }] });

export const CARRIER_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Delivery or pickup',
    fields: [
      { name: 'name', label: 'Name (for example Local delivery, Pickup)', kind: 'text' },
      { name: 'delivery_type', label: 'Kind', kind: 'select', options: [{ id: 'fixed', label: 'Delivery for a set price' }, { id: 'base_on_rule', label: 'Price by rules' }, { id: 'onsite', label: 'Pickup at the shop' }] },
      { name: 'fixed_price', label: 'Price', kind: 'num' },
      { name: 'free_over', label: 'Free over an amount', kind: 'bool' },
      { name: 'amount', label: 'Free over this amount', kind: 'num', showWhen: 'free_over' },
      { name: 'country_ids', label: 'Countries', kind: 'many', relation: 'res.country' },
      { name: 'state_ids', label: 'States', kind: 'many', relation: 'res.country.state' },
      { name: 'zip_from', label: 'Zip codes from', kind: 'text' },
      { name: 'zip_to', label: 'Zip codes to', kind: 'text' },
      { name: 'zip_prefix_ids', label: 'Zip code starts with', kind: 'many', relation: 'delivery.zip.prefix' },
      { name: 'is_published', label: 'On the website', kind: 'bool' },
      { name: 'website_id', label: 'Website', kind: 'one', relation: 'website' },
      { name: 'company_id', label: 'Company', kind: 'one', relation: 'res.company' },
    ],
  },
];

export interface Carrier {
  id: number;
  name: string;
  kind: string;
  price: number;
  zips: string;
  onSite: boolean;
}

export async function loadCarriers(c: Client): Promise<Carrier[]> {
  // Odoo 19 dropped zip_from and zip_to; ask only for fields this Odoo has.
  const have = (await c.call('delivery.carrier', 'fields_get', [], { attributes: ['type'] })) as Record<string, unknown>;
  const fields = ['name', 'delivery_type', 'fixed_price', 'zip_from', 'zip_to', 'is_published'].filter((f) => f in have);
  const rows = (await c.call('delivery.carrier', 'search_read', [[]], { fields, order: 'name asc, id asc', limit: 50 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), kind: String(r.delivery_type ?? ''), price: Number(r.fixed_price ?? 0), zips: [r.zip_from, r.zip_to].filter(Boolean).join(' to '), onSite: r.delivery_type === 'onsite' }));
}

/** How an order went: stars and a comment, as one note on the order (once). */
export function feedbackChange(orderId: number, orderName: string, stars: number, comment: string): NewChange {
  const tag = `food-app-feedback-${orderId}`;
  return {
    label: `How ${orderName} went`,
    model: 'sale.order',
    method: 'message_post',
    args: [],
    step: { kind: 'note', model: 'sale.order', resId: orderId, tag, body: `How did it go? ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} (${stars} of 5)${comment.trim() ? ` ${comment.trim().replace(/[<&]/g, ' ')}` : ''}` },
  };
}

/** The stars on an order, or null when none was recorded. */
export async function loadFeedback(c: Client, orderId: number): Promise<number | null> {
  const m = (await c.call('mail.message', 'search_read', [[['model', '=', 'sale.order'], ['res_id', '=', orderId], ['body', 'ilike', `food-app-feedback-${orderId}`]]], { fields: ['body'], limit: 1 })) as { body?: string }[];
  const hit = /\((\d) of 5\)/.exec(String(m[0]?.body ?? ''));
  return hit ? Number(hit[1]) : null;
}

export interface Referral {
  id: number;
  name: string;
  orders: number;
}

export const referralTag = (name: string) => `Referred by ${name}`;

/** Customers tagged as sent by this person, with how many orders each has. Counts only; no rewards are sent. */
export async function loadReferrals(c: Client, name: string): Promise<Referral[]> {
  const tags = (await c.call('res.partner.category', 'search', [[['name', '=', referralTag(name)]]], {})) as number[];
  if (!tags.length) return [];
  const people = (await c.call('res.partner', 'search_read', [[['category_id', 'in', tags]]], { fields: ['name'], order: 'name asc', limit: 100 })) as { id: number; name: string }[];
  const out: Referral[] = [];
  for (const p of people) out.push({ id: p.id, name: p.name, orders: Number(await c.call('sale.order', 'search_count', [[['partner_id', '=', p.id], ['state', 'in', ['sale', 'done']]]])) || 0 });
  return out;
}

/** Mark a customer as sent by someone: adds the tag (made the first time). */
export async function tagReferral(c: Client, partnerId: number, byName: string): Promise<void> {
  const name = referralTag(byName);
  let [tag] = (await c.call('res.partner.category', 'search', [[['name', '=', name]]], {})) as number[];
  if (!tag) tag = (await c.call('res.partner.category', 'create', [{ name }], {})) as number;
  await c.call('res.partner', 'write', [[partnerId], { category_id: [[4, tag]] }], {});
}

export interface Group {
  id: number;
  name: string;
  currency: string;
  rules: number;
}

/** Customer groups: Odoo price lists. Odoo applies them on orders; the app only shows and edits them. */
export async function loadGroups(c: Client): Promise<Group[]> {
  const rows = (await c.call('product.pricelist', 'search_read', [[]], { fields: ['name', 'currency_id', 'item_ids'], order: 'name asc, id asc', limit: 50 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), currency: Array.isArray(r.currency_id) ? String(r.currency_id[1] ?? '') : '', rules: Array.isArray(r.item_ids) ? r.item_ids.length : 0 }));
}

export const GROUP_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Customer group (price list)',
    fields: [
      { name: 'name', label: 'Name (for example Wholesale)', kind: 'text' },
      { name: 'currency_id', label: 'Currency', kind: 'one', relation: 'res.currency' },
      { name: 'company_id', label: 'Company', kind: 'one', relation: 'res.company' },
      { name: 'active', label: 'In use', kind: 'bool' },
    ],
  },
];

const relIdOf = (v: unknown) => (v && !Array.isArray(v) && typeof v === 'object' ? (v as { id: number }).id : 0);
const numOf2 = (v: unknown) => Number(String(v ?? '').replace(',', '.')) || 0;

/** One rule of a price list. Odoo works out the price from the rule. */
export const GROUP_RULES: import('./subRecords').SubSpec = {
  model: 'product.pricelist.item',
  noun: 'rule',
  columns: [
    { name: 'applied_on', label: 'Applies to', kind: 'select', options: [{ id: '3_global', label: 'All products' }, { id: '2_product_category', label: 'A product category' }, { id: '1_product', label: 'One product' }, { id: '0_product_variant', label: 'One product variant' }] },
    { name: 'categ_id', label: 'Category (if a category)', kind: 'one', relation: 'product.category' },
    { name: 'product_tmpl_id', label: 'Product (if one product)', kind: 'one', relation: 'product.template' },
    { name: 'compute_price', label: 'Price is', kind: 'select', options: [{ id: 'fixed', label: 'A set price' }, { id: 'percentage', label: 'A percent off' }] },
    { name: 'fixed_price', label: 'Set price', kind: 'num' },
    { name: 'percent_price', label: 'Percent off', kind: 'num' },
    { name: 'min_quantity', label: 'From this quantity', kind: 'num' },
    { name: 'date_start', label: 'Starts (year-month-day)', kind: 'date' },
    { name: 'date_end', label: 'Ends (year-month-day)', kind: 'date' },
  ],
  required: ['applied_on', 'compute_price'],
  titleColumn: 'applied_on',
  already: (d, base) => [['pricelist_id', '=', base.pricelist_id], ['applied_on', '=', String(d.applied_on ?? '')], ['product_tmpl_id', '=', relIdOf(d.product_tmpl_id) || false], ['fixed_price', '=', numOf2(d.fixed_price)], ['percent_price', '=', numOf2(d.percent_price)]],
};

// ---- Online shop pages (Odoo Website / eCommerce settings and records) ----

const SORTS = [
  { id: 'website_sequence asc', label: 'Featured' },
  { id: 'publish_date desc', label: 'Newest arrivals' },
  { id: 'name asc', label: 'Name (A to Z)' },
  { id: 'list_price asc', label: 'Price, low to high' },
  { id: 'list_price desc', label: 'Price, high to low' },
];
const SIDES = [{ id: 'left', label: 'Left' }, { id: 'right', label: 'Right' }];

/** How the shop looks and sorts: fields of the Website record. Fields this Odoo lacks are left out. */
export const SHOP_SETTINGS_SECTIONS: Section[] = [
  {
    id: 'layout',
    title: 'Shop page',
    fields: [
      { name: 'shop_ppg', label: 'Products per page', kind: 'whole' },
      { name: 'shop_ppr', label: 'Columns', kind: 'whole' },
      { name: 'shop_default_sort', label: 'Sort the shop by', kind: 'select', options: SORTS },
      { name: 'shop_page_container', label: 'Page width', kind: 'select', options: [{ id: 'regular', label: 'Regular' }, { id: 'fluid', label: 'Full width' }] },
      { name: 'shop_gap', label: 'Space between products', kind: 'text' },
    ],
  },
  {
    id: 'product',
    title: 'Product page',
    fields: [
      { name: 'add_to_cart_action', label: 'After Add to cart', kind: 'select', options: [{ id: 'stay', label: 'Stay on the product' }, { id: 'go_to_cart', label: 'Go to the cart' }] },
      { name: 'prevent_zero_price_sale', label: 'Hide Add to cart when the price is 0', kind: 'bool' },
      { name: 'product_page_image_layout', label: 'Pictures', kind: 'select', options: [{ id: 'carousel', label: 'Slideshow' }, { id: 'grid', label: 'Grid' }] },
      { name: 'product_page_image_width', label: 'Picture width', kind: 'select', options: [{ id: 'none', label: 'Hidden' }, { id: '33_pc', label: '33 %' }, { id: '50_pc', label: '50 %' }, { id: '66_pc', label: '66 %' }, { id: '100_pc', label: '100 %' }] },
      { name: 'product_page_image_roundness', label: 'Rounded corners', kind: 'select', options: [{ id: 'none', label: 'None' }, { id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium' }, { id: 'big', label: 'Big' }] },
    ],
  },
  {
    id: 'prices',
    title: 'Prices',
    fields: [{ name: 'show_line_subtotals_tax_selection', label: 'Cart lines show', kind: 'select', options: [{ id: 'tax_excluded', label: 'Price without tax' }, { id: 'tax_included', label: 'Price with tax' }], hint: 'Odoo works out the tax. This only picks which one shows.' }],
  },
];

/** Who can order, emails, and carts left behind: fields of the Website record. */
export const CHECKOUT_SECTIONS: Section[] = [
  {
    id: 'who',
    title: 'Who can order',
    fields: [
      { name: 'account_on_checkout', label: 'Customer accounts at checkout', kind: 'select', options: [{ id: 'disabled', label: 'Not needed (buy as a guest)' }, { id: 'optional', label: 'Optional' }, { id: 'mandatory', label: 'Must sign in' }] },
      { name: 'auth_signup_uninvited', label: 'Sign up', kind: 'select', options: [{ id: 'b2c', label: 'Anyone can sign up' }, { id: 'b2b', label: 'Only when invited' }] },
      { name: 'ecommerce_access', label: 'Who can use the shop', kind: 'select', options: [{ id: 'everyone', label: 'Everyone' }, { id: 'logged_in', label: 'Signed-in people only' }] },
    ],
  },
  {
    id: 'emails',
    title: 'Emails',
    fields: [
      { name: 'confirmation_email_template_id', label: 'Order confirmation email', kind: 'one', relation: 'mail.template' },
      { name: 'newsletter_id', label: 'Newsletter list', kind: 'one', relation: 'mailing.list' },
    ],
  },
  {
    id: 'carts',
    title: 'Carts left behind',
    fields: [
      { name: 'send_abandoned_cart_email', label: 'Email people who left a cart', kind: 'bool' },
      { name: 'cart_abandoned_delay', label: 'Wait this many hours first', kind: 'num' },
      { name: 'cart_recovery_mail_template_id', label: 'Reminder email', kind: 'one', relation: 'mail.template' },
    ],
  },
  {
    id: 'orders',
    title: 'Where online orders go',
    fields: [
      { name: 'warehouse_id', label: 'Warehouse', kind: 'one', relation: 'stock.warehouse' },
      { name: 'salesperson_id', label: 'Salesperson', kind: 'one', relation: 'res.users' },
      { name: 'salesteam_id', label: 'Sales team', kind: 'one', relation: 'crm.team' },
    ],
  },
];

/** Shop name, contact and social links: fields of the Website record. */
export const SHOP_INFO_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Shop info',
    fields: [
      { name: 'name', label: 'Shop name', kind: 'text' },
      { name: 'domain', label: 'Web address', kind: 'text', hint: 'Like https://shop.example.com' },
      { name: 'contact_us_button_url', label: 'Contact button goes to', kind: 'text' },
      { name: 'default_lang_id', label: 'Main language', kind: 'one', relation: 'res.lang' },
      { name: 'cookies_bar', label: 'Cookie notice bar', kind: 'bool' },
      { name: 'google_analytics_key', label: 'Google Analytics key', kind: 'text' },
    ],
  },
  {
    id: 'social',
    title: 'Social links',
    fields: [
      { name: 'social_facebook', label: 'Facebook', kind: 'text' },
      { name: 'social_instagram', label: 'Instagram', kind: 'text' },
      { name: 'social_tiktok', label: 'TikTok', kind: 'text' },
      { name: 'social_youtube', label: 'YouTube', kind: 'text' },
      { name: 'social_twitter', label: 'X', kind: 'text' },
      { name: 'social_linkedin', label: 'LinkedIn', kind: 'text' },
    ],
  },
];

/** The little tags on product pictures (Odoo ribbons). Colors are written like #6b38a0. */
export const RIBBON_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Label',
    fields: [
      { name: 'name', label: 'Label text (for example New!)', kind: 'text' },
      { name: 'bg_color', label: 'Background color', kind: 'text', hint: 'Like #6b38a0' },
      { name: 'text_color', label: 'Text color', kind: 'text', hint: 'Like #ffffff' },
      { name: 'position', label: 'Place', kind: 'select', options: SIDES },
      { name: 'style', label: 'Style', kind: 'select', options: [{ id: 'ribbon', label: 'Ribbon' }, { id: 'tag', label: 'Badge' }] },
      { name: 'assign', label: 'Put it on products', kind: 'select', options: [{ id: 'manual', label: 'By hand' }, { id: 'sale', label: 'When on sale' }, { id: 'new', label: 'When new' }, { id: 'out_of_stock', label: 'When out of stock' }] },
      { name: 'new_period', label: 'New for this many days', kind: 'whole' },
      { name: 'sequence', label: 'Order', kind: 'whole' },
    ],
  },
];

/** The shop's own categories (Odoo eCommerce categories). */
export const PUBLIC_CATEGORY_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Shop category',
    fields: [
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'parent_id', label: 'Inside category', kind: 'one', relation: 'product.public.category' },
      { name: 'sequence', label: 'Order', kind: 'whole' },
      { name: 'product_tmpl_ids', label: 'Products in it', kind: 'many', relation: 'product.template' },
      { name: 'website_description', label: 'Description shown on the shop', kind: 'html' },
      { name: 'show_category_title', label: 'Show the title', kind: 'bool' },
      { name: 'show_category_description', label: 'Show the description', kind: 'bool' },
      { name: 'website_footer', label: 'Footer text', kind: 'html' },
      { name: 'website_id', label: 'Website', kind: 'one', relation: 'website' },
      { name: 'seo_name', label: 'Web address name', kind: 'text' },
      { name: 'website_meta_title', label: 'Search title', kind: 'text' },
      { name: 'website_meta_description', label: 'Search description', kind: 'long' },
    ],
  },
];

/** A way to pay online (Odoo payment provider). Only the offline kinds are listed: cash on delivery, pay on site, wire transfer. */
export const PAY_SECTIONS: Section[] = [
  {
    id: 'main',
    title: 'Way to pay',
    fields: [
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'state', label: 'State', kind: 'select', options: [{ id: 'disabled', label: 'Off' }, { id: 'enabled', label: 'On' }, { id: 'test', label: 'Test mode' }] },
      { name: 'is_published', label: 'Shown at checkout', kind: 'bool' },
      { name: 'custom_mode', label: 'Kind', kind: 'select', readOnly: true, options: [{ id: 'wire_transfer', label: 'Wire transfer' }, { id: 'cash_on_delivery', label: 'Cash on delivery' }, { id: 'on_site', label: 'Pay on site' }] },
      { name: 'pre_msg', label: 'Help message at checkout', kind: 'html' },
      { name: 'pending_msg', label: 'Message when waiting for payment', kind: 'html' },
      { name: 'done_msg', label: 'Message when paid', kind: 'html' },
      { name: 'cancel_msg', label: 'Message when cancelled', kind: 'html' },
      { name: 'qr_code', label: 'Show a QR code', kind: 'bool' },
      { name: 'so_reference_type', label: 'Payment reference', kind: 'select', options: [{ id: 'so_name', label: 'Order number' }, { id: 'partner', label: 'Customer number' }] },
      { name: 'maximum_amount', label: 'Biggest order it takes', kind: 'num' },
      { name: 'journal_id', label: 'Payment journal', kind: 'one', relation: 'account.journal' },
      { name: 'available_country_ids', label: 'Countries', kind: 'many', relation: 'res.country' },
      { name: 'available_currency_ids', label: 'Currencies', kind: 'many', relation: 'res.currency' },
      { name: 'sequence', label: 'Order', kind: 'whole' },
      { name: 'company_id', label: 'Company', kind: 'one', relation: 'res.company' },
      { name: 'website_id', label: 'Website', kind: 'one', relation: 'website' },
    ],
  },
];

/** The id of the shop's website record (the first one), or null when this Odoo has no Website app. */
export async function loadWebsiteId(c: Client): Promise<number | null> {
  try {
    const r = (await c.call('website', 'search', [[]], { order: 'sequence asc, id asc', limit: 1 })) as number[];
    return r[0] ?? null;
  } catch {
    return null;
  }
}

export interface Named {
  id: number;
  name: string;
  detail: string;
}

const tail = (v: unknown) => (Array.isArray(v) ? String(v[1] ?? '') : '');

/** Shop categories, with the one they sit inside. */
export async function loadPublicCategories(c: Client): Promise<Named[]> {
  const rows = (await c.call('product.public.category', 'search_read', [[]], { fields: ['display_name', 'name', 'parent_id', 'sequence'], order: 'sequence asc, id asc', limit: 200 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), detail: r.parent_id ? `Inside ${tail(r.parent_id)}` : 'Top level' }));
}

/** Labels (ribbons) with where they show. */
export async function loadRibbons(c: Client): Promise<Named[]> {
  const rows = (await c.call('product.ribbon', 'search_read', [[]], { fields: ['name', 'position', 'bg_color', 'assign'], order: 'sequence asc, id asc', limit: 50 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), detail: `${r.position === 'right' ? 'Right' : 'Left'}${r.bg_color ? ` · ${r.bg_color}` : ''}${r.assign && r.assign !== 'manual' ? ` · ${String(r.assign).replace(/_/g, ' ')}` : ''}` }));
}

export interface Provider extends Named {
  state: string;
}

/** Offline ways to pay (not card providers). */
export async function loadProviders(c: Client): Promise<Provider[]> {
  const rows = (await c.call('payment.provider', 'search_read', [[['code', '=', 'custom']]], { fields: ['name', 'state', 'is_published', 'custom_mode'], order: 'sequence asc, id asc', limit: 30 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), state: String(r.state), detail: r.state === 'enabled' ? (r.is_published === false ? 'On, hidden at checkout' : 'On') : r.state === 'test' ? 'Test mode' : 'Off' }));
}

export interface Cart {
  id: number;
  name: string;
  customer: string;
  total: number;
  date: string;
  reminded: boolean;
}

/** Carts that were filled but never paid. */
export async function loadAbandoned(c: Client): Promise<Cart[]> {
  const rows = (await c.call('sale.order', 'search_read', [[['is_abandoned_cart', '=', true]]], { fields: ['name', 'partner_id', 'amount_total', 'write_date', 'cart_recovery_email_sent'], order: 'write_date desc, id desc', limit: 50 })) as Record<string, unknown>[];
  return rows.map((r) => ({ id: r.id as number, name: String(r.name), customer: tail(r.partner_id), total: Number(r.amount_total ?? 0), date: String(r.write_date ?? '').slice(0, 16), reminded: r.cart_recovery_email_sent === true }));
}

/** Emails the customer a reminder about their cart, through Odoo's own reminder email. Only ever from a person's tap. */
export const cartReminder = (id: number, name: string): NewChange => ({ label: `Cart reminder for ${name}`, model: 'sale.order', method: 'action_recovery_email_send', args: [[id]] });
