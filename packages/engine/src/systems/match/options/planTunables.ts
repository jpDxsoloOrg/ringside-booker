/**
 * The match plan balance numbers (MTCH7-05), category `Match plans`: how far a plan pulls the work
 * rate, where a fit counts as good or poor and what that is worth to the crowd, and how much a plan
 * wears out when it is used again. Category `Match options` holds the one dial over every option's
 * risk. Every minimum is 0, so 0 means 0. Design: docs/design/match-options.md.
 */

import { defineTunables } from '../../../core/tunables/define';

export const MATCH_PLANS_TUNABLE_CATEGORY = 'Match plans';
export const MATCH_OPTIONS_TUNABLE_CATEGORY = 'Match options';

const EFFECT_DOC = 'match-options.md#plan-effect';
const FIT_DOC = 'match-options.md#plan-fit';
const REUSE_DOC = 'match-options.md#plan-reuse';
const RISK_DOC = 'match-options.md#plan-risk';

function points(defaultValue: number, max: number, description: string) {
  return {
    kind: 'number',
    default: defaultValue,
    min: 0,
    max,
    step: 0.5,
    unit: 'points',
    category: MATCH_PLANS_TUNABLE_CATEGORY,
    description,
    docRef: EFFECT_DOC,
  } as const;
}

function ratio(defaultValue: number, max: number, docRef: string, description: string) {
  return {
    kind: 'number',
    default: defaultValue,
    min: 0,
    max,
    step: 0.05,
    unit: 'ratio',
    category: MATCH_PLANS_TUNABLE_CATEGORY,
    description,
    docRef,
  } as const;
}

function reuseFactor(defaultValue: number, uses: string) {
  return {
    kind: 'number',
    default: defaultValue,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'multiplier',
    category: MATCH_PLANS_TUNABLE_CATEGORY,
    description: `How well a match plan still fits after being used ${uses}`,
    docRef: REUSE_DOC,
  } as const;
}

export const planTunables = defineTunables({
  'match.plan.pull': ratio(
    0.25,
    1,
    EFFECT_DOC,
    'Share of the way a match plan pulls the work rate toward the plan score',
  ),
  'match.plan.maxSwing': points(8, 30, 'Most work rate a match plan may add or take away'),
  'match.plan.goodFitThreshold': ratio(
    0.95,
    2,
    FIT_DOC,
    'Plan fit from which the plan lands with the crowd',
  ),
  'match.plan.poorFitThreshold': ratio(
    0.75,
    2,
    FIT_DOC,
    "Plan fit below which the plan doesn't suit the match",
  ),
  'match.plan.goodFitCrowdBonus': points(2, 10, 'Crowd gained when a match plan lands'),
  'match.plan.poorFitCrowdPenalty': points(
    2,
    10,
    "Crowd lost when a match plan doesn't suit the match",
  ),
  'match.plan.reuseFactor1': reuseFactor(0.85, 'once'),
  'match.plan.reuseFactor2': reuseFactor(0.7, 'twice'),
  'match.plan.reuseFactor3Plus': reuseFactor(0.55, 'three times or more'),
  'match.options.riskScale': {
    kind: 'number',
    default: 1,
    min: 0,
    max: 3,
    step: 0.05,
    unit: 'multiplier',
    category: MATCH_OPTIONS_TUNABLE_CATEGORY,
    description: 'How strongly match options change injury, fatigue and wear risk; 0 turns it off',
    docRef: RISK_DOC,
  },
});
