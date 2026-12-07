/**
 * `noteIssues` (MTCH7-04): what is wrong with a match's production notes, so the Match lab can say so
 * before the show and booking can refuse it (MTCH7-07).
 *
 * - more notes than `match.notes.maxPerMatch` (`note.tooMany`, error);
 * - two notes that exclude each other (`note.conflict`, error, once per pair);
 * - a note with spot workers and too few or too many chosen (`note.spotWorkersMissing` /
 *   `note.tooManySpotWorkers`, error);
 * - a spot worker who does not compete in the match (`note.spotWorkerNotCompeting`, error: the same
 *   rule MTCH7-02 holds a stored segment to, caught here before booking);
 * - a pyro-capped note (special effects) with no pyro budget (`note.noPyro`, warning).
 *
 * Design: docs/design/match-options.md#production-notes.
 */

import type { PersonId } from '../../../core/ids';
import type { NoteEntry } from '../../../model/option-catalogs/notes';
import type { EngineTunables } from '../../tunables';
import type { OptionIssue } from './issues';

export const NO_PYRO_MESSAGE = 'Your promotion has no pyro budget: special effects add nothing';

/** The fields of a note its checks need. */
export type NoteIssueSource = Pick<
  NoteEntry,
  'key' | 'name' | 'spotWorkers' | 'excludes' | 'pyroCapped'
>;

/** The parts of a draft match the note checks read. */
export interface NoteIssueDraft {
  /** The competitors, side by side. */
  readonly sides: readonly { readonly personIds: readonly PersonId[] }[];
  readonly spotPersonIds: readonly PersonId[];
  /** The promotion's pyro production level, 0..10. */
  readonly pyroLevel: number;
}

function workers(count: number): string {
  return count === 1 ? '1 spot worker' : `${String(count)} spot workers`;
}

function tooMany(count: number, max: number): OptionIssue[] {
  if (count <= max) return [];
  return [
    {
      code: 'note.tooMany',
      severity: 'error',
      message: `A match may carry at most ${String(max)} production notes; this one has ${String(count)}`,
    },
  ];
}

function conflicts(notes: readonly NoteIssueSource[]): OptionIssue[] {
  const issues: OptionIssue[] = [];
  notes.forEach((first, index) => {
    for (const second of notes.slice(index + 1)) {
      if (first.excludes.includes(second.key) || second.excludes.includes(first.key)) {
        issues.push({
          code: 'note.conflict',
          severity: 'error',
          message: `${first.name} cannot be booked with ${second.name}`,
        });
      }
    }
  });
  return issues;
}

function spotWorkerCounts(notes: readonly NoteIssueSource[], chosen: number): OptionIssue[] {
  const issues: OptionIssue[] = [];
  for (const note of notes) {
    if (note.spotWorkers === null) continue;
    const { min, max } = note.spotWorkers;
    if (chosen < min) {
      issues.push({
        code: 'note.spotWorkersMissing',
        severity: 'error',
        message: `${note.name} needs at least ${workers(min)}; ${String(chosen)} chosen`,
      });
    } else if (chosen > max) {
      issues.push({
        code: 'note.tooManySpotWorkers',
        severity: 'error',
        message: `${note.name} takes at most ${workers(max)}; ${String(chosen)} chosen`,
      });
    }
  }
  return issues;
}

function notCompeting(draft: NoteIssueDraft): OptionIssue[] {
  const competitors = new Set(draft.sides.flatMap((side) => side.personIds));
  return draft.spotPersonIds
    .filter((personId) => !competitors.has(personId))
    .map((personId): OptionIssue => ({
      code: 'note.spotWorkerNotCompeting',
      severity: 'error',
      message: `Spot worker ${personId} is not competing in this match`,
    }));
}

function noPyro(notes: readonly NoteIssueSource[], pyroLevel: number): OptionIssue[] {
  if (pyroLevel > 0 || !notes.some((note) => note.pyroCapped)) return [];
  return [{ code: 'note.noPyro', severity: 'warning', message: NO_PYRO_MESSAGE }];
}

/** Every problem with `notes` on `draft`, errors and warnings, in the order listed above. */
export function noteIssues(
  draft: NoteIssueDraft,
  notes: readonly NoteIssueSource[],
  tunables: EngineTunables,
): OptionIssue[] {
  return [
    ...tooMany(notes.length, tunables.get('match.notes.maxPerMatch')),
    ...conflicts(notes),
    ...spotWorkerCounts(notes, draft.spotPersonIds.length),
    ...notCompeting(draft),
    ...noPyro(notes, draft.pyroLevel),
  ];
}
