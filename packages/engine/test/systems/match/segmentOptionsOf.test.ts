// segmentOptionsOf (MTCH7-02): the one reader of a match's options.
// Design: docs/design/match-options.md#where-options-live
import { describe, expect, it } from 'vitest';
import { parseContentKey, type ContentKey } from '../../../src/core/content-key';
import { startCalc } from '../../../src/core/trace';
import { NEUTRAL_RATING_POLICY } from '../../../src/systems/match/rating/policy';
import {
  segmentOptionsOf,
  type OptionCatalogs,
  type OptionEntry,
  type SegmentOptionsInput,
} from '../../../src/systems/match/options/segmentOptions';
import {
  SIMPLE_INPUTS_OPTIONS_NOTE,
  simpleInputsNote,
} from '../../../src/systems/match/options/policyLine';
import { personId } from '../../support/show-world';

const key = (value: string): ContentKey => parseContentKey(value);
const entry = (value: string): OptionEntry => ({ key: key(value), name: value });
const mapOf = (...values: string[]): ReadonlyMap<ContentKey, OptionEntry> =>
  new Map(values.map((value) => [key(value), entry(value)]));

const CATALOGS: OptionCatalogs = {
  stipulations: mapOf('stipulation.cage', 'stipulation.ladder'),
  notes: mapOf('note.big-spot', 'note.rest-hold', 'note.blood'),
  plans: mapOf('plan.slow-burn'),
};

const FULL: SegmentOptionsInput = {
  stipulationKeys: [key('stipulation.ladder'), key('stipulation.cage')],
  noteKeys: [key('note.rest-hold'), key('note.big-spot')],
  spotPersonIds: [personId(2)],
  planKey: key('plan.slow-burn'),
};

const SIMPLE = { ...NEUTRAL_RATING_POLICY, simpleInputs: true };

describe('segmentOptionsOf', () => {
  it("keeps the segment's order, so the first stipulation is the main one", () => {
    const options = segmentOptionsOf(FULL, CATALOGS, NEUTRAL_RATING_POLICY);
    expect(options.stipulations.map((item) => item.key)).toEqual(FULL.stipulationKeys);
    expect(options.notes.map((item) => item.key)).toEqual(FULL.noteKeys);
    expect(options.plan?.key).toBe(key('plan.slow-burn'));
    expect(options.spotPersonIds).toEqual([personId(2)]);
    expect(options.dropped).toEqual({ notes: false, plan: false });
    expect(options.unknownKeys).toEqual([]);
  });

  it('skips unknown keys and reports them without throwing', () => {
    const options = segmentOptionsOf(
      {
        ...FULL,
        stipulationKeys: [key('stipulation.gone'), key('stipulation.cage')],
        noteKeys: [key('note.big-spot'), key('note.removed')],
        planKey: key('plan.removed'),
      },
      CATALOGS,
      NEUTRAL_RATING_POLICY,
    );
    expect(options.stipulations.map((item) => item.key)).toEqual([key('stipulation.cage')]);
    expect(options.notes.map((item) => item.key)).toEqual([key('note.big-spot')]);
    expect(options.plan).toBeNull();
    expect(options.unknownKeys).toEqual([
      key('stipulation.gone'),
      key('note.removed'),
      key('plan.removed'),
    ]);
  });

  it('treats a missing catalog as an empty one', () => {
    const options = segmentOptionsOf(FULL, {}, NEUTRAL_RATING_POLICY);
    expect(options.stipulations).toEqual([]);
    expect(options.unknownKeys).toHaveLength(5);
  });

  it('drops notes and plan under simple inputs but keeps stipulations', () => {
    const options = segmentOptionsOf(FULL, CATALOGS, SIMPLE);
    expect(options.notes).toEqual([]);
    expect(options.plan).toBeNull();
    expect(options.dropped).toEqual({ notes: true, plan: true });
    expect(options.stipulations.map((item) => item.key)).toEqual(FULL.stipulationKeys);
  });

  it('marks nothing dropped when simple inputs meets a match with no notes or plan', () => {
    const options = segmentOptionsOf(
      { ...FULL, noteKeys: [], spotPersonIds: [], planKey: null },
      CATALOGS,
      SIMPLE,
    );
    expect(options.dropped).toEqual({ notes: false, plan: false });
  });
});

describe('simpleInputsNote', () => {
  const notesIn = (calc: ReturnType<typeof startCalc>) =>
    (calc.done().trace.children ?? [])
      .filter((node) => node.kind === 'note')
      .map((node) => node.label);

  it('adds the policy line exactly once per stage trace', () => {
    const dropped = segmentOptionsOf(FULL, CATALOGS, SIMPLE).dropped;
    const calc = startCalc('Crowd', 50);
    expect(simpleInputsNote(calc, dropped)).toBe(true);
    expect(simpleInputsNote(calc, dropped)).toBe(false);
    expect(notesIn(calc)).toEqual([SIMPLE_INPUTS_OPTIONS_NOTE]);
  });

  it('adds nothing when nothing was dropped', () => {
    const calc = startCalc('Crowd', 50);
    expect(simpleInputsNote(calc, { notes: false, plan: false })).toBe(false);
    expect(notesIn(calc)).toEqual([]);
  });
});
