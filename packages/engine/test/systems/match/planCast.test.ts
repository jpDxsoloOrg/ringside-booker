// Plan cast score (MTCH7-05). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import {
  NO_PLAN_CAST_NOTE,
  planCastScore,
  type PlanCastInputs,
  type PlanCastWorker,
} from '../../../src/systems/match';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

function worker(name: string, fields: Partial<PlanCastWorker['attributes']> = {}): PlanCastWorker {
  return {
    name,
    attributes: {
      ringwork: 50,
      psychology: 50,
      stamina: 50,
      safety: 50,
      athleticism: 50,
      charisma: 50,
      presence: 50,
      ...fields,
    },
  };
}

function score(weights: PlanCastInputs['weights'], workers: readonly PlanCastWorker[]) {
  const result = planCastScore({ planName: 'Sprint', weights, workers });
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('planCastScore', () => {
  it('weighs each worker, then takes the mean', () => {
    const result = score({ athleticism: 3, stamina: 1 }, [
      worker('Nova', { athleticism: 80, stamina: 60 }),
      worker('Rex', { athleticism: 40, stamina: 80 }),
    ]);
    // Nova (80×3 + 60) / 4 = 75, Rex (40×3 + 80) / 4 = 50
    expect(result.value).toBe(62.5);
    expectTraceContains(result, { kind: 'add', label: 'Nova' });
    expectTraceContains(result, { kind: 'add', label: 'Rex' });
  });

  it('ignores stats with no weight', () => {
    const result = score({ charisma: 2, ringwork: 0 }, [
      worker('Nova', { charisma: 70, ringwork: 10 }),
    ]);
    expect(result.value).toBe(70);
  });

  it('is 0 with nobody competing', () => {
    const result = score({ charisma: 1 }, []);
    expect(result.value).toBe(0);
    expectTraceContains(result, { kind: 'note', label: NO_PLAN_CAST_NOTE });
  });
});
