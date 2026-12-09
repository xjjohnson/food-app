import type { OdooClient as Client } from './odoo';
import type { NewChange, SaveOutcome } from './queue';
import { finishBatchChanges, findLot, loadBatchDetail, shelfLifeDays, suggestBatchNumber, useByStart, Batch } from './production';

/** The one step a batch can take next. */
export type BulkStep = 'confirm' | 'cook' | 'finish';

/** What each step is called on the button, and what it does to a batch. */
export const BULK_WORDS: Record<BulkStep, { button: string; doing: string }> = {
  confirm: { button: 'Confirm', doing: 'Confirming' },
  cook: { button: 'Start cooking', doing: 'Starting' },
  finish: { button: 'Finish', doing: 'Finishing' },
};

/** The next step for a batch in this state, or null when it is finished or cancelled. */
export function nextStep(state: string): BulkStep | null {
  if (state === 'draft') return 'confirm';
  if (state === 'confirmed') return 'cook';
  if (state === 'progress' || state === 'to_close') return 'finish';
  return null;
}

/** Selected batches grouped by their next step, in process order. */
export function groupByStep(batches: Batch[]): { step: BulkStep; batches: Batch[] }[] {
  return (['confirm', 'cook', 'finish'] as BulkStep[])
    .map((step) => ({ step, batches: batches.filter((b) => nextStep(b.state) === step) }))
    .filter((g) => g.batches.length > 0);
}

export interface BulkResult {
  id: number;
  name: string;
  ok: boolean;
  /** Saved on the phone, goes to Odoo when signal is back. */
  queued?: boolean;
  error?: string;
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Save = (change: NewChange) => Promise<SaveOutcome>;

/**
 * Moves each batch one step, one after another. A batch Odoo refuses (for
 * example, not enough stock) is reported by name and the rest carry on.
 * Finishing uses the batch number and use-by the batch page would suggest
 * (date and batch name, shelf life from the product).
 */
export async function runBulk(client: Client, save: Save, step: BulkStep, batches: Batch[], now = new Date()): Promise<BulkResult[]> {
  const out: BulkResult[] = [];
  const defaultDays: number | null = null;
  for (const b of batches) {
    try {
      let queued = false;
      const send = async (c: NewChange) => {
        if ((await save(c)).status === 'queued') queued = true;
      };
      if (step === 'confirm') {
        await send({ label: `Confirm batch ${b.name}`, model: 'mrp.production', method: 'action_confirm', args: [[b.id]], already: { model: 'mrp.production', domain: [['id', '=', b.id], ['state', '!=', 'draft']] } });
      } else if (step === 'cook') {
        const d = await loadBatchDetail(client, b.id);
        const ids = (d?.ingredients ?? []).map((i) => i.id);
        if (ids.length) await send({ label: `Start cooking ${b.name}`, model: 'stock.move', method: 'write', args: [ids, { picked: true }] });
      } else {
        const d = await loadBatchDetail(client, b.id);
        if (!d?.canRecordLot) throw new Error('This Odoo cannot take a batch number on a batch.');
        const lot = suggestBatchNumber(b.name, now);
        const useBy = useByStart(await shelfLifeDays(client, b.productId), defaultDays, now).date;
        const existing = await findLot(client, b.productId, lot);
        const used = (d?.ingredients ?? []).map((i) => ({ moveId: i.id, name: i.name, planned: i.needed, actual: i.needed }));
        for (const c of finishBatchChanges(b, lot, useBy, b.qty, existing, used)) await send(c);
      }
      out.push({ id: b.id, name: b.name, ok: true, queued });
    } catch (e) {
      out.push({ id: b.id, name: b.name, ok: false, error: why(e) });
    }
  }
  return out;
}
