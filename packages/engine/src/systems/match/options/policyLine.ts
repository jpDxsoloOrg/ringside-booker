/**
 * The trace line for options a rival's simple booking inputs dropped (MTCH7-02), so the Why? panel
 * says why a rival's notes did nothing. Modifiers call `simpleInputsNote` with what
 * `segmentOptionsOf` reported; the line is added once per stage trace, however many modifiers ask.
 *
 * Design: docs/design/match-options.md#where-options-live.
 */

import type { Calc } from '../../../core/trace';
import type { SegmentOptions } from './segmentOptions';

/** The line the Why? panel shows. */
export const SIMPLE_INPUTS_OPTIONS_NOTE =
  'Rival rules: production notes and match plans are ignored (simple booking inputs)';

/** The stage traces (one `Calc` each) that already carry the line. */
const noted = new WeakSet<Calc>();

/**
 * Adds {@link SIMPLE_INPUTS_OPTIONS_NOTE} to `calc` when notes or the plan were dropped, and only
 * once per `calc`. Returns whether it added the line.
 */
export function simpleInputsNote(calc: Calc, dropped: SegmentOptions['dropped']): boolean {
  if ((!dropped.notes && !dropped.plan) || noted.has(calc)) {
    return false;
  }
  noted.add(calc);
  calc.note(SIMPLE_INPUTS_OPTIONS_NOTE);
  return true;
}
