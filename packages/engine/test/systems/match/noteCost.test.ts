// Note cost formula (MTCH7-04). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { fromWhole } from '../../../src/core/money';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  NOTE_COST_DOC_REF,
  NO_PRODUCTION_COST_NOTE,
  noteCost,
  type NoteCostInputs,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

const MAJOR_SPOT: NoteCostInputs = {
  noteName: 'Major Spot',
  baseCostCents: fromWhole(12_000),
  importance: 'regular',
};

function cost(inputs: Partial<NoteCostInputs> = {}, overrides: TunableOverrides = {}) {
  const result = noteCost(
    { ...MAJOR_SPOT, ...inputs },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('noteCost', () => {
  it('costs a major spot 12,000 at a regular show', () => {
    const result = cost();
    expect(result.value).toBe(fromWhole(12_000));
    expect(result.trace.unit).toBe('money');
    expect(result.trace.docRef).toBe(NOTE_COST_DOC_REF);
    expectTraceContains(result, { kind: 'tunable' });
  });

  it('costs a major spot 30,000 at a flagship show', () => {
    expect(cost({ importance: 'flagship' }).value).toBe(fromWhole(30_000));
  });

  it('uses the factor of each show size', () => {
    expect(cost({ importance: 'house' }).value).toBe(fromWhole(3_000));
    expect(cost({ importance: 'minor' }).value).toBe(fromWhole(6_000));
    expect(cost({ importance: 'major' }).value).toBe(fromWhole(21_000));
  });

  it('rounds to whole currency units', () => {
    expect(cost({ baseCostCents: fromWhole(10), importance: 'house' }).value).toBe(fromWhole(3));
  });

  it('costs 0 at cost scale 0 and says there is no cost', () => {
    const result = cost({}, { 'match.notes.costScale': 0 });
    expect(result.value).toBe(0);
    expectTraceContains(result, { kind: 'note', label: NO_PRODUCTION_COST_NOTE });
  });

  it('costs 0 for a note with no base cost', () => {
    const result = cost({ noteName: 'Let It Get Chaotic', baseCostCents: fromWhole(0) });
    expect(result.value).toBe(0);
    expectTraceContains(result, { kind: 'note', label: NO_PRODUCTION_COST_NOTE });
  });
});
