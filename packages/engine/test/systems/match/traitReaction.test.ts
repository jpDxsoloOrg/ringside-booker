// Trait reaction formula (MTCH7-03). Design: docs/design/match-options.md#trait-reactions
import { describe, expect, it } from 'vitest';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  traitReaction,
  type TraitReactionInputs,
  type TraitReactionWorker,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

const LOVER: TraitReactionWorker = { name: 'Ash', traitKey: 'lovesHardcore', reaction: 'loves' };
const REFUSER: TraitReactionWorker = {
  name: 'Birch',
  traitKey: 'refusesHardcore',
  reaction: 'refuses',
};

function react(inputs: Partial<TraitReactionInputs>, overrides: TunableOverrides = {}) {
  const result = traitReaction(
    { sourceName: 'Hardcore', workers: [], competitorCount: 2, ...inputs },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('traitReaction', () => {
  it('averages a refusal of −6 over 2 competitors and names the worker', () => {
    const result = react({ workers: [REFUSER] });
    expect(result.value).toBe(-3);
    expectTraceContains(result, { kind: 'subtract', label: 'Birch refuses hardcore −6' });
  });

  it('averages a love of +2 over 2 competitors', () => {
    const result = react({ workers: [LOVER] });
    expect(result.value).toBe(1);
    expectTraceContains(result, { kind: 'add', label: 'Ash loves hardcore +2' });
  });

  it('nets loves against refusals', () => {
    expect(react({ workers: [LOVER, REFUSER] }).value).toBe(-2);
  });

  it('follows the tunables to their limits (0 means 0)', () => {
    const workers = [LOVER, REFUSER];
    const off = { 'match.traitReaction.loves': 0, 'match.traitReaction.refuses': 0 };
    expect(react({ workers }, off).value).toBe(0);
    const most = { 'match.traitReaction.loves': 10, 'match.traitReaction.refuses': 20 };
    expect(react({ workers }, most).value).toBe(-5);
  });

  it('gives 0 when nobody reacts', () => {
    const result = react({});
    expect(result.value).toBe(0);
    expect(result.trace.children).toHaveLength(1);
  });
});
