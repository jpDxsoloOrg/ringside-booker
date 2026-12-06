// Plan fit formula (MTCH7-05). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { findTraceNodes, untraced } from '../../../src/core/trace';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  PLAN_STYLE_FLOOR_LABEL,
  planFit,
  planFitBand,
  type PlanFitInputs,
  type PlanFitRequirement,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

function requirement(label: string, met: boolean, factor: number): PlanFitRequirement {
  return { label, met, factor: untraced(factor, label) };
}

function fit(inputs: Partial<PlanFitInputs> = {}) {
  const result = planFit({
    planName: 'Sprint',
    requirements: [],
    durationClass: 'standard',
    bestClasses: ['short', 'standard'],
    poorFactor: 0.7,
    poorLabel: 'poor fit for a long slot',
    promotionStyle: 'entertainment',
    styleFit: untraced(1, 'Promotion style fit'),
    reuse: untraced(1, 'Reuse'),
    ...inputs,
  });
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

function multiplyLabels(result: ReturnType<typeof fit>) {
  return findTraceNodes(result.trace, 'multiply').map((node) => node.label);
}

describe('planFit', () => {
  it('is 1 when nothing changes it', () => {
    const result = fit();
    expect(result.value).toBe(1);
    expect(multiplyLabels(result)).toEqual(['Repeating the plan']);
  });

  it('multiplies every requirement and names the misses only', () => {
    const result = fit({
      requirements: [
        requirement('Two steps apart on the card', false, 0.7),
        requirement('At least 8 years apart in age', false, 0.8),
        requirement('History between them', true, 1),
      ],
    });
    expect(result.value).toBeCloseTo(0.56);
    expect(multiplyLabels(result)).toEqual([
      'Missed: Two steps apart on the card',
      'Missed: At least 8 years apart in age',
      'Repeating the plan',
    ]);
  });

  it('adds the bonus of a met style requirement', () => {
    const result = fit({ requirements: [requirement('Technicians in the ring', true, 1.1)] });
    expect(result.value).toBeCloseTo(1.1);
    expectTraceContains(result, { kind: 'multiply', label: 'Technicians in the ring' });
  });

  it('takes the poor factor in a slot that is not one of the best, with the catalog label', () => {
    const result = fit({ durationClass: 'long' });
    expect(result.value).toBeCloseTo(0.7);
    expectTraceContains(result, { kind: 'multiply', label: 'Sprint: poor fit for a long slot' });
  });

  it('rewards a promotion style that suits the plan', () => {
    const result = fit({ styleFit: untraced(1.2, 'Promotion style fit') });
    expect(result.value).toBeCloseTo(1.2);
    expectTraceContains(result, {
      kind: 'multiply',
      label: 'Plays well in an entertainment promotion ×1.2',
    });
  });

  it('never takes anything away for style', () => {
    for (const style of [0.8, 0]) {
      const result = fit({ styleFit: untraced(style, 'Promotion style fit') });
      expect(result.value).toBe(1);
      expectTraceContains(result, { kind: 'max', label: PLAN_STYLE_FLOOR_LABEL });
    }
  });

  it('applies reuse last, on top of the rest', () => {
    const result = fit({ durationClass: 'long', reuse: untraced(0.85, 'Reuse') });
    expect(result.value).toBeCloseTo(0.595);
  });
});

describe('planFitBand', () => {
  const band = (value: number, overrides: TunableOverrides = {}) =>
    planFitBand(value, createEngineTunables(overrides));

  it('reads the thresholds at their bounds', () => {
    expect(band(0.95)).toBe('good');
    expect(band(0.949)).toBe('ok');
    expect(band(0.75)).toBe('ok');
    expect(band(0.749)).toBe('poor');
  });

  it('follows the tunables', () => {
    expect(band(0, { 'match.plan.goodFitThreshold': 0 })).toBe('good');
    expect(band(0, { 'match.plan.poorFitThreshold': 0 })).toBe('ok');
  });
});
