// Segment options in the save (MTCH7-02): noteKeys, spotPersonIds and planKey on a match.
// Design: docs/design/match-options.md#where-options-live
import { describe, expect, it } from 'vitest';
import {
  MAX_NOTES_PER_MATCH,
  MAX_SPOT_WORKERS,
  SegmentSchema,
  type MatchSegment,
} from '../../src/model/entities/segment';
import {
  check,
  emptyShowWorld,
  issueCodes,
  key,
  makeInstance,
  makeMatch,
  makeParticipant,
  personId,
} from '../support/show-world';

const NOTE = key('note.big-spot');

function matchWithOptions(options: Partial<MatchSegment['match']>): MatchSegment {
  const base = makeMatch(1);
  return { ...base, match: { ...base.match, ...options } };
}

/** A show with one match between people 1 and 2, plus a ringside manager, person 3. */
function worldWith(options: Partial<MatchSegment['match']>) {
  const world = emptyShowWorld();
  world.tables.eventInstances._put(makeInstance(1));
  world.tables.segments._put(matchWithOptions(options));
  world.tables.participants._put(makeParticipant(1, { personId: personId(1), side: 0 }));
  world.tables.participants._put(makeParticipant(2, { personId: personId(2), side: 1 }));
  world.tables.participants._put(
    makeParticipant(3, { personId: personId(3), side: 0, role: 'ringside' }),
  );
  return world;
}

describe('the segment option fields', () => {
  it('round-trips a match with options through the schema', () => {
    const segment = matchWithOptions({
      noteKeys: [NOTE],
      spotPersonIds: [personId(1)],
      planKey: key('plan.slow-burn'),
    });
    const parsed = SegmentSchema.parse(segment);
    expect(parsed).toEqual(segment);
  });

  it('loads a match written before MTCH7-02 with empty options', () => {
    const oldMatch: Partial<MatchSegment['match']> = { ...makeMatch(1).match };
    delete oldMatch.noteKeys;
    delete oldMatch.spotPersonIds;
    delete oldMatch.planKey;
    const parsed = SegmentSchema.parse({ ...makeMatch(1), match: oldMatch });
    expect(parsed.kind === 'match' && parsed.match).toMatchObject({
      noteKeys: [],
      spotPersonIds: [],
      planKey: null,
    });
  });

  it('refuses duplicate notes and duplicate spot workers', () => {
    expect(SegmentSchema.safeParse(matchWithOptions({ noteKeys: [NOTE, NOTE] })).success).toBe(
      false,
    );
    expect(
      SegmentSchema.safeParse(matchWithOptions({ spotPersonIds: [personId(1), personId(1)] }))
        .success,
    ).toBe(false);
  });

  it('holds at most six notes and four spot workers', () => {
    expect(MAX_NOTES_PER_MATCH).toBe(6);
    expect(MAX_SPOT_WORKERS).toBe(4);
    const notes = (count: number) =>
      Array.from({ length: count }, (_, index) => key(`note.n${String(index)}`));
    const people = (count: number) =>
      Array.from({ length: count }, (_, index) => personId(index + 1));
    expect(SegmentSchema.safeParse(matchWithOptions({ noteKeys: notes(6) })).success).toBe(true);
    expect(SegmentSchema.safeParse(matchWithOptions({ noteKeys: notes(7) })).success).toBe(false);
    expect(SegmentSchema.safeParse(matchWithOptions({ spotPersonIds: people(4) })).success).toBe(
      true,
    );
    expect(SegmentSchema.safeParse(matchWithOptions({ spotPersonIds: people(5) })).success).toBe(
      false,
    );
  });
});

describe('the spotWorkersCompete invariant', () => {
  it('accepts a competitor taking the spot when the match has a note', () => {
    expect(check(worldWith({ noteKeys: [NOTE], spotPersonIds: [personId(1)] })).ok).toBe(true);
  });

  it('reports a spot worker who is only at ringside', () => {
    const report = check(worldWith({ noteKeys: [NOTE], spotPersonIds: [personId(3)] }));
    expect(issueCodes(report)).toEqual(['segments.spotWorkerNotCompeting']);
    expect(report.issues[0]?.path).toBe('match.spotPersonIds[0]');
  });

  it('reports spot workers without any note', () => {
    const report = check(worldWith({ noteKeys: [], spotPersonIds: [personId(1)] }));
    expect(issueCodes(report)).toEqual(['segments.spotWorkersWithoutNote']);
  });

  it('reports a spot worker who is not in the segment at all', () => {
    const report = check(
      worldWith({ noteKeys: [NOTE], spotPersonIds: [personId(2), personId(4)] }),
    );
    expect(issueCodes(report)).toContain('segments.spotWorkerNotCompeting');
  });
});
