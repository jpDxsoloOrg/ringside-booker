// Style fit formula (MTCH7-03). Design: docs/design/match-options.md#style-fit
import { describe, expect, it } from 'vitest';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import { styleFit, type StyleFitInputs, type StyleFitWorker } from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

const BRAWLER: StyleFitWorker = { name: 'Ash', style: 'brawler', fit: 'favoured' };
const TECHNICIAN: StyleFitWorker = { name: 'Birch', style: 'technician', fit: 'disfavoured' };
const STRIKER: StyleFitWorker = { name: 'Cedar', style: 'striker', fit: 'neutral' };

function fit(inputs: Partial<StyleFitInputs>, overrides: TunableOverrides = {}) {
  const result = styleFit(
    { stipulationName: 'Hardcore', share: 1, workers: [BRAWLER, TECHNICIAN], ...inputs },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('styleFit', () => {
  it('averages the bonus over everyone and never takes points off', () => {
    const result = fit({});
    expect(result.value).toBe(1);
    expectTraceContains(result, { kind: 'add', label: 'Ash, a brawler, suits Hardcore +2' });
    expectTraceContains(result, {
      kind: 'note',
      label: 'Birch, a technician, gets no style bonus here',
    });
    expect(JSON.stringify(result.trace)).toContain('averaged over everyone in the match');
  });

  it('gives 0 when no style suits, and no line for a neutral style', () => {
    const result = fit({ workers: [TECHNICIAN, STRIKER] });
    expect(result.value).toBe(0);
    expect(JSON.stringify(result.trace)).not.toContain('Cedar');
  });

  it('scales by the stipulation share', () => {
    expect(fit({ share: 0.5 }).value).toBe(0.5);
    expect(fit({ share: 0 }).value).toBe(0);
  });

  it('follows the tunables to their limits (0 means 0)', () => {
    expect(fit({}, { 'match.stipulation.styleFitBonus': 0 }).value).toBe(0);
    expect(fit({}, { 'match.stipulation.styleFitBonus': 10 }).value).toBe(5);
    expect(fit({}, { 'match.stipulation.effectScale': 0 }).value).toBe(0);
    expect(fit({}, { 'match.stipulation.effectScale': 3 }).value).toBe(3);
  });

  it('gives 0 with nobody in the match', () => {
    expect(fit({ workers: [] }).value).toBe(0);
  });
});
