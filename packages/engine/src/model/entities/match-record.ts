/**
 * Match records (RNK-01): one row per competitor per completed singles match. Division records
 * (wins, losses, draws, streak, last 5, who they beat) are worked out from these rows.
 *
 * Why rows and not segments: the history roll-up deletes old segments and participants, so
 * records read from them would shrink. These rows are small and are never rolled up or pruned.
 * They hold `segmentId` as a plain id, with no declared ref, so keeping them never forces the
 * roll-up to keep the segment.
 *
 * `divisionTitleIds` is stamped when the match is recorded: the singles titles of the promotion
 * that both competitors were eligible for on the day. It stays fixed if a weight or a title's
 * limits change later.
 *
 * Design: docs/design/data-model.md#match-records-matchrecords-mrc_.
 */

import { z } from 'zod';
import { zGameDate, zId } from '../primitives';
import { hasDuplicates } from './entity-refinements';
import { defineTable } from '../table-def';

export const MATCH_RECORD_RESULTS = ['win', 'loss', 'draw'] as const;
export type MatchRecordResult = (typeof MATCH_RECORD_RESULTS)[number];

export const MatchRecordSchema = z.strictObject({
  id: zId('matchRecord'),
  personId: zId('person'),
  promotionId: zId('promotion'),
  /** The match. Not a declared ref: the segment may be rolled up while this row stays. */
  segmentId: zId('segment'),
  date: zGameDate,
  /** Where the match sat on the card, to order matches on the same day. */
  preShow: z.boolean(),
  slot: z.number().int().nonnegative(),
  /** The season the match was in; null when the world had no season that day. */
  seasonId: zId('season').nullable(),
  result: z.enum(MATCH_RECORD_RESULTS),
  opponentId: zId('person'),
  /** The title the match was for, when it was a title match. */
  titleId: zId('title').nullable(),
  /** The divisions (singles titles) this match counts for, as stamped on the day. */
  divisionTitleIds: z
    .array(zId('title'))
    .refine((ids) => !hasDuplicates(ids), { error: 'divisionTitleIds must be unique' }),
});

export type MatchRecord = z.infer<typeof MatchRecordSchema>;

/** The key of the unique `bySegmentPerson` index. */
export function matchRecordSegmentPersonKey(segmentId: string, personId: string): string {
  return `${segmentId}|${personId}`;
}

export const matchRecordsTable = defineTable({
  kind: 'matchRecord',
  name: 'matchRecords',
  schema: MatchRecordSchema,
  refs: [
    { path: 'personId', target: 'person', nullable: false },
    { path: 'promotionId', target: 'promotion', nullable: false },
    { path: 'seasonId', target: 'season', nullable: true },
    { path: 'opponentId', target: 'person', nullable: false },
    { path: 'titleId', target: 'title', nullable: true },
    { path: 'divisionTitleIds[]', target: 'title', nullable: false },
  ],
  indexes: [
    { name: 'byPerson', key: (row) => row.personId },
    {
      name: 'bySegmentPerson',
      key: (row) => matchRecordSegmentPersonKey(row.segmentId, row.personId),
      unique: true,
    },
  ],
  invariants: [],
});
