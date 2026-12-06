/**
 * Working a record out from match rows (RNK-01). Pure: give it a person's rows, get W/L/D, the
 * current streak, the last 5 results and who they beat.
 *
 * Order is newest first: later date, then later on the card (the pre-show comes first, then by
 * slot). Row ids are random, so they only break what is left, to keep the order stable. A draw
 * ends a streak and counts as neither a win nor a loss.
 */

import type { GameDate } from '../../core/date';
import { compareDates } from '../../core/date';
import type { PersonId, SegmentId } from '../../core/ids';
import type { MatchRecord, MatchRecordResult } from '../../model/entities/match-record';
import { compareIds } from '../../model/table';
import type { DeepReadonly } from '../../model/world';

/** How many results `last5` holds. */
export const RECORD_LAST_RESULTS = 5;

export interface RecordResultRow {
  readonly segmentId: SegmentId;
  readonly date: GameDate;
  readonly result: MatchRecordResult;
  readonly opponentId: PersonId;
}

export interface RecordStreak {
  /** `none` when the newest result is a draw or there are no results. */
  readonly kind: 'win' | 'loss' | 'none';
  readonly count: number;
}

export interface RecordSummary {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly streak: RecordStreak;
  /** The newest results, newest first. */
  readonly last5: readonly RecordResultRow[];
  /** Every win, newest first: who they beat and when. */
  readonly beaten: readonly RecordResultRow[];
}

type RecordPlace = DeepReadonly<Pick<MatchRecord, 'id' | 'date' | 'preShow' | 'slot'>>;

/** Newest first. */
export function compareNewestFirst(left: RecordPlace, right: RecordPlace): number {
  return (
    compareDates(right.date, left.date) ||
    Number(left.preShow) - Number(right.preShow) ||
    right.slot - left.slot ||
    compareIds(right.id, left.id)
  );
}

export function summariseRecords(rows: readonly DeepReadonly<MatchRecord>[]): RecordSummary {
  const newest = [...rows].sort(compareNewestFirst);
  const results = newest.map((row): RecordResultRow => ({
    segmentId: row.segmentId,
    date: row.date,
    result: row.result,
    opponentId: row.opponentId,
  }));
  const count = (result: MatchRecordResult): number =>
    results.filter((row) => row.result === result).length;

  const head = results[0];
  let streak: RecordStreak = { kind: 'none', count: 0 };
  if (head !== undefined && head.result !== 'draw') {
    const length = results.findIndex((row) => row.result !== head.result);
    streak = { kind: head.result, count: length === -1 ? results.length : length };
  }
  return {
    wins: count('win'),
    losses: count('loss'),
    draws: count('draw'),
    streak,
    last5: results.slice(0, RECORD_LAST_RESULTS),
    beaten: results.filter((row) => row.result === 'win'),
  };
}
