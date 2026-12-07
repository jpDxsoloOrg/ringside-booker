// Option risk factor formula (MTCH7-05). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { findTraceNodes } from '../../../src/core/trace';
import { optionRiskFactor, type OptionRiskFactorContribution } from '../../../src/systems/match';
import { expectSerialisable, expectTraceReplays } from '../../support/trace';

function risk(contributions: readonly OptionRiskFactorContribution[]) {
  const result = optionRiskFactor({ kind: 'injury', personName: 'Nova', contributions });
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('optionRiskFactor', () => {
  it('multiplies the contributions, one line per source', () => {
    const result = risk([
      { source: 'Stipulation: Hardcore Rules', multiplier: 1.5 },
      { source: 'Major spot: Major Spot', multiplier: 2 },
    ]);
    expect(result.value).toBe(3);
    expect(findTraceNodes(result.trace, 'multiply').map((node) => node.label)).toEqual([
      'Stipulation: Hardcore Rules',
      'Major spot: Major Spot',
    ]);
  });

  it('is 1 with no contributions', () => {
    expect(risk([]).value).toBe(1);
  });
});
