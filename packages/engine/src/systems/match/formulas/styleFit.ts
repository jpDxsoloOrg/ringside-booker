/**
 * Style fit: the work rate a match gains from wrestlers whose ring style suits a stipulation
 * (MTCH7-03).
 *
 * ```
 * delta = match.stipulation.effectScale × share
 *         × (favoured workers × match.stipulation.styleFitBonus) / workers
 * ```
 *
 * Styles only ever add a bonus: a disfavoured style counts as neutral and only gets a line saying
 * so. Averaging is over everyone in the match.
 *
 * Design: docs/design/match-options.md#style-fit.
 */

import { constantOf, startCalc, type Traced } from '../../../core/trace';
import type { RingStyle } from '../../../model/entities/person';
import type { EngineTunables } from '../../tunables';
import { STYLE_LABELS, formatNumber } from '../../world/people/labels';
import { signedNumber } from './shared';

export const STYLE_FIT_DOC_REF = 'match-options.md#style-fit';

export interface StyleFitWorker {
  readonly name: string;
  readonly style: RingStyle;
  readonly fit: 'favoured' | 'disfavoured' | 'neutral';
}

export interface StyleFitInputs {
  readonly stipulationName: string;
  /** How much this stipulation counts: 1 for the first, the secondary share for the others. */
  readonly share: number;
  /** Everyone in the match. */
  readonly workers: readonly StyleFitWorker[];
}

const VOWEL_START = /^[aeiou]/i;

/** "Nova, a high flyer," */
function describeWorker(worker: StyleFitWorker): string {
  const style = STYLE_LABELS[worker.style].toLowerCase();
  const article = VOWEL_START.test(style) ? 'an' : 'a';
  return `${worker.name}, ${article} ${style},`;
}

/** The work rate points the stipulation's style fit adds; never below 0. */
export function styleFit(
  inputs: StyleFitInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const calc = startCalc(`${inputs.stipulationName}: style fit`, 0, {
    unit: 'points',
    docRef: STYLE_FIT_DOC_REF,
    startLabel: 'No style bonus yet',
  });
  for (const worker of inputs.workers) {
    if (worker.fit === 'favoured') {
      const bonus = calc.tunable(
        deps.tunables,
        'match.stipulation.styleFitBonus',
        'Style fit bonus',
      );
      calc.add(
        `${describeWorker(worker)} suits ${inputs.stipulationName} ${signedNumber(bonus)}`,
        bonus,
      );
    } else if (worker.fit === 'disfavoured') {
      calc.note(`${describeWorker(worker)} gets no style bonus here`);
    }
  }
  if (inputs.workers.length === 0) {
    return calc.done();
  }
  calc.multiply(
    'Stipulation effect scale',
    calc.tunable(deps.tunables, 'match.stipulation.effectScale', 'Stipulation effect scale'),
  );
  if (inputs.share !== 1) {
    calc.multiply(`Second stipulation counts ×${formatNumber(inputs.share)}`, inputs.share);
  }
  calc.divide(
    'Averaged over the match',
    constantOf(
      'Workers in the match',
      inputs.workers.length,
      'averaged over everyone in the match',
    ),
  );
  return calc.done();
}
