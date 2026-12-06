/**
 * Plan effect: what a match plan does to a match's work rate or its crowd (MTCH7-05).
 *
 * ```
 * planScore = clamp(castScore × fit, 0, 100)
 * work rate: before + clamp((planScore − before) × match.plan.pull,
 *                           −match.plan.maxSwing, +match.plan.maxSwing)
 * crowd:     before + match.plan.goodFitCrowdBonus    when the fit is good
 *            before − match.plan.poorFitCrowdPenalty  when the fit is poor
 *            before                                   otherwise
 * ```
 *
 * Design: docs/design/match-options.md#plan-effect.
 */

import { startCalc, type Traced } from '../../../core/trace';
import type { EngineTunables } from '../../tunables';
import { formatNumber } from '../../world/people/labels';
import { planFitBand } from './planFit';

export const PLAN_EFFECT_DOC_REF = 'match-options.md#plan-effect';

export const PLAN_LANDED_LABEL = 'Plan landed';
export const PLAN_UNSUITED_LABEL = "Plan didn't suit this match";
export const PLAN_NO_CROWD_CHANGE_NOTE = 'The plan neither lifts nor loses the crowd';

/** Which part of the rating the plan moves. */
export type PlanEffectTarget = 'workRate' | 'crowd';

export interface PlanEffectInputs {
  readonly target: PlanEffectTarget;
  /** The stage value before the plan. */
  readonly before: number;
  readonly planName: string;
  /** What this cast can deliver for the plan, 0..100 (`options/planCast.ts`). */
  readonly castScore: Traced<number>;
  readonly fit: Traced<number>;
}

/** The label of the plan's result: "Match plan: Sprint". */
export function matchPlanLabel(planName: string): string {
  return `Match plan: ${planName}`;
}

/** "Match plan: Sprint pulls toward 64" */
export function planPullLabel(planName: string, planScore: number): string {
  return `${matchPlanLabel(planName)} pulls toward ${String(Math.round(planScore))}`;
}

function workRateAfter(inputs: PlanEffectInputs, tunables: EngineTunables): Traced<number> {
  const score = startCalc('Plan score', inputs.castScore, { unit: 'points' })
    .multiply('Plan fit', inputs.fit)
    .clamp(0, 100)
    .done();
  const pull = startCalc('Pull toward the plan', score, { unit: 'points' }).subtract(
    'Work rate before the plan',
    inputs.before,
  );
  pull.multiply('Plan pull', pull.tunable(tunables, 'match.plan.pull', 'Plan pull'));
  const maxSwing = pull.tunable(tunables, 'match.plan.maxSwing', 'Largest swing');
  pull.min('No more than the largest swing', maxSwing);
  pull.max('No lower than the largest swing', -maxSwing);
  return startCalc(matchPlanLabel(inputs.planName), inputs.before, {
    unit: 'points',
    docRef: PLAN_EFFECT_DOC_REF,
    startLabel: 'Work rate before the plan',
  })
    .add(planPullLabel(inputs.planName, score.value), pull.done())
    .done();
}

function crowdAfter(inputs: PlanEffectInputs, tunables: EngineTunables): Traced<number> {
  const calc = startCalc(matchPlanLabel(inputs.planName), inputs.before, {
    unit: 'points',
    docRef: PLAN_EFFECT_DOC_REF,
    startLabel: 'Crowd before the plan',
  });
  const fit = inputs.fit.value;
  const band = planFitBand(fit, tunables);
  const good = calc.tunable(tunables, 'match.plan.goodFitThreshold', 'Good fit from');
  calc.branch(`Fit ×${formatNumber(fit)} is at least ×${formatNumber(good)}`, band === 'good');
  if (band === 'good') {
    return calc
      .add(
        PLAN_LANDED_LABEL,
        calc.tunable(tunables, 'match.plan.goodFitCrowdBonus', 'Good fit crowd bonus'),
      )
      .done();
  }
  const poor = calc.tunable(tunables, 'match.plan.poorFitThreshold', 'Poor fit below');
  calc.branch(`Fit ×${formatNumber(fit)} is below ×${formatNumber(poor)}`, band === 'poor');
  if (band === 'poor') {
    return calc
      .subtract(
        PLAN_UNSUITED_LABEL,
        calc.tunable(tunables, 'match.plan.poorFitCrowdPenalty', 'Poor fit crowd penalty'),
      )
      .done();
  }
  return calc.note(PLAN_NO_CROWD_CHANGE_NOTE).done();
}

/** The stage value of `target` after the plan. */
export function planEffect(
  inputs: PlanEffectInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  return inputs.target === 'workRate'
    ? workRateAfter(inputs, deps.tunables)
    : crowdAfter(inputs, deps.tunables);
}
