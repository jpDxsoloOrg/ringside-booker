/**
 * Rankings (RNK): division records. RNK-01 writes one `matchRecords` row per competitor per
 * completed singles match when `segment.completed` fires, and answers `rankings.divisionRecords`
 * from those rows. The rows are never rolled up: see `history/keep.ts` for the segments that are.
 *
 * Design: docs/design/data-model.md#match-records-matchrecords-mrc_.
 */

import { defineSubscription, defineSystem, type SystemBundle } from '../../core/api/system';
import '../shows/events';
import { rankingsQueries } from './queries';
import { recordsForSegment } from './record';

export const RANKINGS_RECORD_SUBSCRIPTION_ID = 'rankings.recordMatch';

/**
 * Writes the rows for a completed match. A match already recorded (same segment and person) is
 * left alone, so a repeated event cannot count a result twice.
 */
export const recordMatchSubscription = defineSubscription({
  id: RANKINGS_RECORD_SUBSCRIPTION_ID,
  type: 'segment.completed',
  handler: (event, ctx) => {
    const { segmentId, promotionId, titleIds, kind } = event.payload;
    if (kind !== 'match') {
      return;
    }
    for (const row of recordsForSegment(ctx.read, segmentId, promotionId, titleIds)) {
      const key = `${row.segmentId}|${row.personId}`;
      if (ctx.read.tables.matchRecords.lookup('bySegmentPerson', key).length > 0) {
        continue;
      }
      ctx.tx.insert('matchRecords', { id: ctx.tx.mintId('matchRecords'), ...row });
    }
  },
});

export { rankingsQueries, divisionRecordsQuery, DIVISION_RECORDS_NOT_FOUND } from './queries';
export type {
  DivisionRecordRow,
  DivisionRecordsArgs,
  DivisionRecordsResult,
  RecordWindows,
} from './queries';
export { recordsForSegment, seasonIdOn, sharedDivisionTitleIds } from './record';
export type { NewMatchRecord } from './record';
export { RECORD_LAST_RESULTS, summariseRecords } from './summary';
export type { RecordResultRow, RecordStreak, RecordSummary } from './summary';

export const rankingsSystem: SystemBundle = defineSystem({
  id: 'rankings',
  subscriptions: [recordMatchSubscription],
  queries: rankingsQueries,
});
