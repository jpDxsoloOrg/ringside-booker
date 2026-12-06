/**
 * `rankings.divisionRecords` (RNK-01): one wrestler's record in one promotion, overall and in each
 * division, for the season and all-time.
 *
 * A division is a singles title's division. A division is listed when the wrestler has a stamped
 * result in it, or when it belongs to an active singles title they are eligible for now.
 * "This season" is the active season unless `seasonId` names another. Matches from before any
 * season existed count all-time only. Records are public: every viewer sees the same answer.
 *
 * Design: docs/design/data-model.md#match-records-matchrecords-mrc_.
 */

import { z } from 'zod';
import { defineQuery, type QueryDefinition } from '../../core/api/query';
import { refuseQuery } from '../../core/api/result';
import type { PersonId, PromotionId, SeasonId, TitleId } from '../../core/ids';
import { ACTIVE_SEASON_KEY } from '../../model/entities/season';
import { zId } from '../../model/primitives';
import { compareIds } from '../../model/table';
import { isEligibleForTitle } from '../workers/helpers/eligibility';
import { summariseRecords, type RecordSummary } from './summary';

export interface DivisionRecordsArgs {
  readonly personId: PersonId;
  readonly promotionId: PromotionId;
  /** The season to count as "this season"; the active season when left out. */
  readonly seasonId?: SeasonId | undefined;
}

const DivisionRecordsArgsSchema = z.strictObject({
  personId: zId('person'),
  promotionId: zId('promotion'),
  seasonId: zId('season').optional(),
});

export interface RecordWindows {
  /** Null when there is no season to count. */
  readonly season: RecordSummary | null;
  readonly allTime: RecordSummary;
}

export interface DivisionRecordRow extends RecordWindows {
  readonly titleId: TitleId;
  readonly titleName: string;
}

export interface DivisionRecordsResult {
  readonly personId: PersonId;
  readonly promotionId: PromotionId;
  readonly seasonId: SeasonId | null;
  /** Every singles match in the promotion. */
  readonly overall: RecordWindows;
  /** Ordered by title id. */
  readonly divisions: readonly DivisionRecordRow[];
}

export const DIVISION_RECORDS_NOT_FOUND = {
  person: "That person doesn't exist.",
  promotion: "That promotion doesn't exist.",
  season: "That season doesn't exist.",
} as const;

declare module '../../core/api/maps' {
  interface QueryMap {
    'rankings.divisionRecords': { args: DivisionRecordsArgs; result: DivisionRecordsResult };
  }
}

export const divisionRecordsQuery: QueryDefinition<'rankings.divisionRecords'> = defineQuery(
  'rankings.divisionRecords',
  {
    args: DivisionRecordsArgsSchema,
    run: (ctx, args) => {
      const { read } = ctx;
      const person = read.tables.people.get(args.personId);
      if (person === undefined) {
        return refuseQuery({
          code: 'notFound',
          message: DIVISION_RECORDS_NOT_FOUND.person,
          field: 'personId',
        });
      }
      if (!read.tables.promotions.has(args.promotionId)) {
        return refuseQuery({
          code: 'notFound',
          message: DIVISION_RECORDS_NOT_FOUND.promotion,
          field: 'promotionId',
        });
      }
      let seasonId: SeasonId | null;
      if (args.seasonId === undefined) {
        seasonId = read.tables.seasons.lookupOne('activeSeason', ACTIVE_SEASON_KEY)?.id ?? null;
      } else if (read.tables.seasons.has(args.seasonId)) {
        seasonId = args.seasonId;
      } else {
        return refuseQuery({
          code: 'notFound',
          message: DIVISION_RECORDS_NOT_FOUND.season,
          field: 'seasonId',
        });
      }

      const rows = read.tables.matchRecords
        .lookup('byPerson', args.personId)
        .filter((row) => row.promotionId === args.promotionId);
      const windows = (subset: typeof rows): RecordWindows => ({
        season:
          seasonId === null
            ? null
            : summariseRecords(subset.filter((row) => row.seasonId === seasonId)),
        allTime: summariseRecords(subset),
      });

      const divisionIds = new Set<TitleId>();
      for (const row of rows) {
        for (const titleId of row.divisionTitleIds) {
          divisionIds.add(titleId);
        }
      }
      for (const title of read.tables.titles.values()) {
        if (
          title.promotionId === args.promotionId &&
          title.holderCount === 1 &&
          title.status === 'active' &&
          isEligibleForTitle(person, title).length === 0
        ) {
          divisionIds.add(title.id);
        }
      }
      const divisions = [...divisionIds].sort(compareIds).flatMap((titleId) => {
        const title = read.tables.titles.get(titleId);
        if (title === undefined) {
          return [];
        }
        const inDivision = rows.filter((row) => row.divisionTitleIds.includes(titleId));
        return [{ titleId, titleName: title.name, ...windows(inDivision) }];
      });
      return {
        personId: args.personId,
        promotionId: args.promotionId,
        seasonId,
        overall: windows(rows),
        divisions,
      };
    },
  },
);

export const rankingsQueries: readonly QueryDefinition[] = [divisionRecordsQuery];
