/**
 * Cast score: what a match's competitors can deliver for its match plan (MTCH7-05).
 *
 * ```
 * worker    = Σ(weight × attribute) / Σ weight
 * castScore = mean of worker over the competitors
 * ```
 *
 * Design: docs/design/match-options.md#plan-cast-score.
 */

import { constantOf, startCalc, type Traced } from '../../../core/trace';
import { PLAN_STATS, type PlanStat } from '../../../model/option-catalogs/plans';
import { formatNumber } from '../../world/people/labels';

export const PLAN_CAST_DOC_REF = 'match-options.md#plan-cast-score';

export const NO_PLAN_CAST_NOTE = 'Nobody to compete: nothing to score';

export interface PlanCastWorker {
  readonly name: string;
  readonly attributes: Readonly<Record<PlanStat, number>>;
}

export interface PlanCastInputs {
  readonly planName: string;
  /** The plan's catalog `statWeights`; a stat left out weighs 0. At least one is above 0. */
  readonly weights: Readonly<Partial<Record<PlanStat, number>>>;
  /** The competitors only. */
  readonly workers: readonly PlanCastWorker[];
}

function workerScore(worker: PlanCastWorker, weights: PlanCastInputs['weights']): Traced<number> {
  const calc = startCalc(worker.name, 0, { unit: 'points', startLabel: 'Nothing yet' });
  let totalWeight = 0;
  for (const stat of PLAN_STATS) {
    const weight = weights[stat] ?? 0;
    if (weight === 0) continue;
    const value = worker.attributes[stat];
    calc.add(`${stat} ${formatNumber(value)} ×${formatNumber(weight)}`, value * weight);
    totalWeight += weight;
  }
  return calc.divide('Total weight', totalWeight).done();
}

/** The cast's score for the plan; 0 with no competitors. */
export function planCastScore(inputs: PlanCastInputs): Traced<number> {
  const calc = startCalc(`${inputs.planName}: cast score`, 0, {
    unit: 'points',
    docRef: PLAN_CAST_DOC_REF,
    startLabel: 'Nothing yet',
  });
  if (inputs.workers.length === 0) {
    return calc.note(NO_PLAN_CAST_NOTE).done();
  }
  for (const worker of inputs.workers) {
    calc.add(worker.name, workerScore(worker, inputs.weights));
  }
  return calc
    .divide(
      'Averaged over the competitors',
      constantOf('Competitors', inputs.workers.length, 'the mean of the competitors'),
    )
    .done();
}
