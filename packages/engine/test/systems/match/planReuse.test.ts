// Plan reuse: the formula and the counting (MTCH7-05). Design: docs/design/match-options.md#plan-reuse
import { describe, expect, it } from 'vitest';
import { parseContentKey, type ContentKey } from '../../../src/core/content-key';
import { parseGameDate, type GameDate } from '../../../src/core/date';
import { InvalidArgumentError } from '../../../src/core/errors';
import type { EventInstanceId, SegmentId } from '../../../src/core/ids';
import type { TunableOverrides } from '../../../src/core/tunables/overrides';
import {
  PLAN_UNUSED_NOTE,
  countPlanUses,
  planReuseFactor,
  type PlanUseQuery,
  type PlanUses,
} from '../../../src/systems/match';
import { createEngineTunables } from '../../../src/systems/tunables';
import { aMatch, aParticipant } from '../../support/builders/creative';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';
import { worldBuilder, type BuildContext, type WorldBuilder } from '../../support/world-builder';

function reuse(uses: PlanUses, overrides: TunableOverrides = {}) {
  const result = planReuseFactor(
    { planName: 'Sprint', uses },
    { tunables: createEngineTunables(overrides) },
  );
  expectTraceReplays(result);
  expectSerialisable(result);
  return result;
}

describe('planReuseFactor', () => {
  it('is 1 for a plan not used lately', () => {
    const result = reuse({ inRecentShows: 0, onThisCard: 0 });
    expect(result.value).toBe(1);
    expectTraceContains(result, { kind: 'note', label: PLAN_UNUSED_NOTE });
  });

  it.each([
    [{ inRecentShows: 1, onThisCard: 0 }, 0.85],
    [{ inRecentShows: 0, onThisCard: 1 }, 0.85],
    [{ inRecentShows: 1, onThisCard: 1 }, 0.7],
    [{ inRecentShows: 2, onThisCard: 1 }, 0.55],
    [{ inRecentShows: 6, onThisCard: 3 }, 0.55],
  ])('wears the plan for %o', (uses, factor) => {
    expect(reuse(uses).value).toBe(factor);
  });

  it('says where the uses were', () => {
    expectTraceContains(reuse({ inRecentShows: 1, onThisCard: 1 }), {
      kind: 'multiply',
      label: 'Used 1× in recent shows and 1× on this card',
    });
  });

  it('follows the tunable', () => {
    const overrides = { 'match.plan.reuseFactor1': 0 };
    expect(reuse({ inRecentShows: 1, onThisCard: 0 }, overrides).value).toBe(0);
  });
});

const SPRINT = parseContentKey('plan.sprint');
const SQUASH = parseContentKey('plan.squash');
const FORMAT = { slots: 6, preShowSlots: 2 };
const WEEK_3: GameDate = parseGameDate('2026-02-16');
const WEEK_4: GameDate = parseGameDate('2026-02-23');
const DAYS: readonly GameDate[] = [
  parseGameDate('2026-02-02'),
  parseGameDate('2026-02-09'),
  WEEK_3,
  WEEK_4,
];
const TONIGHT = parseGameDate('2026-03-02');

/** Inserts a singles match with `planKey` on show `show`, persons 0 and 1 facing each other. */
function addMatch(
  builder: WorldBuilder,
  show: number,
  slot: number,
  planKey: ContentKey | null,
  run = true,
): WorldBuilder {
  return builder.with(`match on show ${String(show)}`, (context: BuildContext) => {
    const eventInstanceId = context.ids.eventInstances[show];
    const [first, second] = context.ids.people;
    if (eventInstanceId === undefined || first === undefined || second === undefined) {
      throw new Error('add the shows and the roster first');
    }
    const segment = context.insert(
      'segments',
      aMatch(
        {
          eventInstanceId,
          slot,
          match: { planKey },
          ...(run
            ? {
                outcome: { kind: 'draw' },
                rating: {
                  score: 60,
                  stars: 2.5,
                  workRate: 60,
                  crowd: 60,
                  expectation: 50,
                  traceId: null,
                },
              }
            : {}),
        },
        context.sequence,
      ),
    );
    [first, second].forEach((personId, side) => {
      context.insert(
        'participants',
        aParticipant(
          { segmentId: segment.id, personId, side, role: 'competitor' },
          context.sequence,
        ),
      );
    });
  });
}

/**
 * Four completed shows a week apart (shows 0..3), a show on the last of those days that never
 * finished (4) and tonight's booked show (5). `matches` adds the matches.
 */
function reuseWorld(matches: (builder: WorldBuilder) => WorldBuilder = (builder) => builder) {
  let builder = worldBuilder()
    .withGeography('mini')
    .withPromotion({}, (promotion) => promotion.withRoster(2));
  for (const date of DAYS) {
    builder = builder.withEventInstance({ date, status: 'completed', format: FORMAT });
  }
  builder = builder
    .withEventInstance({ date: WEEK_4, status: 'scheduled', format: FORMAT })
    .withEventInstance({ date: TONIGHT, status: 'booked', format: FORMAT });
  const { world, ids } = matches(builder).build();
  const promotionId = ids.promotions.A;
  if (promotionId === undefined) throw new Error('no promotion');
  const show = (index: number): EventInstanceId => {
    const id = ids.eventInstances[index];
    if (id === undefined) throw new Error(`no show ${String(index)}`);
    return id;
  };
  const segment = (index: number): SegmentId => {
    const id = ids.segments[index];
    if (id === undefined) throw new Error(`no segment ${String(index)}`);
    return id;
  };
  const query = (overrides: Partial<PlanUseQuery> = {}): PlanUseQuery => ({
    promotionId,
    planKey: SPRINT,
    lookbackShows: 3,
    date: TONIGHT,
    eventInstanceId: show(5),
    segmentId: null,
    ...overrides,
  });
  return { world, show, segment, query };
}

describe('countPlanUses', () => {
  it('counts 0, 1, 2 and 3+ uses over the recent completed shows', () => {
    const none = reuseWorld();
    expect(countPlanUses(none.world, none.query())).toEqual({
      inRecentShows: 0,
      onThisCard: 0,
      total: 0,
    });

    const one = reuseWorld((builder) => addMatch(builder, 3, 0, SPRINT));
    expect(countPlanUses(one.world, one.query()).total).toBe(1);

    const two = reuseWorld((builder) => addMatch(addMatch(builder, 3, 0, SPRINT), 2, 0, SPRINT));
    expect(countPlanUses(two.world, two.query()).total).toBe(2);

    const four = reuseWorld((builder) =>
      addMatch(
        addMatch(addMatch(addMatch(builder, 3, 0, SPRINT), 3, 1, SPRINT), 2, 0, SPRINT),
        1,
        0,
        SPRINT,
      ),
    );
    expect(countPlanUses(four.world, four.query())).toEqual({
      inRecentShows: 4,
      onThisCard: 0,
      total: 4,
    });
  });

  it('only counts the last `lookbackShows` completed shows, newest first', () => {
    // Show 0 is the oldest: outside a lookback of 3 (shows 3, 2, 1), inside a lookback of 4.
    const built = reuseWorld((builder) => addMatch(builder, 0, 0, SPRINT));
    expect(countPlanUses(built.world, built.query()).total).toBe(0);
    expect(countPlanUses(built.world, built.query({ lookbackShows: 4 })).total).toBe(1);
  });

  it('leaves out other plans, unfinished shows and shows after the draft date', () => {
    const built = reuseWorld((builder) =>
      addMatch(addMatch(builder, 3, 0, SQUASH), 4, 0, SPRINT, false),
    );
    expect(countPlanUses(built.world, built.query({ lookbackShows: 5 })).total).toBe(0);
    const early = reuseWorld((builder) => addMatch(builder, 3, 0, SPRINT));
    expect(
      countPlanUses(early.world, early.query({ date: WEEK_3, eventInstanceId: null })).total,
    ).toBe(0);
  });

  it('counts other matches on this card, but never the match itself', () => {
    const built = reuseWorld((builder) =>
      addMatch(addMatch(addMatch(builder, 5, 0, SPRINT, false), 5, 1, SPRINT, false), 3, 0, SPRINT),
    );
    // A new match on tonight's card: both stored sprints count.
    expect(countPlanUses(built.world, built.query())).toEqual({
      inRecentShows: 1,
      onThisCard: 2,
      total: 3,
    });
    // The first sprint itself: only the other one on the card counts.
    expect(countPlanUses(built.world, built.query({ segmentId: built.segment(0) }))).toEqual({
      inRecentShows: 1,
      onThisCard: 1,
      total: 2,
    });
  });

  it('counts only recent shows for a lab draft on no show', () => {
    const built = reuseWorld((builder) =>
      addMatch(addMatch(builder, 5, 0, SPRINT, false), 3, 0, SPRINT),
    );
    expect(countPlanUses(built.world, built.query({ eventInstanceId: null }))).toEqual({
      inRecentShows: 1,
      onThisCard: 0,
      total: 1,
    });
  });

  it('looks nothing up for a lookback of 0: the plan never decays', () => {
    const built = reuseWorld((builder) =>
      addMatch(addMatch(builder, 5, 0, SPRINT, false), 3, 0, SPRINT),
    );
    expect(countPlanUses(built.world, built.query({ lookbackShows: 0 }))).toEqual({
      inRecentShows: 0,
      onThisCard: 0,
      total: 0,
    });
  });

  it('rejects a lookback that is not a whole number, 0 or more', () => {
    const built = reuseWorld();
    expect(() => countPlanUses(built.world, built.query({ lookbackShows: -1 }))).toThrow(
      InvalidArgumentError,
    );
    expect(() => countPlanUses(built.world, built.query({ lookbackShows: 1.5 }))).toThrow(
      InvalidArgumentError,
    );
  });

  it('feeds planReuseFactor with a factor that replays', () => {
    const built = reuseWorld((builder) =>
      addMatch(addMatch(builder, 5, 0, SPRINT, false), 3, 0, SPRINT),
    );
    const uses = countPlanUses(built.world, built.query());
    expectSerialisable(uses);
    expect(reuse(uses).value).toBe(0.7);
  });
});
