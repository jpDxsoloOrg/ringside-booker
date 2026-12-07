/**
 * Plan reuse: how much a match plan has worn out from being used again (MTCH7-05).
 *
 * ```
 * uses = inRecentShows + onThisCard
 * factor = 1 (0 uses), match.plan.reuseFactor1, reuseFactor2 or reuseFactor3Plus (3 or more)
 * ```
 *
 * Design: docs/design/match-options.md#plan-reuse.
 */

import { startCalc, type Traced } from '../../../core/trace';
import type { EngineTunables } from '../../tunables';

export const PLAN_REUSE_DOC_REF = 'match-options.md#plan-reuse';

export const PLAN_UNUSED_NOTE = 'Not used lately: nothing wears off';

export interface PlanUses {
  readonly inRecentShows: number;
  /** Other matches on the same card. */
  readonly onThisCard: number;
}

export interface PlanReuseInputs {
  readonly planName: string;
  readonly uses: PlanUses;
}

/** "Used 1× in recent shows and 1× on this card" */
export function planUsesLabel(uses: PlanUses): string {
  return `Used ${String(uses.inRecentShows)}× in recent shows and ${String(uses.onThisCard)}× on this card`;
}

/** The factor the plan's fit is multiplied by; 1 for a plan not used lately. */
export function planReuseFactor(
  inputs: PlanReuseInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const calc = startCalc(`${inputs.planName}: reuse`, 1, {
    unit: 'multiplier',
    docRef: PLAN_REUSE_DOC_REF,
    startLabel: 'A fresh plan',
  });
  const total = inputs.uses.inRecentShows + inputs.uses.onThisCard;
  if (total === 0) {
    return calc.note(PLAN_UNUSED_NOTE).done();
  }
  const key =
    total === 1
      ? 'match.plan.reuseFactor1'
      : total === 2
        ? 'match.plan.reuseFactor2'
        : 'match.plan.reuseFactor3Plus';
  calc.multiply(planUsesLabel(inputs.uses), calc.tunable(deps.tunables, key, 'Reuse factor'));
  return calc.done();
}
