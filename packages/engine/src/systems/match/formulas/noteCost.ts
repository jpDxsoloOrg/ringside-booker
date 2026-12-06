/**
 * Note cost: what one production note costs at one show (MTCH7-04).
 *
 * ```
 * cost = baseCost × match.notes.costFactor.<importance> × match.notes.costScale
 * ```
 *
 * The result is in cents, rounded to the nearest whole currency unit. Nothing is charged here.
 *
 * Design: docs/design/match-options.md.
 */

import { CENTS_PER_UNIT, fromWhole, type Cents } from '../../../core/money';
import { constantOf, startCalc, type Traced } from '../../../core/trace';
import type { EventImportance } from '../../../model/entities/event-definition';
import type { EngineTunables } from '../../tunables';

export const NOTE_COST_DOC_REF = 'match-options.md#note-cost';

export const NO_PRODUCTION_COST_NOTE = 'No production cost';

export interface NoteCostInputs {
  readonly noteName: string;
  /** The catalog's `baseCost` (whole units), already converted with `fromWhole`. */
  readonly baseCostCents: Cents;
  readonly importance: EventImportance;
}

/** The note's cost at a show of this importance, in cents. */
export function noteCost(
  inputs: NoteCostInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const centsPerUnit = constantOf('Cents per unit', CENTS_PER_UNIT, 'currency conversion');
  const calc = startCalc(`${inputs.noteName} cost`, inputs.baseCostCents, {
    unit: 'money',
    docRef: NOTE_COST_DOC_REF,
    startLabel: 'Base cost',
  });
  calc.multiply(
    'Show size',
    calc.tunable(deps.tunables, `match.notes.costFactor.${inputs.importance}`, 'Show size factor'),
  );
  calc.multiply(
    'Note cost scale',
    calc.tunable(deps.tunables, 'match.notes.costScale', 'Note cost scale'),
  );
  const units = calc
    .divide('In whole units', centsPerUnit)
    .round('round', 'Rounded to whole units').current;
  calc.multiply('Back to cents', centsPerUnit);
  if (units === 0) {
    calc.note(NO_PRODUCTION_COST_NOTE);
  }
  return { value: fromWhole(units), trace: calc.done().trace };
}
