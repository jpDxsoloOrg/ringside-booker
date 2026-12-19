/**
 * Plan reuse counting (MTCH7-05): how often a promotion has used a match plan lately.
 *
 * ```
 * inRecentShows = match segments with the plan on the promotion's last `lookbackShows` completed
 *                 shows (date ≤ the draft's date, newest first, ties by id; the current show is
 *                 left out, its matches count under onThisCard)
 * onThisCard    = other match segments with the plan on the current show (never the match itself)
 * total         = inRecentShows + onThisCard
 * ```
 *
 * `lookbackShows` 0 means the plan never decays: nothing is looked up and every count is 0. A lab
 * draft is on no show, so only recent shows count. Reads go through the `byPromotion` and
 * `byEventInstance` indexes only, never a scan of `segments`.
 *
 * `planReuseFactor` (`formulas/planReuse.ts`) turns the counts into a factor.
 *
 * Design: docs/design/match-options.md#plan-reuse.
 */

import type { ContentKey } from '../../../core/content-key';
import { compareDates, type GameDate } from '../../../core/date';
import { InvalidArgumentError } from '../../../core/errors';
import type { EventInstanceId, PromotionId, SegmentId } from '../../../core/ids';
import type { EventInstance } from '../../../model/entities/event-instance';
import { isMatch } from '../../../model/entities/segment';
import { compareIds } from '../../../model/table';
import type { GameWorldView } from '../../../model/tables';
import type { DeepReadonly } from '../../../model/world';

export interface PlanUseQuery {
  readonly promotionId: PromotionId;
  readonly planKey: ContentKey;
  /** The plan's catalog `reuse.lookbackShows`; 0 = never decays. */
  readonly lookbackShows: number;
  /** The draft's date: shows after it are not looked at. */
  readonly date: GameDate;
  /** The show the match is on, or null for a lab draft. */
  readonly eventInstanceId: EventInstanceId | null;
  /** The match itself when it is stored, so it is never counted. */
  readonly segmentId: SegmentId | null;
}

export interface PlanUseCount {
  readonly inRecentShows: number;
  /** Other matches on the same card. */
  readonly onThisCard: number;
  readonly total: number;
}

const NO_USES: PlanUseCount = Object.freeze({ inRecentShows: 0, onThisCard: 0, total: 0 });

function requireCount(functionName: string, argumentName: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new InvalidArgumentError(functionName, argumentName, value, 'a whole number, 0 or more');
  }
}

/**
 * The promotion's last `count` completed shows on or before `date`, newest first (ties by id),
 * leaving out `exceptId`. Read through the `byPromotion` index.
 */
export function recentCompletedShows(
  read: GameWorldView,
  promotionId: PromotionId,
  date: GameDate,
  count: number,
  exceptId: EventInstanceId | null = null,
): DeepReadonly<EventInstance>[] {
  requireCount('recentCompletedShows', 'count', count);
  if (count === 0) {
    return [];
  }
  return read.tables.eventInstances
    .lookup('byPromotion', promotionId)
    .filter(
      (instance) =>
        instance.status === 'completed' &&
        instance.id !== exceptId &&
        compareDates(instance.date, date) <= 0,
    )
    .sort((left, right) => compareDates(right.date, left.date) || compareIds(left.id, right.id))
    .slice(0, count);
}

/** Match segments on `eventInstanceId` with the plan, leaving out `exceptSegmentId`. */
function usesOnShow(
  read: GameWorldView,
  eventInstanceId: EventInstanceId,
  planKey: ContentKey,
  exceptSegmentId: SegmentId | null,
): number {
  let uses = 0;
  for (const segment of read.tables.segments.lookup('byEventInstance', eventInstanceId)) {
    if (segment.id !== exceptSegmentId && isMatch(segment) && segment.match.planKey === planKey) {
      uses += 1;
    }
  }
  return uses;
}

/** How often the promotion used the plan in its recent shows and on the current card. */
export function countPlanUses(read: GameWorldView, query: PlanUseQuery): PlanUseCount {
  requireCount('countPlanUses', 'lookbackShows', query.lookbackShows);
  if (query.lookbackShows === 0) {
    return NO_USES;
  }
  let inRecentShows = 0;
  for (const show of recentCompletedShows(
    read,
    query.promotionId,
    query.date,
    query.lookbackShows,
    query.eventInstanceId,
  )) {
    inRecentShows += usesOnShow(read, show.id, query.planKey, query.segmentId);
  }
  const onThisCard =
    query.eventInstanceId === null
      ? 0
      : usesOnShow(read, query.eventInstanceId, query.planKey, query.segmentId);
  return { inRecentShows, onThisCard, total: inRecentShows + onThisCard };
}
