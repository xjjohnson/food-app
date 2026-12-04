/**
 * Small records kept as Odoo Surveys (free, built in): kitchen checks, tasting
 * log, shelf-life check. Each log is one survey; the questions are the fields
 * and every entry is one finished answer sheet, so it reads fine in Odoo too
 * (Surveys, the survey, Results). The owner makes the survey once with a tap;
 * after that anyone can add entries, with or without signal (offline queue).
 *
 * The app never changes an Odoo setting: if the Surveys app is not on, it says
 * so and the owner switches it on in Odoo.
 *
 * Kept free of React; the client is passed in.
 */
import { addonCall, addonCreateOnce, addonHas } from './addon';
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';

type Client = Pick<OdooClient, 'call'>;

export type QType = 'char_box' | 'text_box' | 'numerical_box' | 'date' | 'simple_choice';

export interface LogKind {
  id: 'kitchen' | 'tasting' | 'shelf';
  /** The survey's title in Odoo. */
  title: string;
  detail: string;
  questions: { title: string; type: QType; choices?: string[] }[];
}

const YN = ['Yes', 'No'];
const GOOD = ['Good', 'Off'];

export const LOG_KINDS: LogKind[] = [
  {
    id: 'kitchen',
    title: 'Kitchen checks',
    detail: 'Fridge and freezer temperatures, cleaning, who and when',
    questions: [
      { title: 'Fridge temperature (°F)', type: 'numerical_box' },
      { title: 'Freezer temperature (°F)', type: 'numerical_box' },
      { title: 'Surfaces cleaned and sanitized?', type: 'simple_choice', choices: YN },
      { title: 'Hands washed, hair and apron covered?', type: 'simple_choice', choices: YN },
      { title: 'Notes', type: 'text_box' },
    ],
  },
  {
    id: 'tasting',
    title: 'Tasting log',
    detail: 'Samples and tastings: what, who, score, comment',
    questions: [
      { title: 'Product or batch tasted', type: 'char_box' },
      { title: 'Who tasted it', type: 'char_box' },
      { title: 'Score (1 to 5)', type: 'numerical_box' },
      { title: 'Comment', type: 'text_box' },
    ],
  },
  {
    id: 'shelf',
    title: 'Shelf-life check',
    detail: 'Check a batch as it ages: look, smell, texture, pass or fail',
    questions: [
      { title: 'Batch number', type: 'char_box' },
      { title: 'Day checked', type: 'date' },
      { title: 'Look', type: 'simple_choice', choices: GOOD },
      { title: 'Smell', type: 'simple_choice', choices: GOOD },
      { title: 'Texture', type: 'simple_choice', choices: GOOD },
      { title: 'Result', type: 'simple_choice', choices: ['Pass', 'Fail'] },
      { title: 'Notes', type: 'text_box' },
    ],
  },
];

export interface LogQuestion {
  id: number;
  title: string;
  type: QType;
  choices: { id: number; value: string }[];
}

export interface LogForm {
  /** Set when this log is kept in the FS Crew add-on instead of a survey: the log's id. */
  addon?: LogKind['id'];
  surveyId: number;
  title: string;
  questions: LogQuestion[];
}

const TYPES: QType[] = ['char_box', 'text_box', 'numerical_box', 'date', 'simple_choice'];


/** The add-on's record for each log, and the feature that switches it on. */
const ADDON_LOGS: Record<LogKind['id'], { feature: string; model: string }> = {
  kitchen: { feature: 'food_kitchen_checks', model: 'fs_crew.food.kitchen.check' },
  tasting: { feature: 'food_tastings', model: 'fs_crew.food.tasting' },
  shelf: { feature: 'food_shelf_checks', model: 'fs_crew.food.shelf.check' },
};

/** The same form the survey gives, with ids made up here: question i is i + 1, and a choice is question * 10 + its place. */
export function addonForm(kind: LogKind): LogForm {
  return {
    addon: kind.id,
    surveyId: 0,
    title: kind.title,
    questions: kind.questions.map((q, i) => ({ id: i + 1, title: q.title, type: q.type, choices: (q.choices ?? []).map((v, j) => ({ id: (i + 1) * 10 + j + 1, value: v })) })),
  };
}

/** The survey and its questions, or null when it is not made yet. Throws if Odoo has no Surveys app. */
export async function loadLogForm(c: Client, title: string): Promise<LogForm | null> {
  const kind = LOG_KINDS.find((k) => k.title === title);
  if (kind && addonHas(ADDON_LOGS[kind.id].feature)) return addonForm(kind);
  const [s] = (await c.call('survey.survey', 'search_read', [[['title', '=', title]]], { fields: ['title'], limit: 1 })) as { id: number }[];
  if (!s) return null;
  const qs = (await c.call('survey.question', 'search_read', [[['survey_id', '=', s.id], ['is_page', '=', false]]], { fields: ['title', 'question_type', 'sequence'], order: 'sequence asc, id asc' })) as Record<string, unknown>[];
  const answers = qs.length ? ((await c.call('survey.question.answer', 'search_read', [[['question_id', 'in', qs.map((q) => q.id)]]], { fields: ['question_id', 'value', 'sequence'], order: 'sequence asc, id asc' })) as Record<string, unknown>[]) : [];
  const qOf = (a: Record<string, unknown>) => (Array.isArray(a.question_id) ? (a.question_id[0] as number) : (a.question_id as number));
  return {
    surveyId: s.id,
    title,
    questions: qs
      .filter((q) => TYPES.includes(q.question_type as QType))
      .map((q) => ({
        id: q.id as number,
        title: String(q.title ?? ''),
        type: q.question_type as QType,
        choices: answers.filter((a) => qOf(a) === q.id).map((a) => ({ id: a.id as number, value: String(a.value ?? '') })),
      })),
  };
}

/** Makes the survey with its questions (owner tap). Does nothing if it is already there. Returns true if it made it. */
export async function setupLog(c: Client, kind: LogKind): Promise<boolean> {
  const have = (await c.call('survey.survey', 'search', [[['title', '=', kind.title]]], { limit: 1 })) as number[];
  if (have.length) return false;
  const survey = (await c.call('survey.survey', 'create', [{ title: kind.title }], {})) as number;
  let seq = 1;
  for (const q of kind.questions) {
    const qid = (await c.call('survey.question', 'create', [{ survey_id: survey, title: q.title, question_type: q.type, sequence: seq++ }], {})) as number;
    for (const v of q.choices ?? []) await c.call('survey.question.answer', 'create', [{ question_id: qid, value: v }], {});
  }
  return true;
}

/** Values typed on the form: the question's id to the text typed or the chosen answer's id. */
export type LogValues = Record<number, string>;

/** What is still missing, in plain words. Numbers must be numbers; dates look like 2026-11-26. */
export function logProblems(form: LogForm, v: LogValues): string[] {
  const out: string[] = [];
  for (const q of form.questions) {
    const t = (v[q.id] ?? '').trim();
    if (!t) continue;
    if (q.type === 'numerical_box' && !Number.isFinite(Number(t.replace(',', '.')))) out.push(`${q.title}: type a number.`);
    if (q.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(t)) out.push(`${q.title}: use the form 2026-11-26.`);
  }
  for (const q of form.questions) {
    const k = askKind(q);
    if ((k === 'product' || k === 'batch') && !(v[q.id] ?? '').trim()) out.push(`${q.title}: pick one or type it.`);
  }
  if (!form.questions.some((q) => (v[q.id] ?? '').trim())) out.push('Fill in at least one answer.');
  return out;
}

/** One finished entry. Sent once even if the queue sends it twice (the token is in the nickname). */
export function logChange(form: LogForm, v: LogValues, now = Date.now(), lotId?: number): NewChange {
  if (form.addon) return addonLogChange(form, v, lotId);
  const token = `food-app-log-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const lines: unknown[] = [];
  for (const q of form.questions) {
    const t = (v[q.id] ?? '').trim();
    if (!t) continue;
    const base = { question_id: q.id };
    if (q.type === 'char_box') lines.push([0, 0, { ...base, answer_type: 'char_box', value_char_box: t }]);
    else if (q.type === 'text_box') lines.push([0, 0, { ...base, answer_type: 'text_box', value_text_box: t }]);
    else if (q.type === 'numerical_box') lines.push([0, 0, { ...base, answer_type: 'numerical_box', value_numerical_box: Number(t.replace(',', '.')) }]);
    else if (q.type === 'date') lines.push([0, 0, { ...base, answer_type: 'date', value_date: t }]);
    else lines.push([0, 0, { ...base, answer_type: 'suggestion', suggested_answer_id: Number(t) }]);
  }
  return {
    label: `${form.title} entry`,
    model: 'survey.user_input',
    method: 'create',
    args: [{ survey_id: form.surveyId, state: 'done', nickname: token, user_input_line_ids: lines }],
    already: { model: 'survey.user_input', domain: [['nickname', '=', token]] },
  };
}

const text = (form: LogForm, v: LogValues, title: string) => (v[form.questions.find((q) => q.title === title)?.id ?? -1] ?? '').trim();
const choice = (form: LogForm, v: LogValues, title: string) => {
  const q = form.questions.find((x) => x.title === title);
  return q?.choices.find((ch) => String(ch.id) === (v[q.id] ?? ''))?.value ?? '';
};
const num = (t: string) => (t ? Number(t.replace(',', '.')) : false);

/** One entry as an add-on record, made once (the request id is remembered by the add-on). */
function addonLogChange(form: LogForm, v: LogValues, lotId?: number): NewChange {
  const label = `${form.title} entry`;
  if (form.addon === 'kitchen')
    return addonCreateOnce(label, ADDON_LOGS.kitchen.model, {
      fridge_temp: num(text(form, v, 'Fridge temperature (°F)')),
      freezer_temp: num(text(form, v, 'Freezer temperature (°F)')),
      surfaces_clean: choice(form, v, 'Surfaces cleaned and sanitized?') === 'Yes',
      hands_ok: choice(form, v, 'Hands washed, hair and apron covered?') === 'Yes',
      notes: text(form, v, 'Notes') || false,
    });
  if (form.addon === 'tasting') {
    const who = text(form, v, 'Who tasted it');
    const comment = [who ? `Tasted by ${who}.` : '', text(form, v, 'Comment')].filter(Boolean).join(' ');
    return addonCreateOnce(label, ADDON_LOGS.tasting.model, { what: text(form, v, 'Product or batch tasted'), score: num(text(form, v, 'Score (1 to 5)')) || false, comment: comment || false });
  }
  const look = ['Look', 'Smell', 'Texture'].map((t) => `${t}: ${choice(form, v, t) || 'not said'}`).join(', ');
  const notes = [`Batch ${text(form, v, 'Batch number')}, checked ${text(form, v, 'Day checked')}.`, look + '.', text(form, v, 'Notes')].filter(Boolean).join(' ');
  return addonCreateOnce(label, ADDON_LOGS.shelf.model, { ...(lotId ? { lot_id: lotId } : {}), result: choice(form, v, 'Result') === 'Fail' ? 'off' : 'good', notes });
}

/** The batch a shelf-life check names, when this Odoo knows it. Only the add-on's shelf check uses it. */
export async function lotForLog(c: Client, form: LogForm, v: LogValues): Promise<number | undefined> {
  if (form.addon !== 'shelf') return undefined;
  const name = text(form, v, 'Batch number');
  if (!name) return undefined;
  try {
    const [lot] = (await c.call('stock.lot', 'search_read', [[['name', '=', name]]], { fields: ['name'], limit: 1 })) as { id: number }[];
    return lot?.id;
  } catch {
    return undefined;
  }
}

export interface LogEntry {
  id: number;
  when: string;
  by: string;
  answers: { question: string; value: string }[];
}

const yn = (v: unknown) => (v ? 'Yes' : 'No');

/** The add-on's latest entries, newest first, worded like the form. */
async function loadAddonEntries(c: Client, form: LogForm, limit: number): Promise<LogEntry[]> {
  const model = ADDON_LOGS[form.addon!].model;
  const rows = (await c.call(model, 'search_read', [[]], { order: 'id desc', limit })) as Record<string, unknown>[];
  return rows.map((r) => {
    const answers: { question: string; value: string }[] = [];
    const add = (question: string, value: unknown) => {
      if (value !== false && value !== undefined && value !== null && value !== '') answers.push({ question, value: String(value) });
    };
    if (form.addon === 'kitchen') {
      add('Fridge temperature (°F)', r.fridge_temp);
      add('Freezer temperature (°F)', r.freezer_temp);
      add('Surfaces cleaned and sanitized?', yn(r.surfaces_clean));
      add('Hands washed, hair and apron covered?', yn(r.hands_ok));
      add('Notes', r.notes);
    } else if (form.addon === 'tasting') {
      add('Product or batch tasted', r.what);
      add('Score (1 to 5)', r.score);
      add('Comment', r.comment);
    } else {
      add('Result', r.result === 'off' ? 'Fail' : 'Pass');
      add('Notes', r.notes);
    }
    return {
      id: r.id as number,
      when: typeof r.date === 'string' ? r.date.slice(0, 16) : '',
      by: Array.isArray(r.user_id) ? String(r.user_id[1] ?? '') : '',
      answers,
    };
  });
}

/** The latest entries, newest first. */
export async function loadLogEntries(c: Client, form: LogForm, limit = 20): Promise<LogEntry[]> {
  if (form.addon) return loadAddonEntries(c, form, limit);
  const inputs = (await c.call('survey.user_input', 'search_read', [[['survey_id', '=', form.surveyId], ['state', '=', 'done']]], { fields: ['create_date', 'create_uid'], order: 'id desc', limit })) as Record<string, unknown>[];
  if (!inputs.length) return [];
  const lines = (await c.call('survey.user_input.line', 'search_read', [[['user_input_id', 'in', inputs.map((i) => i.id)]]], { fields: ['user_input_id', 'question_id', 'answer_type', 'value_char_box', 'value_text_box', 'value_numerical_box', 'value_date', 'suggested_answer_id'] })) as Record<string, unknown>[];
  const order = new Map(form.questions.map((q, i) => [q.id, i]));
  return inputs.map((i) => ({
    id: i.id as number,
    when: typeof i.create_date === 'string' ? i.create_date.slice(0, 16) : '',
    by: Array.isArray(i.create_uid) ? String(i.create_uid[1] ?? '') : '',
    answers: lines
      .filter((l) => Array.isArray(l.user_input_id) ? l.user_input_id[0] === i.id : l.user_input_id === i.id)
      .sort((a, b) => (order.get(Array.isArray(a.question_id) ? (a.question_id[0] as number) : (a.question_id as number)) ?? 0) - (order.get(Array.isArray(b.question_id) ? (b.question_id[0] as number) : (b.question_id as number)) ?? 0))
      .map((l) => {
        const t = l.answer_type;
        const value = t === 'char_box' ? l.value_char_box : t === 'text_box' ? l.value_text_box : t === 'numerical_box' ? l.value_numerical_box : t === 'date' ? l.value_date : Array.isArray(l.suggested_answer_id) ? l.suggested_answer_id[1] : '';
        return { question: Array.isArray(l.question_id) ? String(l.question_id[1] ?? '') : '', value: String(value ?? '') };
      }),
  }));
}

export type AskKind = 'product' | 'batch' | 'who' | 'score' | 'date' | 'choice' | 'number' | 'text';

/** How a question is asked on the form: picker, stars, calendar, two buttons, or typed. */
export function askKind(q: LogQuestion): AskKind {
  const t = q.title.toLowerCase();
  if (q.type === 'simple_choice') return 'choice';
  if (q.type === 'date') return 'date';
  if (q.type === 'numerical_box') return /score/.test(t) ? 'score' : 'number';
  if (q.type === 'char_box' && /batch number/.test(t)) return 'batch';
  if (q.type === 'char_box' && /product|batch/.test(t)) return 'product';
  if (q.type === 'char_box' && /who/.test(t)) return 'who';
  return 'text';
}

/** What a fresh entry starts with: today's date, the person signed in, and Good on each Good / Off choice. */
export function logDefaults(form: LogForm, today: string, who: string): LogValues {
  const v: LogValues = {};
  for (const q of form.questions) {
    const k = askKind(q);
    if (k === 'date') v[q.id] = today;
    else if (k === 'who' && who) v[q.id] = who;
    else if (k === 'choice' && q.choices[0]?.value === 'Good') v[q.id] = String(q.choices[0].id);
  }
  return v;
}

/** After "Save", the next entry keeps who and the date but forgets the rest. */
export function keepForNext(form: LogForm, v: LogValues, today: string, who: string): LogValues {
  const fresh = logDefaults(form, today, who);
  for (const q of form.questions) {
    const k = askKind(q);
    if ((k === 'who' || k === 'date') && v[q.id]) fresh[q.id] = v[q.id]!;
  }
  return fresh;
}

/** Names to pick from for a product or batch question: recent batches first, then the finished products. */
export async function loadLogSuggestions(c: Client, kind: AskKind): Promise<string[]> {
  const out: string[] = [];
  try {
    const lots = (await c.call('stock.lot', 'search_read', [[]], { fields: ['name'], order: kind === 'batch' ? 'expiration_date asc, id desc' : 'id desc', limit: 20 })) as { name?: string }[];
    for (const l of lots) if (l.name) out.push(String(l.name));
  } catch {
    // No lots in this Odoo.
  }
  if (kind === 'product') {
    try {
      const products = (await c.call('product.product', 'search_read', [[['sale_ok', '=', true]]], { fields: ['display_name'], order: 'name asc', limit: 30 })) as { display_name?: string }[];
      for (const p of products) if (p.display_name) out.push(String(p.display_name));
    } catch {
      // Skip.
    }
  }
  return [...new Set(out)];
}
