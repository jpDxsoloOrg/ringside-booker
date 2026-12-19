// Note effect formula (MTCH7-04). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  NOTE_BLEND_LABEL,
  NOTE_LONG_SLOT_LABEL,
  NO_PYRO_NOTE,
  noteEffect,
  pyroCapNote,
  type NoteEffectInputs,
  type NoteEffectNote,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';

function note(name: string, fields: Partial<NoteEffectNote> = {}): NoteEffectNote {
  return {
    name,
    add: 0,
    factor: 1,
    blendTowardCrowd: 0,
    longSlotPenalty: 0,
    pyroCapped: false,
    ...fields,
  };
}

function effect(inputs: Partial<NoteEffectInputs>, overrides: TunableOverrides = {}) {
  const result = noteEffect(
    {
      target: 'crowd',
      before: 50,
      crowdBefore: 50,
      durationClass: 'standard',
      pyroLevel: 6,
      notes: [],
      ...inputs,
    },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

const EFFECTS = note('Special Effects', { add: 4, pyroCapped: true });
const CHAOTIC = note('Let It Get Chaotic', { blendTowardCrowd: 0.4, longSlotPenalty: 5 });

describe('noteEffect', () => {
  it('gives a major spot +3 crowd and +2 work rate at scale 1', () => {
    const crowd = effect({ notes: [note('Major Spot', { add: 3 })] });
    expect(crowd.value).toBe(53);
    expectTraceContains(crowd, { kind: 'add', label: 'Production note: Major Spot' });

    const workRate = effect({ target: 'workRate', notes: [note('Major Spot', { add: 2 })] });
    expect(workRate.value).toBe(52);
    expectTraceContains(workRate, { kind: 'add', label: 'Production note: Major Spot' });
  });

  it('applies a work rate factor, scaled toward neutral', () => {
    const notes = [note('Keep It Safe', { factor: 0.9 })];
    expect(effect({ target: 'workRate', notes }).value).toBeCloseTo(45);
    expect(
      effect({ target: 'workRate', notes }, { 'match.notes.effectScale': 2 }).value,
    ).toBeCloseTo(40);
    // The crowd has no factor.
    expect(effect({ notes }).value).toBe(50);
  });

  it('changes nothing at scale 0', () => {
    const notes = [{ ...CHAOTIC, add: 3, factor: 0.9 }, EFFECTS];
    for (const target of ['workRate', 'crowd'] as const) {
      const result = effect(
        { target, crowdBefore: 80, durationClass: 'long', notes },
        { 'match.notes.effectScale': 0 },
      );
      expect(result.value).toBe(50);
    }
  });

  it('pulls a chaotic work rate toward a higher crowd', () => {
    const result = effect({ target: 'workRate', crowdBefore: 70, notes: [CHAOTIC] });
    expect(result.value).toBeCloseTo(58);
    expectTraceContains(result, { kind: 'add', label: NOTE_BLEND_LABEL });
  });

  it('never pulls the work rate past the crowd, even at effect scale 3', () => {
    // 0.4 × 3 = 1.2 is capped at 1: the work rate meets the crowd and stops there.
    const result = effect(
      { target: 'workRate', crowdBefore: 70, notes: [CHAOTIC] },
      { 'match.notes.effectScale': 3 },
    );
    expect(result.value).toBeCloseTo(70);
    expectTraceContains(result, { kind: 'add', label: NOTE_BLEND_LABEL });
  });

  it('does not pull the work rate when the crowd is no higher', () => {
    for (const crowdBefore of [30, 50]) {
      expect(effect({ target: 'workRate', crowdBefore, notes: [CHAOTIC] }).value).toBe(50);
    }
  });

  it('takes the long slot penalty in a long slot only', () => {
    for (const target of ['workRate', 'crowd'] as const) {
      const long = effect({ target, durationClass: 'long', notes: [CHAOTIC] });
      expect(long.value).toBe(45);
      expectTraceContains(long, { kind: 'subtract', label: NOTE_LONG_SLOT_LABEL });
      expect(effect({ target, durationClass: 'standard', notes: [CHAOTIC] }).value).toBe(50);
    }
  });

  it('gives half the effects at pyro 3 of 6', () => {
    const result = effect({ pyroLevel: 3, notes: [EFFECTS] });
    expect(result.value).toBe(52);
    expectTraceContains(result, { kind: 'note', label: pyroCapNote(3, 6) });
  });

  it('gives nothing at pyro 0 and says why', () => {
    const result = effect({ pyroLevel: 0, notes: [EFFECTS] });
    expect(result.value).toBe(50);
    expectTraceContains(result, { kind: 'note', label: NO_PYRO_NOTE });
  });

  it('never gives more than full effects at pyro 10', () => {
    expect(effect({ pyroLevel: 10, notes: [EFFECTS] }).value).toBe(54);
  });

  it('follows the full-pyro level at both ends of its range', () => {
    const one = { 'match.notes.effectsFullPyro': 1 };
    expect(effect({ pyroLevel: 1, notes: [EFFECTS] }, one).value).toBe(54);
    expect(effect({ pyroLevel: 0, notes: [EFFECTS] }, one).value).toBe(50);

    const ten = { 'match.notes.effectsFullPyro': 10 };
    expect(effect({ pyroLevel: 10, notes: [EFFECTS] }, ten).value).toBe(54);
    expect(effect({ pyroLevel: 5, notes: [EFFECTS] }, ten).value).toBe(52);
  });

  it('does not cap a note that is not pyro capped', () => {
    expect(effect({ pyroLevel: 0, notes: [note('Stunt', { add: 4 })] }).value).toBe(54);
  });

  it('applies notes in segment order, each on the value before it', () => {
    const spot = note('Major Spot', { add: 10 });
    const safe = note('Keep It Safe', { factor: 0.5 });
    expect(effect({ target: 'workRate', notes: [spot, safe] }).value).toBe(30);
    expect(effect({ target: 'workRate', notes: [safe, spot] }).value).toBe(35);
  });
});
