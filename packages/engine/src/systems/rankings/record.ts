/**
 * Writing division records (RNK-01): what one completed singles match adds to `matchRecords`.
 *
 * - Singles only: exactly two sides with one competitor each. Tag and multi-person matches write
 *   nothing yet (RNK-07).
 * - A win is a win for the winning side and a loss for the other. A draw is a draw for both. A no
 *   contest (or a match with no outcome) writes no row.
 * - A match counts for every singles title's division in the match's promotion that both
 *   competitors were eligible for on the day (`isEligibleForTitle`), stamped on the row.
 * - Every promotion's matches are recorded, rivals included.
 *
 * Pure of the event bus: the subscription in `index.ts` calls `recordsForSegment` and inserts.
 *
 * Design: docs/design/data-model.md#match-records-matchrecords-mrc_.
 */

import type { GameDate } from '../../core/date';
import { compareDates } from '../../core/date';
import type { PersonId, PromotionId, SeasonId, SegmentId, TitleId } from '../../core/ids';
import type { MatchRecord } from '../../model/entities/match-record';
import { ACTIVE_SEASON_KEY } from '../../model/entities/season';
import { compareIds } from '../../model/table';
import type { GameWorldView } from '../../model/tables';
import { resultOf } from '../match/aftermath/history';
import { isEligibleForTitle } from '../workers/helpers/eligibility';

/** A row before it has an id. */
export type NewMatchRecord = Omit<MatchRecord, 'id'>;

/** The season `date` falls in; the active season when none covers it; null with no seasons. */
export function seasonIdOn(read: GameWorldView, date: GameDate): SeasonId | null {
  for (const season of read.tables.seasons.values()) {
    if (compareDates(season.startDate, date) <= 0 && compareDates(date, season.endDate) <= 0) {
      return season.id;
    }
  }
  return read.tables.seasons.lookupOne('activeSeason', ACTIVE_SEASON_KEY)?.id ?? null;
}

/** The singles titles of `promotionId` whose division both people may hold, by title id. */
export function sharedDivisionTitleIds(
  read: GameWorldView,
  promotionId: PromotionId,
  personIds: readonly [PersonId, PersonId],
): TitleId[] {
  const people = personIds.map((personId) => read.tables.people.get(personId));
  const found: TitleId[] = [];
  for (const title of read.tables.titles.values()) {
    if (title.promotionId !== promotionId || title.holderCount !== 1 || title.status !== 'active') {
      continue;
    }
    const both = people.every(
      (person) => person !== undefined && isEligibleForTitle(person, title).length === 0,
    );
    if (both) {
      found.push(title.id);
    }
  }
  return found.sort(compareIds);
}

/**
 * The rows a completed match adds: none, or two (one per competitor). `titleIds` are the titles
 * the match was for, from `segment.completed`.
 */
export function recordsForSegment(
  read: GameWorldView,
  segmentId: SegmentId,
  promotionId: PromotionId,
  titleIds: readonly TitleId[],
): NewMatchRecord[] {
  const segment = read.tables.segments.get(segmentId);
  if (segment?.kind !== 'match' || segment.outcome === null) {
    return [];
  }
  if (segment.outcome.kind === 'noContest') {
    return [];
  }
  const competitors = read.tables.participants
    .lookup('bySegment', segmentId)
    .filter((participant) => participant.role === 'competitor');
  const sides = new Set(competitors.map((participant) => participant.side));
  if (competitors.length !== 2 || sides.size !== 2) {
    return [];
  }
  const [first, second] = [...competitors].sort((left, right) => left.side - right.side);
  if (first === undefined || second === undefined) {
    return [];
  }
  const instance = read.tables.eventInstances.get(segment.eventInstanceId);
  if (instance === undefined) {
    return [];
  }
  const divisionTitleIds = sharedDivisionTitleIds(read, promotionId, [
    first.personId,
    second.personId,
  ]);
  const seasonId = seasonIdOn(read, instance.date);
  const titleId = [...titleIds].sort(compareIds)[0] ?? null;
  const rowFor = (self: typeof first, other: typeof first): NewMatchRecord => {
    const result = resultOf(segment, self.side);
    return {
      personId: self.personId,
      promotionId,
      segmentId,
      date: instance.date,
      preShow: segment.preShow,
      slot: segment.slot,
      seasonId,
      // A no contest was handled above, so the result is a win, loss or draw.
      result: result === 'noContest' ? 'draw' : result,
      opponentId: other.personId,
      titleId,
      divisionTitleIds,
    };
  };
  return [rowFor(first, second), rowFor(second, first)];
}
