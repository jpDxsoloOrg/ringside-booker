// Plan reuse formula (MTCH7-05). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import { PLAN_UNUSED_NOTE, planReuseFactor, type PlanUses } from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

function reuse(uses: PlanUses, overrides: TunableOverrides = {}) {
  const result = planReuseFactor(
    { planName: 'Sprint', uses },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('planReuseFactor', () => {
  it('is 1 for a plan not used lately', () => {
    const result = reuse({ inRecentShows: 0, onThisCard: 0 });
    expect(result.value).toBe(1);
    expectTraceContains(result, { kind: 'note', label: PLAN_UNUSED_NOTE });
  });

  it.each([
    [{ inRecentShows: 1, onThisCard: 0 }, 0.85],
    [{ inRecentShows: 0, onThisCard: 1 }, 0.85],
    [{ inRecentShows: 1, onThisCard: 1 }, 0.7],
    [{ inRecentShows: 2, onThisCard: 1 }, 0.55],
    [{ inRecentShows: 6, onThisCard: 3 }, 0.55],
  ])('wears the plan for %o', (uses, factor) => {
    expect(reuse(uses).value).toBe(factor);
  });

  it('says where the uses were', () => {
    expectTraceContains(reuse({ inRecentShows: 1, onThisCard: 1 }), {
      kind: 'multiply',
      label: 'Used 1× in recent shows and 1× on this card',
    });
  });

  it('follows the tunable', () => {
    const overrides = { 'match.plan.reuseFactor1': 0 };
    expect(reuse({ inRecentShows: 1, onThisCard: 0 }, overrides).value).toBe(0);
  });
});
