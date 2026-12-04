/**
 * One owner tap: copies each line the app used to keep on the "Food app
 * settings" contact (or in system settings) to where it now lives. Unit
 * matches go on the ingredient, tests into the Test batches survey, market
 * day and event lists on the event. Lines for features that were removed are
 * left alone. A line is never copied over one already saved at its new home.
 * Safe to run twice. Kept free of React; the client is passed in.
 */
import { loadSettings, markMoved } from './appSettings';
import { testFromLine } from './making';
import type { OdooClient } from './odoo';
import { runStep } from './purchaseSteps';
import { eventOnDay, loadNote, noteChange } from './recordNotes';
import { ensureSurvey, loadSurveyTests, saveSurveyTest } from './testSurvey';

type Client = Pick<OdooClient, 'call' | 'session'>;

export interface MoveResult {
  moved: number;
  /** Lines with no place to go yet (a market day with no event). They stay where they are. */
  left: string[];
  /** Lines for removed features, not copied. */
  dropped: number;
}

async function putNote(c: Client, model: string, id: number, key: string, value: string): Promise<boolean> {
  if ((await loadNote(c, model, id, key)) !== undefined) return false;
  const ch = noteChange(model, id, key, value);
  if (ch.step) await runStep(c, ch.step);
  else await c.call(ch.model, ch.method, ch.args, ch.kwargs ?? {});
  return true;
}

export async function moveSettings(c: Client): Promise<MoveResult> {
  const lines = Object.entries(await loadSettings(c)).filter(([, v]) => v !== '');
  const out: MoveResult = { moved: 0, left: [], dropped: 0 };
  let survey: Awaited<ReturnType<typeof loadSurveyTests>> | null = null;
  for (const [key, value] of lines) {
    let m: RegExpMatchArray | null;
    if ((m = key.match(/^unit\.(\d+)$/))) {
      if (await putNote(c, 'product.product', Number(m[1]), 'unit', value)) out.moved++;
    } else if ((m = key.match(/^test\.(.+)$/))) {
      const t = testFromLine(key, value);
      if (!t) continue;
      survey ??= await loadSurveyTests(c);
      if (survey.tests.some((x) => x.key === key)) continue;
      const sv = await ensureSurvey(c);
      const change = saveSurveyTest(sv, t);
      await c.call(change.model, change.method, change.args, {});
      out.moved++;
    } else if ((m = key.match(/^event\.(\d+)\.(bring|results)$/))) {
      if (await putNote(c, 'event.event', Number(m[1]), key, value)) out.moved++;
    } else if ((m = key.match(/^(market|daytotals|drawer)\.(\d{4}-\d{2}-\d{2})/))) {
      const ev = await eventOnDay(c, m[2]!);
      if (!ev) out.left.push(key);
      else if (await putNote(c, 'event.event', ev.id, key, value)) out.moved++;
    } else {
      out.dropped++;
    }
  }
  if (!out.left.length) await markMoved(c);
  return out;
}
