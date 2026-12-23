import { useRef } from 'react';

/**
 * Whether there is signal, held still while someone is in the middle of typing.
 * Forms read Odoo again when signal comes back, which would replace what was
 * typed. With `hold` true the value stays as it was; saving still uses the real
 * one (useQueue), so the work is kept on the phone when there is no signal.
 */
export function useSteady(offline: boolean, hold: boolean): boolean {
  const kept = useRef(offline);
  if (!hold) kept.current = offline;
  return kept.current;
}
