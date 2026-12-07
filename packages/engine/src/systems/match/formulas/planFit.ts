/**
 * Plan fit: how well a match suits its match plan (MTCH7-05).
 *
 * ```
 * fit = 1 × every requirement's factor
 *         × poorFactor, when the duration class is not one of the plan's best
 *         × max(styleFit, 1)
 *         × reuse
 * band: good ≥ match.plan.goodFitThreshold, poor < match.plan.poorFitThreshold, else ok
 * ```
 *
 * Styles only ever add a bonus: a style fit below 1 counts as 1.
 *
 * Design: docs/design/match-options.md#plan-fit.
 */

import { startCalc, type Traced } from '../../../core/trace';
import type { PromotionStyle } from '../../../model/entities/promotion-style';
import type { EngineTunables } from '../../tunables';
import { formatNumber } from '../../world/people/labels';
import type { DurationClass } from '../slots';
import { PROMOTION_STYLE_LABELS } from './segmentScore';

export const PLAN_FIT_DOC_REF = 'match-options.md#plan-fit';

export const PLAN_REUSE_LINE_LABEL = 'Repeating the plan';
export const PLAN_STYLE_FLOOR_LABEL = 'Styles only ever add a bonus';

export type PlanFitBand = 'good' | 'ok' | 'poor';

/** One checked requirement, met or missed. */
export interface PlanFitRequirement {
  readonly label: string;
  readonly met: boolean;
  /** 1 or a style bonus when met, the catalog's `missedFactor` when missed. */
  readonly factor: Traced<number>;
}

export interface PlanFitInputs {
  readonly planName: string;
  readonly requirements: readonly PlanFitRequirement[];
  readonly durationClass: DurationClass;
  readonly bestClasses: readonly DurationClass[];
  readonly poorFactor: number;
  /** The catalog's player text, such as "poor fit for a long slot". */
  readonly poorLabel: string;
  readonly promotionStyle: PromotionStyle;
  readonly styleFit: Traced<number>;
  readonly reuse: Traced<number>;
}

const VOWEL_START = /^[aeiou]/i;

/** "Missed: A heavyweight of 115 kg or more" */
export function missedRequirementLabel(label: string): string {
  return `Missed: ${label}`;
}

/** "Plays well in an entertainment promotion ×1.2" */
export function planStyleLabel(promotionStyle: PromotionStyle, factor: number): string {
  const style = PROMOTION_STYLE_LABELS[promotionStyle].toLowerCase();
  const article = VOWEL_START.test(style) ? 'an' : 'a';
  return `Plays well in ${article} ${style} promotion ×${formatNumber(factor)}`;
}

/** Which band a fit falls in, for the crowd effect and the UI. */
export function planFitBand(fit: number, tunables: EngineTunables): PlanFitBand {
  if (fit >= tunables.get('match.plan.goodFitThreshold')) return 'good';
  return fit < tunables.get('match.plan.poorFitThreshold') ? 'poor' : 'ok';
}

/** The plan's fit; 1 is a match that suits it exactly. */
export function planFit(inputs: PlanFitInputs): Traced<number> {
  const calc = startCalc(`${inputs.planName}: fit`, 1, {
    unit: 'multiplier',
    docRef: PLAN_FIT_DOC_REF,
    startLabel: 'A plain fit',
  });
  for (const requirement of inputs.requirements) {
    if (!requirement.met) {
      calc.multiply(missedRequirementLabel(requirement.label), requirement.factor);
    } else if (requirement.factor.value !== 1) {
      calc.multiply(requirement.label, requirement.factor);
    }
  }
  if (!inputs.bestClasses.includes(inputs.durationClass)) {
    calc.multiply(`${inputs.planName}: ${inputs.poorLabel}`, inputs.poorFactor);
  }
  const style = inputs.styleFit.value;
  if (style > 1) {
    calc.multiply(planStyleLabel(inputs.promotionStyle, style), inputs.styleFit);
  } else if (style < 1) {
    const floored = startCalc('Style bonus', inputs.styleFit, { unit: 'multiplier' })
      .max(PLAN_STYLE_FLOOR_LABEL, 1)
      .done();
    calc.multiply(PLAN_STYLE_FLOOR_LABEL, floored);
  }
  return calc.multiply(PLAN_REUSE_LINE_LABEL, inputs.reuse).done();
}
