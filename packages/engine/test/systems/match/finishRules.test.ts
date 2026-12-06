// Finish rules from stipulations (MTCH7-03). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { parseContentKey } from '../../../src/core/content-key';
import { finishRulesOf } from '../../../src/systems/match';

describe('finishRulesOf', () => {
  it('is empty with no stipulations', () => {
    const rules = finishRulesOf([]);
    expect(rules.denyCategories.size).toBe(0);
    expect(rules.requireMethodKeys.size).toBe(0);
    expect(rules.reasons.size).toBe(0);
  });

  it('combines the stipulations and keeps the first reason', () => {
    const rules = finishRulesOf([
      {
        name: 'Steel Cage',
        finishRules: { denyCategories: ['countOut'], requireMethodKeys: [] },
      },
      {
        name: 'Submission Match',
        finishRules: {
          denyCategories: ['countOut', 'disqualification'],
          requireMethodKeys: [parseContentKey('method.submission')],
        },
      },
    ]);
    expect([...rules.denyCategories]).toEqual(['countOut', 'disqualification']);
    expect([...rules.requireMethodKeys]).toEqual(['method.submission']);
    expect(rules.reasons.get('countOut')).toBe('Not allowed in a Steel Cage');
    expect(rules.reasons.get('disqualification')).toBe('Not allowed in a Submission Match');
    expect(rules.reasons.get('method.submission')).toBe('Required in a Submission Match');
  });
});
