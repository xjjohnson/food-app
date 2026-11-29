/**
 * Recipe tests kept in Odoo Surveys: one survey called "Test batches", and
 * every save is one finished answer (recipe, change, how many, taste,
 * texture, set, notes, keep or drop). A test saved again is a new answer
 * with the same test key; the newest answer wins and the older ones stay as
 * its history. Needs the Surveys app. The survey is made the first time a
 * test is saved. Kept free of React; the client is passed in.
 */
import type { OdooClient } from './odoo';
import type { NewChange } from './queue';
import type { TestBatch } from './making';

type Client = Pick<OdooClient, 'call'>;

export const SURVEY_TITLE = 'Test batches';

type QType = 'char_box' | 'numerical_box' | 'text_box';
const QUESTIONS: [string, QType][] = [
  ['Test key', 'char_box'],
  ['Recipe', 'char_box'],
  ['Recipe id', 'numerical_box'],
  ['What changed', 'char_box'],
  ['How many', 'numerical_box'],
  ['Taste', 'numerical_box'],
  ['Texture', 'numerical_box'],
  ['Set', 'numerical_box'],
  ['Notes', 'text_box'],
  ['Verdict', 'char_box'],
];
const TYPE = Object.fromEntries(QUESTIONS) as Record<string, QType>;
const VALUE_FIELD: Record<QType, string> = { char_box: 'value_char_box', numerical_box: 'value_numerical_box', text_box: 'value_text_box' };

export interface TestSurvey {
  surveyId: number;
  /** Question id by title. */
  q: Record<string, number>;
}

async function readSurvey(c: Client): Promise<TestSurvey | null> {
  const [s] = (await c.call('survey.survey', 'search_read', [[['title', '=', SURVEY_TITLE]]], { fields: ['title'], limit: 1 })) as { id: number }[];
  if (!s) return null;
  const qs = (await c.call('survey.question', 'search_read', [[['survey_id', '=', s.id]]], { fields: ['title'] })) as { id: number; title: string }[];
  return { surveyId: s.id, q: Object.fromEntries(qs.map((x) => [x.title, x.id])) };
}

/** The Test batches survey, made when there is none yet. Only called when a person saves a test. */
export async function ensureSurvey(c: Client): Promise<TestSurvey> {
  const have = await readSurvey(c);
  if (have) return have;
  await c.call('survey.survey', 'create', [{ title: SURVEY_TITLE, question_ids: QUESTIONS.map(([title, question_type], i) => [0, 0, { title, question_type, sequence: i + 1 }]) }], {});
  const made = await readSurvey(c);
  if (!made) throw new Error('Odoo did not make the Test batches survey.');
  return made;
}

/** Every test, newest first. Nothing when there is no survey yet. */
export async function loadSurveyTests(c: Client): Promise<{ survey: TestSurvey | null; tests: TestBatch[] }> {
  const survey = await readSurvey(c);
  if (!survey) return { survey: null, tests: [] };
  const inputs = (await c.call('survey.user_input', 'search_read', [[['survey_id', '=', survey.surveyId]]], { fields: ['id'], order: 'id desc', limit: 300 })) as { id: number }[];
  if (!inputs.length) return { survey, tests: [] };
  const lines = (await c.call('survey.user_input.line', 'search_read', [[['user_input_id', 'in', inputs.map((i) => i.id)]]], { fields: ['user_input_id', 'question_id', 'value_char_box', 'value_numerical_box', 'value_text_box'] })) as Record<string, unknown>[];
  const title = new Map(Object.entries(survey.q).map(([t, id]) => [id, t]));
  const byInput = new Map<number, Record<string, string | number>>();
  for (const l of lines) {
    const id = Array.isArray(l.user_input_id) ? (l.user_input_id[0] as number) : (l.user_input_id as number);
    const qid = Array.isArray(l.question_id) ? (l.question_id[0] as number) : (l.question_id as number);
    const t = title.get(qid);
    if (!t) continue;
    const v = TYPE[t] === 'numerical_box' ? Number(l.value_numerical_box) || 0 : String((TYPE[t] === 'text_box' ? l.value_text_box : l.value_char_box) || '');
    byInput.set(id, { ...(byInput.get(id) ?? {}), [t]: v });
  }
  const seen = new Set<string>();
  const tests: TestBatch[] = [];
  for (const i of inputs) {
    const a = byInput.get(i.id);
    const key = String(a?.['Test key'] ?? '').split('#')[0]!;
    if (!a || !key || seen.has(key)) continue;
    seen.add(key);
    const verdict = a.Verdict === 'keep' || a.Verdict === 'drop' ? a.Verdict : '';
    tests.push({ key, recipeId: Number(a['Recipe id']) || 0, recipe: String(a.Recipe ?? ''), change: String(a['What changed'] ?? ''), qty: Number(a['How many']) || 0, taste: Number(a.Taste) || 0, texture: Number(a.Texture) || 0, set: Number(a.Set) || 0, notes: String(a.Notes ?? ''), verdict });
  }
  return { survey, tests };
}

/** Saves a test as one finished answer. Made once even if sent twice. */
export function saveSurveyTest(s: TestSurvey, t: TestBatch, now = Date.now()): NewChange {
  const rev = `${t.key}#${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const values: Record<string, string | number> = { 'Test key': rev, Recipe: t.recipe, 'Recipe id': t.recipeId, 'What changed': t.change, 'How many': t.qty, Taste: t.taste, Texture: t.texture, Set: t.set, Notes: t.notes, Verdict: t.verdict };
  const lines = QUESTIONS.filter(([title]) => s.q[title]).map(([title, type]) => [0, 0, { question_id: s.q[title], answer_type: type, [VALUE_FIELD[type]]: values[title] }]);
  return {
    label: `Test batch: ${t.recipe}`,
    model: 'survey.user_input',
    method: 'create',
    args: [{ survey_id: s.surveyId, state: 'done', input_line_ids: lines }],
    already: { model: 'survey.user_input.line', domain: [['question_id', '=', s.q['Test key']], ['value_char_box', '=', rev]] },
  };
}
