// Plan effect formula (MTCH7-05). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { untraced } from '../../../src/core/trace';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  PLAN_LANDED_LABEL,
  PLAN_NO_CROWD_CHANGE_NOTE,
  PLAN_UNSUITED_LABEL,
  planEffect,
  type PlanEffectTarget,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

interface Case {
  before?: number;
  cast?: number;
  fit?: number;
}

function effect(
  target: PlanEffectTarget,
  { before = 50, cast = 64, fit = 1 }: Case = {},
  overrides: TunableOverrides = {},
) {
  const result = planEffect(
    {
      target,
      before,
      planName: 'Sprint',
      castScore: untraced(cast, 'Cast score'),
      fit: untraced(fit, 'Plan fit'),
    },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('planEffect on the work rate', () => {
  it('pulls a quarter of the way toward the plan score', () => {
    const result = effect('workRate');
    expect(result.value).toBeCloseTo(53.5);
    expectTraceContains(result, { kind: 'add', label: 'Match plan: Sprint pulls toward 64' });
  });

  it('pulls down toward a lower plan score', () => {
    expect(effect('workRate', { before: 60, cast: 40 }).value).toBeCloseTo(55);
  });

  it('caps the swing in both directions', () => {
    expect(effect('workRate', { before: 20, cast: 90 }).value).toBe(28);
    expect(effect('workRate', { before: 90, cast: 20 }).value).toBe(82);
  });

  it('keeps the plan score between 0 and 100', () => {
    const full = { 'match.plan.pull': 1, 'match.plan.maxSwing': 30 };
    expect(effect('workRate', { before: 90, cast: 90, fit: 1.5 }, full).value).toBe(100);
  });

  it('changes nothing with pull 0 or maxSwing 0', () => {
    for (const overrides of [{ 'match.plan.pull': 0 }, { 'match.plan.maxSwing': 0 }]) {
      expect(effect('workRate', { cast: 90 }, overrides).value).toBe(50);
      expect(effect('workRate', { cast: 10 }, overrides).value).toBe(50);
    }
  });
});

describe('planEffect on the crowd', () => {
  it('lifts the crowd from the good threshold', () => {
    const result = effect('crowd', { fit: 0.95 });
    expect(result.value).toBe(52);
    expectTraceContains(result, { kind: 'add', label: PLAN_LANDED_LABEL });
  });

  it('leaves the crowd alone between the thresholds', () => {
    for (const fit of [0.75, 0.949]) {
      const result = effect('crowd', { fit });
      expect(result.value).toBe(50);
      expectTraceContains(result, { kind: 'note', label: PLAN_NO_CROWD_CHANGE_NOTE });
    }
  });

  it('costs the crowd below the poor threshold', () => {
    const result = effect('crowd', { fit: 0.749 });
    expect(result.value).toBe(48);
    expectTraceContains(result, { kind: 'subtract', label: PLAN_UNSUITED_LABEL });
  });

  it('follows the bonus and penalty tunables', () => {
    expect(effect('crowd', { fit: 1 }, { 'match.plan.goodFitCrowdBonus': 0 }).value).toBe(50);
    expect(effect('crowd', { fit: 0.5 }, { 'match.plan.poorFitCrowdPenalty': 10 }).value).toBe(40);
  });
});
