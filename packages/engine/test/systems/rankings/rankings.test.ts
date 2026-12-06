// Division records (RNK-01): one row per competitor per completed singles match, and the records
// worked out from them. Design: docs/design/data-model.md#match-records-matchrecords-mrc_
import { describe, expect, it } from 'vitest';
import {
  createEngine,
  defineSystem,
  initialEngineState,
  OMNISCIENT_VIEWER,
} from '../../../src/core/api';
import { simSystem } from '../../../src/core/api/builtins';
import { parseGameDate } from '../../../src/core/date';
import type { PersonId, SegmentId, TitleId } from '../../../src/core/ids';
import { definePhase } from '../../../src/core/pipeline/phase';
import type { MatchRecord } from '../../../src/model/entities/match-record';
import { rankingsSystem, summariseRecords } from '../../../src/systems/rankings';
import { workersSystem } from '../../../src/systems/workers';
import { TEST_PLAYER_ID } from '../../support/builders/build-row';
import { testId } from '../../support/ids';
import { worldBuilder, type CompletedMatch } from '../../support/world-builder';

const SHOW_DATE = parseGameDate('2026-02-04');

/** Roster weights in kg: 0 and 1 are heavyweights, 2 is a cruiserweight, 3 a heavyweight too. */
const WEIGHTS = [110, 105, 75, 120] as const;

function recordsWorld(matches: readonly Omit<CompletedMatch, 'show'>[], seasons = 1) {
  let builder = worldBuilder({ currentDate: '2026-02-04' })
    .withSeasons(seasons)
    .withGeography('mini')
    .withCatalogs()
    .withPromotion({ controller: { kind: 'human', playerId: TEST_PLAYER_ID } }, (promotion) =>
      promotion
        .withRoster(WEIGHTS.length, {
          person: (index) => ({ weightKg: WEIGHTS[index] ?? 100 }),
        })
        .withTitle({
          name: 'Heavyweight Title',
          division: { gender: 'open', minWeightKg: 90, maxWeightKg: null },
        })
        .withTitle({
          name: 'Cruiserweight Title',
          division: { gender: 'open', minWeightKg: null, maxWeightKg: 80 },
        }),
    )
    .withEventInstance({
      date: SHOW_DATE,
      status: 'completed',
      format: { slots: 6, preShowSlots: 1 },
      regionId: testId('region', 2),
    });
  for (const match of matches) {
    builder = builder.withCompletedMatch({ ...match, show: 0 });
  }
  const { world, ids } = builder.build();
  const promotionId = [...world.tables.promotions.ids()][0];
  if (promotionId === undefined) {
    throw new Error('no promotion');
  }
  const [heavy, cruiser] = ids.titles;
  if (heavy === undefined || cruiser === undefined) {
    throw new Error('titles missing');
  }
  return { world, ids, promotionId, heavy, cruiser };
}

/** Publishes `segment.completed` for each match, as show night would, on the first day. */
function publisher(
  promotionId: ReturnType<typeof recordsWorld>['promotionId'],
  segments: readonly SegmentId[],
) {
  return defineSystem({
    id: 'recordsTest',
    phases: [
      definePhase({
        id: 'recordsTest.publish',
        group: 'housekeeping',
        order: 10,
        cadence: { kind: 'daily' },
        run: (ctx) => {
          for (const segmentId of segments) {
            const segment = ctx.read.tables.segments.require(segmentId);
            ctx.publish('segment.completed', {
              segmentId,
              eventInstanceId: segment.eventInstanceId,
              promotionId,
              brandId: null,
              kind: 'match',
              slot: segment.slot,
              preShow: segment.preShow,
              winnerIds: [],
              loserIds: [],
              drawIds: [],
              storylineIds: [],
              titleIds: [],
              finishKey: null,
              methodKey: null,
              score: 60,
            });
          }
        },
      }),
    ],
  });
}

async function runRecords(matches: readonly Omit<CompletedMatch, 'show'>[]) {
  const built = recordsWorld(matches);
  const engine = createEngine({
    state: initialEngineState(built.world),
    systems: [
      simSystem,
      workersSystem,
      rankingsSystem,
      publisher(built.promotionId, built.ids.segments),
    ],
  });
  const advance = await engine.advanceDays({ maxDays: 1 });
  expect(advance.failures).toEqual([]);
  return { ...built, engine, rows: engine.exportState().world.tables.matchRecords };
}

function recordsOf(built: Awaited<ReturnType<typeof runRecords>>, personId: PersonId) {
  const result = built.engine.query(
    'rankings.divisionRecords',
    { personId, promotionId: built.promotionId },
    OMNISCIENT_VIEWER,
  );
  if (!result.ok) {
    throw new Error(JSON.stringify(result.reasons));
  }
  return result.data;
}

describe('match records', () => {
  it('writes both rows of a heavyweight match, stamped with the heavyweight division', async () => {
    const built = await runRecords([{ sides: [[0], [1]], result: 0 }]);
    const { rows, ids, heavy, cruiser } = built;
    expect(rows).toHaveLength(2);
    const winner = rows.find((row) => row.personId === ids.people[0]);
    const loser = rows.find((row) => row.personId === ids.people[1]);
    expect(winner).toMatchObject({
      result: 'win',
      opponentId: ids.people[1],
      titleId: null,
      date: SHOW_DATE,
      divisionTitleIds: [heavy],
    });
    expect(loser).toMatchObject({
      result: 'loss',
      opponentId: ids.people[0],
      divisionTitleIds: [heavy],
    });
    expect(winner?.divisionTitleIds).not.toContain(cruiser);

    const first = recordsOf(built, ids.people[0]!);
    expect(first.overall.allTime).toMatchObject({ wins: 1, losses: 0, draws: 0 });
    expect(first.overall.season).toMatchObject({ wins: 1, losses: 0, draws: 0 });
    const division = first.divisions.find((row) => row.titleId === heavy);
    expect(division?.allTime).toMatchObject({ wins: 1, losses: 0, draws: 0 });
    expect(division?.allTime.beaten.map((row) => row.opponentId)).toEqual([ids.people[1]]);
    const second = recordsOf(built, ids.people[1]!);
    expect(second.divisions.find((row) => row.titleId === heavy)?.allTime).toMatchObject({
      wins: 0,
      losses: 1,
    });
  });

  it('counts a cruiserweight against a heavyweight overall but in neither weight division', async () => {
    const built = await runRecords([{ sides: [[0], [2]], result: 0 }]);
    expect(built.rows).toHaveLength(2);
    for (const row of built.rows) {
      expect(row.divisionTitleIds).toEqual([]);
    }
    const heavyweight = recordsOf(built, built.ids.people[0]!);
    expect(heavyweight.overall.allTime).toMatchObject({ wins: 1, losses: 0 });
    expect(heavyweight.divisions.find((row) => row.titleId === built.heavy)?.allTime).toMatchObject(
      { wins: 0, losses: 0, draws: 0 },
    );
    const cruiserweight = recordsOf(built, built.ids.people[2]!);
    expect(cruiserweight.overall.allTime).toMatchObject({ wins: 0, losses: 1 });
    expect(
      cruiserweight.divisions.find((row) => row.titleId === built.cruiser)?.allTime,
    ).toMatchObject({ wins: 0, losses: 0 });
  });

  it('maps a draw to a draw for both and writes nothing for a no contest', async () => {
    const built = await runRecords([
      { sides: [[0], [1]], result: 'draw' },
      { sides: [[0], [3]], result: 'noContest' },
    ]);
    // Saved rows are ordered by their (random) ids, so compare them by person.
    const results = built.rows
      .map((row) => [row.personId, row.result] as const)
      .sort(([left], [right]) => left.localeCompare(right));
    expect(results).toEqual([
      [built.ids.people[0], 'draw'],
      [built.ids.people[1], 'draw'],
    ]);
  });

  it('skips tag matches, multi-person matches and matches with no result', async () => {
    const built = await runRecords([
      {
        sides: [
          [0, 1],
          [2, 3],
        ],
        result: 0,
      },
      { sides: [[0], [1], [3]], result: 1 },
      { sides: [[0], [1]], result: null },
    ]);
    expect(built.rows).toEqual([]);
  });

  it('gives the same rows from the same world', async () => {
    const matches: Omit<CompletedMatch, 'show'>[] = [
      { sides: [[0], [1]], result: 0 },
      { sides: [[3], [0]], result: 1 },
      { sides: [[2], [0]], result: 'draw' },
    ];
    const first = await runRecords(matches);
    const second = await runRecords(matches);
    expect(first.rows.length).toBeGreaterThan(0);
    expect(second.rows).toEqual(first.rows);
  });
});

function row(
  index: number,
  result: MatchRecord['result'],
  date: string,
  seasonId: MatchRecord['seasonId'] = null,
): MatchRecord {
  return {
    id: testId('matchRecord', index),
    personId: testId('person', 1),
    promotionId: testId('promotion', 1),
    segmentId: testId('segment', index),
    date: parseGameDate(date),
    preShow: false,
    slot: 0,
    seasonId,
    result,
    opponentId: testId('person', 100 + index),
    titleId: null,
    divisionTitleIds: [] as TitleId[],
  };
}

describe('summariseRecords', () => {
  it('puts the streak and the last 5 in the right order', () => {
    const summary = summariseRecords([
      row(1, 'loss', '2026-01-01'),
      row(2, 'win', '2026-01-08'),
      row(3, 'win', '2026-01-15'),
      row(4, 'draw', '2026-01-22'),
      row(5, 'win', '2026-01-29'),
      row(6, 'win', '2026-02-05'),
      row(7, 'win', '2026-02-12'),
    ]);
    expect(summary).toMatchObject({ wins: 5, losses: 1, draws: 1 });
    // Newest three are wins; the draw before them ends the streak.
    expect(summary.streak).toEqual({ kind: 'win', count: 3 });
    expect(summary.last5.map((entry) => entry.date)).toEqual([
      '2026-02-12',
      '2026-02-05',
      '2026-01-29',
      '2026-01-22',
      '2026-01-15',
    ]);
    expect(summary.last5.map((entry) => entry.result)).toEqual([
      'win',
      'win',
      'win',
      'draw',
      'win',
    ]);
    expect(summary.beaten).toHaveLength(5);
    expect(summary.beaten[0]?.opponentId).toBe(testId('person', 107));
  });

  it('counts a losing streak, and none after a draw or with no matches', () => {
    expect(
      summariseRecords([
        row(1, 'win', '2026-01-01'),
        row(2, 'loss', '2026-01-02'),
        row(3, 'loss', '2026-01-03'),
      ]).streak,
    ).toEqual({ kind: 'loss', count: 2 });
    expect(
      summariseRecords([row(1, 'win', '2026-01-01'), row(2, 'draw', '2026-01-02')]).streak,
    ).toEqual({ kind: 'none', count: 0 });
    expect(summariseRecords([]).streak).toEqual({ kind: 'none', count: 0 });
  });

  it('orders matches on the same day by their place on the card, not by id', () => {
    const at = (index: number, result: MatchRecord['result'], preShow: boolean, slot: number) => ({
      ...row(index, result, '2026-01-01'),
      preShow,
      slot,
    });
    const summary = summariseRecords([
      at(1, 'loss', false, 2),
      at(2, 'draw', true, 0),
      at(3, 'win', false, 0),
    ]);
    expect(summary.last5.map((entry) => entry.result)).toEqual(['loss', 'win', 'draw']);
    expect(summary.streak).toEqual({ kind: 'loss', count: 1 });
  });
});

describe('rankings.divisionRecords: season and all-time', () => {
  it('splits this season from all-time', () => {
    const built = recordsWorld([], 2);
    const [older, current] = [...built.world.tables.seasons.values()].sort(
      (left, right) => left.number - right.number,
    );
    expect(current?.status).toBe('active');
    const personId = built.ids.people[0]!;
    const opponentId = built.ids.people[1]!;
    const stored = (
      index: number,
      result: MatchRecord['result'],
      seasonId: MatchRecord['seasonId'] = null,
    ) => ({
      ...row(index, result, '2026-02-04', seasonId),
      personId,
      promotionId: built.promotionId,
      opponentId,
      divisionTitleIds: [built.heavy],
    });
    const inserted = built.world.transact('records', (tx) => {
      tx.insert('matchRecords', { ...stored(1, 'loss', older?.id), id: tx.mintId('matchRecords') });
      tx.insert('matchRecords', {
        ...stored(2, 'win', current?.id),
        id: tx.mintId('matchRecords'),
      });
      tx.insert('matchRecords', {
        ...stored(3, 'win', current?.id),
        id: tx.mintId('matchRecords'),
      });
    });
    expect(inserted.ok).toBe(true);
    const engine = createEngine({
      state: initialEngineState(built.world),
      systems: [simSystem, workersSystem, rankingsSystem],
    });
    const result = engine.query(
      'rankings.divisionRecords',
      { personId, promotionId: built.promotionId },
      OMNISCIENT_VIEWER,
    );
    if (!result.ok) {
      throw new Error(JSON.stringify(result.reasons));
    }
    expect(result.data.seasonId).toBe(current?.id);
    expect(result.data.overall.season).toMatchObject({ wins: 2, losses: 0 });
    expect(result.data.overall.allTime).toMatchObject({ wins: 2, losses: 1 });
    const division = result.data.divisions.find((entry) => entry.titleId === built.heavy);
    expect(division?.season).toMatchObject({ wins: 2, losses: 0 });
    expect(division?.allTime).toMatchObject({ wins: 2, losses: 1 });
    expect(division?.allTime.streak).toEqual({ kind: 'win', count: 2 });

    // Asking for the older season counts only its match.
    const past = engine.query(
      'rankings.divisionRecords',
      { personId, promotionId: built.promotionId, seasonId: older?.id },
      OMNISCIENT_VIEWER,
    );
    expect(past.ok && past.data.overall.season).toMatchObject({ wins: 0, losses: 1 });
  });
});
