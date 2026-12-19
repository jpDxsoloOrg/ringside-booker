// Stipulation effect formula (MTCH7-03). Design: docs/design/match-options.md#stipulation-effect
import { describe, expect, it } from 'vitest';
import { parseContentKey } from '../../../src/core/content-key';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  isMissingExpectedNotes,
  stipulationEffect,
  type StipulationEffectEntry,
  type StipulationEffectInputs,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceReplays } from '../../support/trace';

function effect(inputs: Partial<StipulationEffectInputs>, overrides: TunableOverrides = {}) {
  const result = stipulationEffect(
    {
      target: 'crowd',
      before: 50,
      promotionStyle: 'mainstream',
      entries: [],
      missingNotes: [],
      belowPush: [],
      ...inputs,
    },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

const HARDCORE: StipulationEffectEntry = {
  name: 'Hardcore',
  factor: 1.06,
  add: 0,
  styleFit: 1,
  main: true,
};

const CAGE: StipulationEffectEntry = {
  name: 'Steel Cage',
  factor: 1.05,
  add: 1,
  styleFit: 1,
  main: false,
};

const LADDER_MISSING = { name: 'Ladder', expected: ['Major Spot', 'Stunt'] };

const BIG_NAMES = {
  name: 'Elimination Cage',
  minPush: 'upperCard',
  workerNames: ['Ash', 'Birch'],
} as const;

function labels(result: ReturnType<typeof effect>): string[] {
  return (result.trace.children ?? []).map((node) => node.label);
}

describe('stipulationEffect', () => {
  it('leaves the value unchanged with no lines when there are no stipulations', () => {
    const result = effect({});
    expect(result.value).toBe(50);
    expect(labels(result)).toEqual(['Crowd before']);
  });

  it('scales the distance from neutral by the promotion fit', () => {
    const result = effect({
      promotionStyle: 'entertainment',
      entries: [{ ...HARDCORE, styleFit: 0.8 }],
    });
    expect(result.value).toBeCloseTo(50 * (1 + 0.06 * 0.8), 10);
    expect(labels(result)).toContain('Stipulation: Hardcore');
    const factorSteps = result.trace.children?.[1]?.children?.[0]?.children ?? [];
    expect(factorSteps.map((node) => node.label)).toContain(
      'Suits an entertainment promotion ×0.8',
    );
    expect(factorSteps[0]?.label).toBe('Catalog: Hardcore');
  });

  it('shows no promotion line at a fit of 1', () => {
    const result = effect({ entries: [HARDCORE] });
    expect(JSON.stringify(result.trace)).not.toContain('Suits ');
    expect(JSON.stringify(result.trace)).not.toContain('Second stipulation counts');
  });

  it('adds the catalog points and counts a second stipulation by its share', () => {
    const result = effect({ entries: [HARDCORE, CAGE] });
    expect(result.value).toBeCloseTo(50 * 1.06 * (1 + 0.05 * 0.5) + 1 * 0.5, 10);
    expect(JSON.stringify(result.trace)).toContain('Second stipulation counts ×0.5');
  });

  it('gives a second stipulation no effect at share 0 and full effect at share 1', () => {
    const overrides = { 'match.stipulation.secondaryShare': 0 };
    expect(effect({ entries: [HARDCORE, CAGE] }, overrides).value).toBeCloseTo(53, 10);
    const full = effect({ entries: [HARDCORE, CAGE] }, { 'match.stipulation.secondaryShare': 1 });
    expect(full.value).toBeCloseTo(53 * 1.05 + 1, 10);
  });

  it('changes nothing at effect scale 0 and triples the effect at 3', () => {
    const entries = [{ ...CAGE, main: true }];
    expect(effect({ entries }, { 'match.stipulation.effectScale': 0 }).value).toBe(50);
    expect(effect({ entries }, { 'match.stipulation.effectScale': 3 }).value).toBeCloseTo(
      50 * 1.15 + 3,
      10,
    );
  });

  it('takes the penalties off the crowd only', () => {
    const inputs = { missingNotes: [LADDER_MISSING], belowPush: [BIG_NAMES] };
    const crowd = effect(inputs);
    expect(crowd.value).toBe(50 - 4 - 2 * 2);
    expect(labels(crowd)).toEqual([
      'Crowd before',
      'Ladder match with no major spot or stunt',
      'Elimination Cage expects bigger names: 2 workers below upper card',
    ]);
    const workRate = effect({ ...inputs, target: 'workRate' });
    expect(workRate.value).toBe(50);
    expect(labels(workRate)).toEqual(['Work rate before']);
  });

  it('follows the penalty tunables to their limits', () => {
    const inputs = { missingNotes: [LADDER_MISSING], belowPush: [BIG_NAMES] };
    const off = {
      'match.stipulation.missingNotePenalty': 0,
      'match.stipulation.belowPushPenalty': 0,
    };
    expect(effect(inputs, off).value).toBe(50);
    const most = {
      'match.stipulation.missingNotePenalty': 20,
      'match.stipulation.belowPushPenalty': 10,
    };
    expect(effect(inputs, most).value).toBe(50 - 20 - 20);
  });

  it('counts notes as missing only when none of the expected ones is present', () => {
    const expected = ['note.major-spot', 'note.stunt'].map(parseContentKey);
    expect(isMissingExpectedNotes(expected, [])).toBe(true);
    expect(isMissingExpectedNotes(expected, [parseContentKey('note.keep-it-safe')])).toBe(true);
    expect(isMissingExpectedNotes(expected, [parseContentKey('note.stunt')])).toBe(false);
    expect(isMissingExpectedNotes([], [])).toBe(false);
  });
});
