// What a match's production notes would cost (MTCH7-04). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { parseContentKey } from '../../../src/core/content-key';
import { fromWhole } from '../../../src/core/money';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  NOTE_COSTS_CHARGED,
  NOTE_COST_DOC_REF,
  noteCostsOf,
  type NoteCostSource,
} from '../../../src/systems/match';
import { segmentOptionsOf } from '../../../src/systems/match/options/segmentOptions';
import { createEngineTunables } from '../../../src/systems/tunables';
import { expectSerialisable, expectTraceReplays } from '../../support/trace';

function note(key: string, name: string, baseCost: number): NoteCostSource {
  return { key: parseContentKey(key), name, baseCost };
}

// Base costs as the tiny world's catalog has them, in whole units.
const MAJOR_SPOT = note('note.major-spot', 'Major Spot', 12_000);
const ENTRANCE = note('note.entrance', 'Elaborate Entrance', 6_000);
const CHAOTIC = note('note.chaotic', 'Let It Get Chaotic', 0);

function costs(
  notes: readonly NoteCostSource[],
  importance: 'regular' | 'flagship' = 'regular',
  overrides: TunableOverrides = {},
) {
  const rows = noteCostsOf({ notes }, importance, createEngineTunables(overrides));
  for (const row of rows) {
    const traced = { value: row.amount, trace: row.trace };
    expectTraceReplays(traced);
    expectSerialisable(traced);
  }
  return rows;
}

describe('noteCostsOf', () => {
  it('costs a major spot 12,000 at a regular show', () => {
    const [row] = costs([MAJOR_SPOT]);
    expect(row).toMatchObject({
      noteKey: MAJOR_SPOT.key,
      name: 'Major Spot',
      amount: fromWhole(12_000),
    });
    expect(row?.trace.unit).toBe('money');
    expect(row?.trace.docRef).toBe(NOTE_COST_DOC_REF);
  });

  it('costs a major spot 30,000 at a flagship show', () => {
    expect(costs([MAJOR_SPOT], 'flagship')[0]?.amount).toBe(fromWhole(30_000));
  });

  it('gives no rows at cost scale 0', () => {
    expect(costs([MAJOR_SPOT, ENTRANCE], 'regular', { 'match.notes.costScale': 0 })).toEqual([]);
  });

  it('leaves out notes that cost nothing', () => {
    expect(costs([CHAOTIC, MAJOR_SPOT]).map((row) => row.name)).toEqual(['Major Spot']);
  });

  it('keeps segment order', () => {
    expect(costs([ENTRANCE, MAJOR_SPOT]).map((row) => row.name)).toEqual([
      'Elaborate Entrance',
      'Major Spot',
    ]);
    expect(costs([MAJOR_SPOT, ENTRANCE]).map((row) => row.name)).toEqual([
      'Major Spot',
      'Elaborate Entrance',
    ]);
  });

  it('gives no rows when the rival shortcut dropped the notes', () => {
    const catalog = new Map([MAJOR_SPOT, ENTRANCE].map((entry) => [entry.key, entry]));
    const input = {
      stipulationKeys: [],
      noteKeys: [MAJOR_SPOT.key, ENTRANCE.key],
      spotPersonIds: [],
      planKey: null,
    };
    const notesUnder = (simpleInputs: boolean) =>
      segmentOptionsOf(input, { notes: catalog }, { simpleInputs }).notes.flatMap(
        (entry) => catalog.get(entry.key) ?? [],
      );

    expect(costs(notesUnder(false))).toHaveLength(2);
    const dropped = segmentOptionsOf(input, { notes: catalog }, { simpleInputs: true });
    expect(dropped.dropped.notes).toBe(true);
    expect(costs(notesUnder(true))).toEqual([]);
  });

  it('charges nothing yet', () => {
    expect(NOTE_COSTS_CHARGED).toBe(false);
  });
});
