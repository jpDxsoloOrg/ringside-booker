// Production note risk contributions (MTCH7-04). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { NEUTRAL_RISK } from '../../../src/model/option-catalogs/parts';
import { noteRiskContributions, type NoteRiskSource } from '../../../src/systems/match';
import { personId } from '../../support/show-world';

function note(name: string, fields: Partial<NoteRiskSource> = {}): NoteRiskSource {
  return { name, risk: NEUTRAL_RISK, spotRisk: NEUTRAL_RISK, keepItSafe: false, ...fields };
}

const MAJOR_SPOT = note('Major Spot', { spotRisk: { injury: 2, fatigue: 1.6, wear: 1.5 } });

describe('noteRiskContributions', () => {
  it('puts a major spot on the chosen worker only', () => {
    expect(noteRiskContributions([MAJOR_SPOT], [personId(1)])).toEqual([
      {
        source: 'Major Spot (spot workers)',
        personIds: [personId(1)],
        injuryMultiplier: 2,
        fatigueMultiplier: 1.6,
        wearMultiplier: 1.5,
      },
    ]);
  });

  it('adds no spot risk when nobody is chosen', () => {
    expect(noteRiskContributions([MAJOR_SPOT], [])).toEqual([]);
  });

  it('puts a match-wide risk on every competitor', () => {
    const chaotic = note('Let It Get Chaotic', { risk: { injury: 1.2, fatigue: 1, wear: 1 } });
    expect(noteRiskContributions([chaotic], [personId(1)])).toEqual([
      {
        source: 'Production note: Let It Get Chaotic',
        personIds: null,
        injuryMultiplier: 1.2,
        fatigueMultiplier: 1,
        wearMultiplier: 1,
      },
    ]);
  });

  it('only switches keep it safe on, with no multipliers', () => {
    const safe = note('Keep It Safe', {
      keepItSafe: true,
      risk: { injury: 0.5, fatigue: 0.9, wear: 0.9 },
    });
    expect(noteRiskContributions([safe], [])).toStrictEqual([
      { source: 'Production note: Keep It Safe', personIds: null, keepItSafe: true },
    ]);
  });

  it('adds nothing for a note with no risk', () => {
    expect(noteRiskContributions([note('Elaborate Entrance')], [])).toEqual([]);
  });
});
