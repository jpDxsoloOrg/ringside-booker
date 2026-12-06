/**
 * Option risk factor: how much a match's options together scale one worker's injury, fatigue or
 * wear risk (MTCH7-05). The product of every contribution, one line per source, for display.
 *
 * ```
 * factor = Π multiplier
 * ```
 *
 * The multipliers arrive as they are to be applied; nothing is scaled here.
 *
 * Design: docs/design/match-options.md#plan-risk.
 */

import { startCalc, type Traced } from '../../../core/trace';

export const OPTION_RISK_FACTOR_DOC_REF = 'match-options.md#plan-risk';

export type OptionRiskKind = 'injury' | 'fatigue' | 'wear';

const RISK_KIND_LABELS: Readonly<Record<OptionRiskKind, string>> = {
  injury: 'injury risk',
  fatigue: 'fatigue',
  wear: 'wear',
};

export interface OptionRiskFactorContribution {
  /** Such as "Stipulation: Hardcore Rules". */
  readonly source: string;
  readonly multiplier: number;
}

export interface OptionRiskFactorInputs {
  readonly kind: OptionRiskKind;
  readonly personName: string;
  /** Only the contributions that reach this worker. */
  readonly contributions: readonly OptionRiskFactorContribution[];
}

/** The worker's multiplier for `kind`; 1 with no contributions. */
export function optionRiskFactor(inputs: OptionRiskFactorInputs): Traced<number> {
  const calc = startCalc(`${inputs.personName}: ${RISK_KIND_LABELS[inputs.kind]}`, 1, {
    unit: 'multiplier',
    docRef: OPTION_RISK_FACTOR_DOC_REF,
    startLabel: 'No change from match options',
  });
  for (const contribution of inputs.contributions) {
    calc.multiply(contribution.source, contribution.multiplier);
  }
  return calc.done();
}
