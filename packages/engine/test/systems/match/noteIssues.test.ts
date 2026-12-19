// What is wrong with a match's production notes (MTCH7-04). Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { parseContentKey } from '../../../src/core/content-key';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  NO_PYRO_MESSAGE,
  noteIssues,
  type NoteIssueDraft,
  type NoteIssueSource,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { personId } from '../../support/show-world';

function note(key: string, name: string, fields: Partial<NoteIssueSource> = {}): NoteIssueSource {
  return {
    key: parseContentKey(key),
    name,
    spotWorkers: null,
    excludes: [],
    pyroCapped: false,
    ...fields,
  };
}

// As the tiny world's catalog has them.
const MAJOR_SPOT = note('note.major-spot', 'Major Spot', {
  spotWorkers: { min: 1, max: 2 },
  excludes: [parseContentKey('note.keep-it-safe')],
});
const KEEP_IT_SAFE = note('note.keep-it-safe', 'Keep It Safe', {
  excludes: [
    parseContentKey('note.major-spot'),
    parseContentKey('note.stunt'),
    parseContentKey('note.chaotic'),
  ],
});
const EFFECTS = note('note.effects', 'Special Effects', { pyroCapped: true });
const ENTRANCE = note('note.entrance', 'Elaborate Entrance');
const STUNT = note('note.stunt', 'Stunt');

function draft(fields: Partial<NoteIssueDraft> = {}): NoteIssueDraft {
  return {
    sides: [{ personIds: [personId(1)] }, { personIds: [personId(2)] }],
    spotPersonIds: [],
    pyroLevel: 6,
    ...fields,
  };
}

function issues(
  notes: readonly NoteIssueSource[],
  fields: Partial<NoteIssueDraft> = {},
  overrides: TunableOverrides = {},
) {
  return noteIssues(draft(fields), notes, createEngineTunables(overrides));
}

const codes = (found: { code: string }[]) => found.map((issue) => issue.code);

describe('noteIssues', () => {
  it('finds nothing wrong with a well-booked match', () => {
    expect(issues([MAJOR_SPOT, ENTRANCE], { spotPersonIds: [personId(1)] })).toEqual([]);
    expect(issues([])).toEqual([]);
  });

  it('refuses a major spot booked with keep it safe', () => {
    const found = issues([MAJOR_SPOT, KEEP_IT_SAFE], { spotPersonIds: [personId(1)] });
    expect(found).toEqual([
      {
        code: 'note.conflict',
        severity: 'error',
        message: 'Major Spot cannot be booked with Keep It Safe',
      },
    ]);
  });

  it('reports each clashing pair once, whichever side lists the exclusion', () => {
    // Stunt does not list keep it safe here; keep it safe lists the stunt.
    expect(codes(issues([STUNT, KEEP_IT_SAFE]))).toEqual(['note.conflict']);
  });

  it('asks for at least the spot workers a note needs', () => {
    const [issue] = issues([MAJOR_SPOT]);
    expect(issue).toEqual({
      code: 'note.spotWorkersMissing',
      severity: 'error',
      message: 'Major Spot needs at least 1 spot worker; 0 chosen',
    });
  });

  it('refuses more spot workers than a note takes', () => {
    const found = issues([MAJOR_SPOT], {
      sides: [{ personIds: [personId(1), personId(3)] }, { personIds: [personId(2)] }],
      spotPersonIds: [personId(1), personId(2), personId(3)],
    });
    expect(found).toEqual([
      {
        code: 'note.tooManySpotWorkers',
        severity: 'error',
        message: 'Major Spot takes at most 2 spot workers; 3 chosen',
      },
    ]);
  });

  it('accepts the spot worker count at both ends of the range', () => {
    expect(issues([MAJOR_SPOT], { spotPersonIds: [personId(1)] })).toEqual([]);
    expect(issues([MAJOR_SPOT], { spotPersonIds: [personId(1), personId(2)] })).toEqual([]);
  });

  it('refuses a spot worker who is not competing', () => {
    const found = issues([MAJOR_SPOT], { spotPersonIds: [personId(9)] });
    expect(codes(found)).toEqual(['note.spotWorkerNotCompeting']);
    expect(found[0]?.severity).toBe('error');
  });

  it('warns that special effects add nothing with no pyro budget', () => {
    expect(issues([EFFECTS], { pyroLevel: 0 })).toEqual([
      { code: 'note.noPyro', severity: 'warning', message: NO_PYRO_MESSAGE },
    ]);
    expect(issues([EFFECTS], { pyroLevel: 1 })).toEqual([]);
    expect(issues([ENTRANCE], { pyroLevel: 0 })).toEqual([]);
  });

  it('refuses more notes than a match may carry', () => {
    const four = [ENTRANCE, EFFECTS, STUNT, note('note.chaotic', 'Let It Get Chaotic')];
    const found = issues(four);
    expect(codes(found)).toEqual(['note.tooMany']);
    expect(found[0]?.message).toBe('A match may carry at most 3 production notes; this one has 4');
    expect(issues(four.slice(0, 3))).toEqual([]);
  });

  it('follows the maximum notes tunable', () => {
    expect(codes(issues([ENTRANCE], {}, { 'match.notes.maxPerMatch': 0 }))).toEqual([
      'note.tooMany',
    ]);
  });
});
