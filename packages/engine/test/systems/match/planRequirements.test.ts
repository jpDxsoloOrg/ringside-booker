// Plan requirement checks (MTCH7-05). Design: docs/design/match-options.md#plan-requirements
import { describe, expect, it } from 'vitest';
import { parseContentKey, type ContentKey } from '../../../src/core/content-key';
import { addYears, parseGameDate, type GameDate } from '../../../src/core/date';
import type { PersonId } from '../../../src/core/ids';
import type { Employment } from '../../../src/model/entities/employment';
import type { Person } from '../../../src/model/entities/person';
import type { RelationshipBond } from '../../../src/model/entities/relationship';
import type { PlanRequirement } from '../../../src/model/option-catalogs/plans';
import {
  NOT_ON_ROSTER,
  NO_HISTORY_DETAIL,
  checkRequirement,
  type PlanCastMember,
  type PlanRequirementCheck,
  type PlanRequirementContext,
} from '../../../src/systems/match';
import { aRelationship } from '../../support/builders/promotions';
import { TEST_START_DATE, type DeepPartial } from '../../support/builders/build-row';
import { testId } from '../../support/ids';
import { expectSerialisable, expectTraceContains, expectTraceReplays } from '../../support/trace';
import {
  worldBuilder,
  type PromotionBuilder,
  type WorldBuilder,
} from '../../support/world-builder';

const REGION = testId('region', 1);
const FORMAT = { slots: 6, preShowSlots: 2 };

interface Worker {
  readonly person?: DeepPartial<Person>;
  readonly employment?: DeepPartial<Employment>;
}

interface Setup {
  /** Roster of promotion A, by index. */
  readonly roster: readonly Worker[];
  /** How many people are on promotion B's roster only (their indexes follow A's roster). */
  readonly elsewhere?: number;
  /** More for promotion A, after its roster (a storyline). */
  readonly promotionA?: (promotion: PromotionBuilder) => unknown;
  readonly extra?: (builder: WorldBuilder) => WorldBuilder;
  readonly noteKeys?: readonly ContentKey[];
}

function setUp(setup: Setup) {
  let builder = worldBuilder()
    .withGeography('mini')
    .withPromotion({}, (promotion) => {
      promotion.withRoster(setup.roster.length, {
        person: (index) => setup.roster[index]?.person ?? {},
        employment: (index) => setup.roster[index]?.employment ?? {},
      });
      setup.promotionA?.(promotion);
    });
  if (setup.elsewhere !== undefined) {
    const count = setup.elsewhere;
    builder = builder.withPromotion({}, (promotion) => promotion.withRoster(count));
  }
  const { world, ids } = (setup.extra ?? ((same) => same))(builder).build();
  const promotionId = ids.promotions.A;
  if (promotionId === undefined) throw new Error('no promotion A');
  expect(ids.regions[0]).toBe(REGION);
  const person = (index: number): PersonId => {
    const id = ids.people[index];
    if (id === undefined) throw new Error(`no person ${String(index)}`);
    return id;
  };
  const context: PlanRequirementContext = {
    read: world,
    promotionId,
    date: TEST_START_DATE,
    regionId: REGION,
    noteKeys: setup.noteKeys ?? [],
  };
  /** `sides` of person indexes, side 0 first. */
  const cast = (sides: readonly (readonly number[])[]): PlanCastMember[] =>
    sides.flatMap((people, side) => people.map((index) => ({ personId: person(index), side })));
  return { world, ids, context, cast, person };
}

function check(
  req: PlanRequirement,
  setup: Setup,
  sides: readonly (readonly number[])[] = [[0], [1]],
): PlanRequirementCheck {
  const built = setUp(setup);
  const result = checkRequirement(req, built.cast(sides), built.context);
  expectTraceReplays(result.factor);
  expectSerialisable(result);
  expectTraceContains(result.factor, { kind: 'decision', label: req.label });
  return result;
}

const sized = (heightCm: number, weightKg: number): Worker => ({ person: { heightCm, weightKg } });
const aged = (years: number): Worker => ({
  person: { birthDate: addYears(TEST_START_DATE, -years) },
});
const pushed = (push: Employment['push']): Worker => ({ employment: { push } });
const styled = (style: Person['style']): Worker => ({ person: { style } });
const popular = (popularity: number): Worker => ({
  person: { regionalPop: { [REGION]: popularity } },
});

describe('checkRequirement: sizeGap', () => {
  const req: PlanRequirement = {
    kind: 'sizeGap',
    label: 'A real size gap',
    missedFactor: 0.8,
    minHeightGapCm: 20,
    minWeightGapKg: 40,
  };

  it('is met at exactly the height gap', () => {
    const result = check(req, { roster: [sized(183, 100), sized(163, 100)] });
    expect(result).toMatchObject({ kind: 'sizeGap', met: true });
    expect(result.detail).toBe('Height gap 20 cm (needs 20) or weight gap 0 kg (needs 40)');
    expect(result.factor.value).toBe(1);
  });

  it('is met by the weight gap alone', () => {
    const result = check(req, { roster: [sized(183, 100), sized(183, 140)] });
    expect(result.met).toBe(true);
  });

  it('is missed one short of both gaps, with the missed factor', () => {
    const result = check(req, { roster: [sized(183, 100), sized(164, 139)] });
    expect(result.met).toBe(false);
    expect(result.detail).toBe('Height gap 19 cm (needs 20) or weight gap 39 kg (needs 40)');
    expect(result.factor.value).toBe(0.8);
  });

  it('only measures opponents, never partners', () => {
    const result = check(req, { roster: [sized(202, 156), sized(163, 74), sized(200, 150)] }, [
      [0, 1],
      [2],
    ]);
    // 163 vs 200 is the largest gap across the ring: 37 cm, 76 kg.
    expect(result.detail).toBe('Height gap 37 cm (needs 20) or weight gap 76 kg (needs 40)');
    const partners = check(req, { roster: [sized(202, 156), sized(163, 74), sized(183, 100)] }, [
      [0, 1],
      [],
      [],
    ]);
    expect(partners.met).toBe(false);
  });

  it('only shows the gaps the requirement asks for', () => {
    const heightOnly: PlanRequirement = { ...req, minWeightGapKg: 0 };
    const result = check(heightOnly, { roster: [sized(202, 156), sized(163, 74)] });
    expect(result.detail).toBe('Height gap 39 cm (needs 20)');
  });
});

describe('checkRequirement: pushGap', () => {
  const req: PlanRequirement = {
    kind: 'pushGap',
    label: 'A star and someone coming up',
    missedFactor: 0.7,
    minSteps: 2,
  };

  it('is met at exactly the steps asked', () => {
    const result = check(req, { roster: [pushed('mainEvent'), pushed('midCard')] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe('Push gap 2 steps (needs 2)');
  });

  it('is missed one step short', () => {
    const result = check(req, { roster: [pushed('upperCard'), pushed('midCard')] });
    expect(result.met).toBe(false);
    expect(result.detail).toBe('Push gap 1 step (needs 2)');
    expect(result.factor.value).toBe(0.7);
  });

  it('leaves out a worker who is not on the roster', () => {
    const built = setUp({ roster: [pushed('mainEvent')], elsewhere: 1 });
    const name = built.world.tables.people.require(built.person(1)).defaultRingName;
    const result = checkRequirement(req, built.cast([[0], [1]]), built.context);
    expect(result.met).toBe(false);
    expect(result.detail).toBe(`Push gap 0 steps (needs 2); left out, ${NOT_ON_ROSTER}: ${name}`);
    expectTraceReplays(result.factor);
  });

  it('measures enhancement as rank 0', () => {
    const result = check(
      { ...req, minSteps: 4 },
      { roster: [pushed('mainEvent'), pushed('enhancement')] },
    );
    expect(result.met).toBe(true);
  });
});

describe('checkRequirement: ageGap', () => {
  const req: PlanRequirement = {
    kind: 'ageGap',
    label: 'A veteran and a youngster',
    missedFactor: 0.75,
    minYears: 10,
  };

  it('is met at exactly the years asked', () => {
    const result = check(req, { roster: [aged(40), aged(30)] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe('Age gap 10 years (needs 10)');
  });

  it('is missed one year short', () => {
    const result = check(req, { roster: [aged(39), aged(30)] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(0.75);
  });
});

describe('checkRequirement: heavyweights', () => {
  const req: PlanRequirement = {
    kind: 'heavyweights',
    label: 'Two heavyweights',
    missedFactor: 0.8,
    minWeightKg: 115,
  };

  it('is met when every competitor is at the weight', () => {
    const result = check(req, { roster: [sized(190, 115), sized(190, 130)] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe(
      '2 competitors, the lightest 115 kg (needs at least 2, each 115 kg or more)',
    );
  });

  it('is missed one kilogram short', () => {
    const result = check(req, { roster: [sized(190, 114), sized(190, 130)] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(0.8);
  });

  it('needs at least two competitors', () => {
    const result = check(req, { roster: [sized(190, 130)] }, [[0]]);
    expect(result.met).toBe(false);
  });
});

describe('checkRequirement: styles', () => {
  const req: PlanRequirement = {
    kind: 'styles',
    label: 'Two technical wrestlers',
    missedFactor: 1,
    metFactor: 1.1,
    anyOf: ['technician', 'grappler'],
    minCount: 2,
  };

  it('is met at exactly the count, with the style bonus', () => {
    const result = check(req, { roster: [styled('technician'), styled('grappler')] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe('2 competitors with a suiting style (needs 2)');
    expect(result.factor.value).toBe(1.1);
  });

  it('is missed one short, with no penalty', () => {
    const result = check(req, { roster: [styled('technician'), styled('brawler')] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(1);
  });

  it('never penalises a missed style, whatever the catalog says', () => {
    const result = check({ ...req, missedFactor: 0.5 }, { roster: [styled('brawler'), {}] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(1);
  });
});

describe('checkRequirement: distinctStyles', () => {
  const req: PlanRequirement = {
    kind: 'distinctStyles',
    label: 'A clash of styles',
    missedFactor: 1,
    metFactor: 1.05,
    minCount: 2,
  };

  it('is met at exactly the count', () => {
    const result = check(req, { roster: [styled('technician'), styled('brawler')] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe('2 different styles (needs 2)');
    expect(result.factor.value).toBe(1.05);
  });

  it('is missed one short, with no penalty', () => {
    const result = check(req, { roster: [styled('brawler'), styled('brawler')] });
    expect(result.met).toBe(false);
    expect(result.detail).toBe('1 different style (needs 2)');
    expect(result.factor.value).toBe(1);
  });
});

describe('checkRequirement: starPower', () => {
  const req: PlanRequirement = {
    kind: 'starPower',
    label: 'Two stars',
    missedFactor: 0.85,
    minCount: 2,
    minPopularity: 70,
  };

  it('is met at exactly the popularity', () => {
    const result = check(req, { roster: [popular(70), popular(75)] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe('2 competitors with popularity 70 or more here (needs 2)');
  });

  it('is missed one point short', () => {
    const result = check(req, { roster: [popular(69), popular(75)] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(0.85);
  });
});

describe('checkRequirement: history', () => {
  const req: PlanRequirement = {
    kind: 'history',
    label: 'Bad blood',
    missedFactor: 0.6,
    recentShows: 2,
  };
  const DAY_1: GameDate = parseGameDate('2025-12-01');
  const DAY_2: GameDate = parseGameDate('2025-12-08');
  const DAY_3: GameDate = parseGameDate('2025-12-15');

  /** Three completed shows before the start date; the two opponents met on `meetingShow`. */
  function withShows(meetingShow: number, sides: readonly (readonly number[])[] = [[0], [1]]) {
    return (builder: WorldBuilder) =>
      builder
        .withEventInstance({ date: DAY_1, status: 'completed', format: FORMAT })
        .withEventInstance({ date: DAY_2, status: 'completed', format: FORMAT })
        .withEventInstance({ date: DAY_3, status: 'completed', format: FORMAT })
        .withCompletedMatch({ show: meetingShow, sides, result: 0 });
  }

  it('is met by a shared active storyline', () => {
    const result = check(req, {
      roster: [{}, {}],
      promotionA: (promotion) =>
        promotion.withStoryline(
          { name: 'Feud' },
          {
            members: [
              [0, 'face'],
              [1, 'heel'],
            ],
          },
        ),
    });
    expect(result.met).toBe(true);
    expect(result.detail).toMatch(/share a storyline$/);
  });

  it('is not met by an ended storyline', () => {
    const result = check(req, {
      roster: [{}, {}],
      promotionA: (promotion) =>
        promotion.withStoryline(
          { name: 'Old feud', status: 'ended', endedOn: TEST_START_DATE },
          {
            members: [
              [0, 'face'],
              [1, 'heel'],
            ],
          },
        ),
    });
    expect(result.met).toBe(false);
  });

  /** Persons 0 and 1 hold `bond`. */
  const withBond =
    (bond: RelationshipBond) =>
    (builder: WorldBuilder): WorldBuilder =>
      builder.with(bond, (context) => {
        const [personAId, personBId] = context.ids.people;
        if (personAId === undefined || personBId === undefined) {
          throw new Error('add the roster first');
        }
        context.insert(
          'relationships',
          aRelationship({ personAId, personBId, bonds: [bond] }, context.sequence),
        );
      });

  it('is met by a rivals bond', () => {
    const result = check(req, { roster: [{}, {}], extra: withBond('rivals') });
    expect(result.met).toBe(true);
    expect(result.detail).toMatch(/are rivals$/);
  });

  it('is not met by a friendship', () => {
    const result = check(req, { roster: [{}, {}], extra: withBond('friends') });
    expect(result.met).toBe(false);
  });

  it('is met by a meeting on one of the last `recentShows` shows', () => {
    const result = check(req, { roster: [{}, {}], extra: withShows(1) });
    expect(result.met).toBe(true);
    expect(result.detail).toMatch(/met in the last 2 shows$/);
  });

  it('is missed when they last met just outside the lookback', () => {
    const result = check(req, { roster: [{}, {}], extra: withShows(0) });
    expect(result.met).toBe(false);
    expect(result.detail).toBe(`${NO_HISTORY_DETAIL} (last 2 shows)`);
    expect(result.factor.value).toBe(0.6);
  });

  it('is missed when they were partners, not opponents', () => {
    const result = check(req, { roster: [{}, {}, {}], extra: withShows(2, [[0, 1], [2]]) }, [
      [0],
      [1],
    ]);
    expect(result.met).toBe(false);
  });

  it('is missed with no history at all', () => {
    const result = check(req, { roster: [{}, {}] });
    expect(result.met).toBe(false);
  });
});

describe('checkRequirement: notePresent', () => {
  const PYRO = parseContentKey('note.pyro');
  const TABLES = parseContentKey('note.table-spot');
  const req: PlanRequirement = {
    kind: 'notePresent',
    label: 'Something to see',
    missedFactor: 0.9,
    noteKeys: [PYRO, TABLES],
  };

  it('is met when any listed note is on the match', () => {
    const result = check(req, { roster: [{}, {}], noteKeys: [TABLES] });
    expect(result.met).toBe(true);
    expect(result.detail).toBe(`${TABLES} is on the match`);
  });

  it('is missed with none of them', () => {
    const result = check(req, { roster: [{}, {}], noteKeys: [] });
    expect(result.met).toBe(false);
    expect(result.factor.value).toBe(0.9);
  });
});
