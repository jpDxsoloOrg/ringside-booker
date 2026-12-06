/**
 * `WorldBuilder`: a fluent way to build a valid game world in a test.
 *
 * ```ts
 * const { world, ids } = worldBuilder({ startDate: '2026-01-05' })
 *   .withGeography('mini')
 *   .withPromotion({ name: 'Test Promotion A' }, (promotion) =>
 *     promotion
 *       .withRoster(8)
 *       .withTitle({ name: 'Test Heavyweight Title' }, { holder: 0 })
 *       .withWeeklyShow({ name: 'Test Weekly', weekdays: [4] }),
 *   )
 *   .build();
 * ids.promotions.A; // the first promotion
 * ids.people[0]; // its first wrestler
 * ```
 *
 * The world is created with `createWorld(TABLES, meta, { idFactory, validateWrites })`, where the
 * ID factory is a fresh `TestIdSequence` (so every build mints the same IDs) and write validation
 * is on (see `write-validation.ts`). Every row goes in through one real transaction, so a world
 * the builder returns is one the write path accepted. Season 1 (active, starting on `startDate`,
 * `settings.season.lengthDays` long) is created unless `.withoutSeason()` is called.
 */

import {
  addDays,
  addYears,
  diffDays,
  parseGameDate,
  type GameDate,
  type Weekday,
} from '../../src/core/date';
import type { PromotionId } from '../../src/core/ids';
import type { Brand } from '../../src/model/entities/brand';
import type { DealTerms, DealTimeslot } from '../../src/model/entities/deal';
import type { Employment } from '../../src/model/entities/employment';
import type { EventDefinition } from '../../src/model/entities/event-definition';
import type { EventInstance } from '../../src/model/entities/event-instance';
import type { MatchOutcome } from '../../src/model/entities/segment';
import type { Person } from '../../src/model/entities/person';
import type { Network, NetworkCoverage, NetworkKind } from '../../src/model/entities/network';
import type { Promotion } from '../../src/model/entities/promotion';
import type { InjuryRecord } from '../../src/model/entities/injury';
import type { PromotionSnapshot } from '../../src/model/entities/promotion-snapshot';
import type { Storyline, StorylineSide } from '../../src/model/entities/storyline';
import type { Title } from '../../src/model/entities/title';
import type { RowOf } from '../../src/model/table-def';
import { TABLES, type GameTables, type GameWorld } from '../../src/model/tables';
import type { AnyId, TableKey, Tx } from '../../src/model/tx';
import { createWorld, type DeepReadonly } from '../../src/model/world';
import type { Catalogs, InjuryKind } from '../../src/model/catalogs';
import { WorldMetaSchema, type WorldMeta } from '../../src/model/world-meta';
import {
  buildRow,
  TEST_PLAYER_ID,
  TEST_START_DATE,
  TEST_WORLD_SETTINGS,
  type DeepPartial,
} from './builders/build-row';
import { aBrand, anEmployment, aPromotion, aPromotionSnapshot } from './builders/promotions';
import {
  aMatch,
  anEventDefinition,
  DEFAULT_METHOD_KEY,
  anEventInstance,
  aParticipant,
  aSeason,
  aTitle,
  aTitleReign,
  aStoryline,
} from './builders/creative';
import { aContinent, aCountry, aRegion } from './builders/geography';
import { aDeal, aNetwork } from './builders/media';
import { anInjury } from './builders/injury';
import { aPerson, DEFAULT_PERSON_AGE } from './builders/people';
import { TEST_CATALOGS } from './catalogs';
import { TEST_INJURY_CATALOG } from './injuries';
import { TestIdSequence } from './ids';
import { testWriteValidation } from './write-validation';

// ---------------------------------------------------------------------------------------------
// World metadata

/** Metadata overrides, with the two dates as plain `YYYY-MM-DD` strings. */
export type TestMetaOverrides = Omit<DeepPartial<WorldMeta>, 'startDate' | 'currentDate'> & {
  readonly startDate?: string;
  readonly currentDate?: string;
};

/**
 * World metadata for a test world: `Test World`, starting on `TEST_START_DATE` (and still on it
 * unless `currentDate` says otherwise), seed `test-seed`, `TEST_WORLD_SETTINGS`, and one player,
 * `player-1`. `daysSimulated` follows the two dates.
 */
export function aWorldMeta(overrides: TestMetaOverrides = {}): WorldMeta {
  const startDate =
    overrides.startDate === undefined ? TEST_START_DATE : parseGameDate(overrides.startDate);
  const currentDate =
    overrides.currentDate === undefined ? startDate : parseGameDate(overrides.currentDate);
  const defaults: WorldMeta = {
    worldName: 'Test World',
    startDate,
    currentDate,
    seed: 'test-seed',
    settings: TEST_WORLD_SETTINGS,
    players: [{ playerId: TEST_PLAYER_ID, displayName: 'Test Player 1' }],
    contentPacks: [],
    contentKeys: {},
    catalogs: {},
    daysSimulated: Math.max(0, diffDays(startDate, currentDate)),
  };
  return buildRow(WorldMetaSchema, 'aWorldMeta', defaults, {
    ...overrides,
    startDate,
    currentDate,
  });
}

// ---------------------------------------------------------------------------------------------
// IDs of the built world

export const PROMOTION_LABELS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

/** Promotions are labelled `A`, `B`, ... in the order they were added. */
export type PromotionLabel = (typeof PROMOTION_LABELS)[number];

/** The IDs of every row the builder inserted, per table, in insertion order. */
export type IdLists = { -readonly [Name in keyof GameTables]: RowOf<GameTables[Name]>['id'][] };

/** `ids.people[0]`, `ids.promotions.A`, ...: named handles on a built world's rows. */
export type WorldIds = Omit<IdLists, 'promotions'> & {
  readonly promotions: Partial<Record<PromotionLabel, PromotionId>>;
};

export interface BuiltWorld {
  readonly world: GameWorld;
  readonly ids: WorldIds;
}

function emptyIdLists(): IdLists {
  return {
    people: [],
    promotions: [],
    brands: [],
    employments: [],
    teams: [],
    stables: [],
    relationships: [],
    titles: [],
    titleReigns: [],
    eventDefinitions: [],
    eventInstances: [],
    segments: [],
    participants: [],
    storylines: [],
    seasons: [],
    continents: [],
    countries: [],
    regions: [],
    venues: [],
    networks: [],
    deals: [],
    mail: [],
    news: [],
    ledgerEntries: [],
    popularityShowChanges: [],
    aftermaths: [],
    promotionSnapshots: [],
    aiProfiles: [],
    aiDecisions: [],
    injuries: [],
    contractConcerns: [],
    negotiations: [],
    airings: [],
    drafts: [],
    draftPicks: [],
    trades: [],
    matchRecords: [],
  };
}

// ---------------------------------------------------------------------------------------------
// Build context

/** What a custom `.with(...)` step gets: the open transaction and the builder's bookkeeping. */
export interface BuildContext {
  readonly tx: Tx<GameTables>;
  /** The world's ID sequence. Pass it to the entity builders so their IDs and names follow on. */
  readonly sequence: TestIdSequence;
  /** The IDs inserted so far. */
  readonly ids: WorldIds;
  readonly meta: DeepReadonly<WorldMeta>;
  /** Inserts `row` and records its ID in `ids` (a promotion also gets the next label). */
  insert<Name extends TableKey<GameTables>>(
    table: Name,
    row: RowOf<GameTables[Name]>,
  ): RowOf<GameTables[Name]>;
}

class BuildState implements BuildContext {
  private readonly lists = emptyIdLists();
  private readonly promotionHandles: Partial<Record<PromotionLabel, PromotionId>> = {};

  constructor(
    readonly tx: Tx<GameTables>,
    readonly sequence: TestIdSequence,
  ) {}

  get meta(): DeepReadonly<WorldMeta> {
    return this.tx.view.meta;
  }

  get ids(): WorldIds {
    return { ...this.lists, promotions: this.promotionHandles };
  }

  insert<Name extends TableKey<GameTables>>(
    table: Name,
    row: RowOf<GameTables[Name]>,
  ): RowOf<GameTables[Name]> {
    const stored = this.tx.insert(table, row);
    const lists: Readonly<Record<string, AnyId[]>> = this.lists;
    lists[table]?.push(stored.id);
    const promotionId = table === 'promotions' ? this.lists.promotions.at(-1) : undefined;
    if (promotionId !== undefined) {
      const label = PROMOTION_LABELS[this.lists.promotions.length - 1];
      if (label === undefined) {
        throw new Error(
          `WorldBuilder labels at most ${String(PROMOTION_LABELS.length)} promotions`,
        );
      }
      this.promotionHandles[label] = promotionId;
    }
    return stored;
  }
}

// ---------------------------------------------------------------------------------------------
// Promotions

export interface RosterOptions {
  /** Overrides for the person at this roster index (counted across `withRoster` calls). */
  readonly person?: (rosterIndex: number) => DeepPartial<Person>;
  /** Overrides for that person's employment. */
  readonly employment?: (rosterIndex: number) => DeepPartial<Employment>;
}

export interface TitleHolding {
  /** Roster index (or indexes, for a tag or trios title) of the current champions. */
  readonly holder?: number | readonly number[];
  /** The day the current reign began. Defaults to the title's `introducedOn`. */
  readonly wonOn?: GameDate;
}

export interface StorylineCast {
  /** `[rosterIndex, side]` pairs, in stored order. Roster indexes count across `withRoster` calls. */
  readonly members: readonly (readonly [number, StorylineSide])[];
}

export interface WeeklyShow {
  readonly name?: string;
  /** 0 = Monday .. 6 = Sunday. Mondays when left out. */
  readonly weekdays?: readonly Weekday[];
}

/**
 * A broadcast deal for `PromotionBuilder.withDeal` (ECO8-01). Active from `startsOn` (the world's
 * start date) to `endsOn` (a year later).
 */
export interface DealPlan {
  /** The network: an index into `ids.networks`, or its name. Add networks before the promotion. */
  readonly network: number | string;
  /** The name of one of this promotion's shows, or left out for every televised show. */
  readonly show?: string;
  readonly timeslot?: DealTimeslot;
  readonly terms?: Partial<DealTerms>;
  readonly startsOn?: GameDate;
  readonly endsOn?: GameDate;
  /** The weekday it airs (0 = Monday); not tied to one when left out (ECO8-03). */
  readonly weekday?: Weekday;
  /** Aired live; live when left out (ECO8-03). */
  readonly live?: boolean;
}

/** Collects what to add to one promotion. Applied in a fixed order; see `addPromotion`. */
export class PromotionBuilder {
  readonly brands: DeepPartial<Brand>[] = [];
  readonly rosters: { readonly count: number; readonly options: RosterOptions }[] = [];
  readonly titles: { readonly overrides: DeepPartial<Title>; readonly holding: TitleHolding }[] =
    [];
  readonly shows: {
    readonly show: WeeklyShow;
    readonly overrides: DeepPartial<EventDefinition>;
  }[] = [];
  readonly storylines: {
    readonly fields: DeepPartial<Storyline>;
    readonly cast: StorylineCast;
  }[] = [];
  readonly deals: DealPlan[] = [];

  /** Adds a brand. The first brand is the flagship and gets the roster and the shows. */
  withBrand(overrides: DeepPartial<Brand> = {}): this {
    this.brands.push(overrides);
    return this;
  }

  /** Adds `count` wrestlers, each with an active employment with this promotion. */
  withRoster(count: number, options: RosterOptions = {}): this {
    this.rosters.push({ count, options });
    return this;
  }

  /** Adds a title; with a `holder`, also the current reign of those roster members. */
  withTitle(overrides: DeepPartial<Title> = {}, holding: TitleHolding = {}): this {
    this.titles.push({ overrides, holding });
    return this;
  }

  /** Adds a weekly show running from the world's start date. */
  withWeeklyShow(show: WeeklyShow = {}, overrides: DeepPartial<EventDefinition> = {}): this {
    this.shows.push({ show, overrides });
    return this;
  }

  /**
   * Adds a storyline of this promotion (CRTV3-01) with roster members on the given sides. It starts
   * on the world's start date with heat 50 and is active unless `fields` say otherwise.
   */
  withStoryline(fields: DeepPartial<Storyline>, cast: StorylineCast): this {
    this.storylines.push({ fields, cast });
    return this;
  }

  /** Adds an active broadcast deal (ECO8-01) with a network added before this promotion. */
  withDeal(deal: DealPlan): this {
    this.deals.push(deal);
    return this;
  }
}

function resolveNetwork(context: BuildState, network: number | string): Network['id'] {
  const id =
    typeof network === 'number'
      ? context.ids.networks[network]
      : context.ids.networks.find(
          (candidate) => context.tx.view.tables.networks.get(candidate)?.name === network,
        );
  if (id === undefined) {
    throw new Error(
      `WorldBuilder: withDeal names network ${String(network)}; add it with withNetwork first`,
    );
  }
  return id;
}

/**
 * Adds a promotion and what its builder collected, in this order: the promotion, its brands, its
 * roster (people, then their employments with the first brand), its titles and reigns, its shows,
 * its storylines, its deals.
 * People are based in the promotion's home region, which defaults to the world's first region.
 */
function addPromotion(
  context: BuildState,
  overrides: DeepPartial<Promotion>,
  plan: PromotionBuilder,
): void {
  const [firstRegionId] = context.ids.regions;
  if (firstRegionId === undefined) {
    throw new Error('WorldBuilder: call .withGeography() before .withPromotion()');
  }
  const { sequence } = context;
  const startDate = context.meta.startDate;
  const promotion = context.insert(
    'promotions',
    aPromotion({ homeRegionId: firstRegionId, ...overrides }, sequence),
  );

  const brandIds = plan.brands.map(
    (brandOverrides, priority) =>
      context.insert(
        'brands',
        aBrand({ promotionId: promotion.id, priority, ...brandOverrides }, sequence),
      ).id,
  );
  const flagshipBrandId = brandIds[0] ?? null;

  const roster: { readonly personId: Person['id']; readonly ringName: string }[] = [];
  for (const { count, options } of plan.rosters) {
    for (let i = 0; i < count; i += 1) {
      const rosterIndex = roster.length;
      const person = context.insert(
        'people',
        aPerson(
          {
            birthRegionId: promotion.homeRegionId,
            basedInRegionId: promotion.homeRegionId,
            birthDate: addYears(startDate, -DEFAULT_PERSON_AGE),
            ...options.person?.(rosterIndex),
          },
          sequence,
        ),
      );
      const employment = context.insert(
        'employments',
        anEmployment(
          {
            personId: person.id,
            promotionId: promotion.id,
            brandId: flagshipBrandId,
            offeredOn: startDate,
            startsOn: startDate,
            ringName: person.defaultRingName,
            ...options.employment?.(rosterIndex),
          },
          sequence,
        ),
      );
      roster.push({ personId: person.id, ringName: employment.ringName });
    }
  }

  for (const { overrides: titleOverrides, holding } of plan.titles) {
    const title = context.insert(
      'titles',
      aTitle({ promotionId: promotion.id, introducedOn: startDate, ...titleOverrides }, sequence),
    );
    if (holding.holder === undefined) {
      continue;
    }
    const holderIndexes = typeof holding.holder === 'number' ? [holding.holder] : holding.holder;
    const holders = holderIndexes.map((holderIndex) => {
      const member = roster[holderIndex];
      if (member === undefined) {
        throw new Error(
          `WorldBuilder: title ${title.name} names roster index ${String(holderIndex)}, but the roster has ${String(roster.length)} people`,
        );
      }
      return member;
    });
    context.insert(
      'titleReigns',
      aTitleReign(
        {
          titleId: title.id,
          holderIds: holders.map((holder) => holder.personId),
          holderNamesAtTime: holders.map((holder) => holder.ringName),
          wonOn: holding.wonOn ?? title.introducedOn,
        },
        sequence,
      ),
    );
  }

  const showIdsByName = new Map<string, EventDefinition['id']>();
  for (const { show, overrides: showOverrides } of plan.shows) {
    const definition = context.insert(
      'eventDefinitions',
      anEventDefinition(
        {
          promotionId: promotion.id,
          brandId: flagshipBrandId,
          activeFrom: startDate,
          recurrence: { kind: 'weekly', weekdays: [...(show.weekdays ?? [0])] },
          ...(show.name === undefined ? {} : { name: show.name }),
          ...showOverrides,
        },
        sequence,
      ),
    );
    showIdsByName.set(definition.name, definition.id);
  }

  for (const { fields, cast } of plan.storylines) {
    const members = cast.members.map(([rosterIndex, side]) => {
      const member = roster[rosterIndex];
      if (member === undefined) {
        throw new Error(
          `WorldBuilder: storyline names roster index ${String(rosterIndex)}, but the roster has ${String(roster.length)} people`,
        );
      }
      return { personId: member.personId, side };
    });
    context.insert(
      'storylines',
      aStoryline(
        { promotionId: promotion.id, startedOn: startDate, heat: 50, ...fields, members },
        sequence,
      ),
    );
  }

  for (const deal of plan.deals) {
    const eventDefinitionId = deal.show === undefined ? null : showIdsByName.get(deal.show);
    if (eventDefinitionId === undefined) {
      throw new Error(`WorldBuilder: withDeal names show ${String(deal.show)}, not one of ours`);
    }
    const startsOn = deal.startsOn ?? startDate;
    context.insert(
      'deals',
      aDeal(
        {
          networkId: resolveNetwork(context, deal.network),
          promotionId: promotion.id,
          eventDefinitionId,
          offeredOn: startsOn,
          startsOn,
          endsOn: deal.endsOn ?? addYears(startsOn, 1),
          ...(deal.timeslot === undefined ? {} : { timeslot: deal.timeslot }),
          ...(deal.terms === undefined ? {} : { terms: deal.terms }),
          ...(deal.weekday === undefined ? {} : { weekday: deal.weekday }),
          ...(deal.live === undefined ? {} : { live: deal.live }),
        },
        sequence,
      ),
    );
  }
}

// ---------------------------------------------------------------------------------------------
// Geography

/** The geography presets `withGeography` knows. */
export type GeographyPreset = 'mini';

/**
 * The mini geography: `Test Continent` with `Test Country North` and `Test Country South`, each
 * with two regions. Neighbours run in a line: North 1 - North 2 - South 1 - South 2.
 */
function addMiniGeography(context: BuildState): void {
  const { sequence } = context;
  const continent = context.insert(
    'continents',
    aContinent({ name: 'Test Continent', code: 'TCA' }, sequence),
  );
  const north = context.insert(
    'countries',
    aCountry(
      { continentId: continent.id, name: 'Test Country North', code: 'TNN', population: 3_000_000 },
      sequence,
    ),
  );
  const south = context.insert(
    'countries',
    aCountry(
      { continentId: continent.id, name: 'Test Country South', code: 'TNS', population: 2_000_000 },
      sequence,
    ),
  );
  // Mint the four IDs first: each region lists its neighbours when it is inserted.
  const regionPlans = [
    { countryId: north.id, name: 'Test Region North 1', population: 1_800_000, interest: 60 },
    { countryId: north.id, name: 'Test Region North 2', population: 1_200_000, interest: 50 },
    { countryId: south.id, name: 'Test Region South 1', population: 1_100_000, interest: 55 },
    { countryId: south.id, name: 'Test Region South 2', population: 900_000, interest: 40 },
  ].map((plan) => ({ ...plan, id: sequence.id('region') }));
  regionPlans.forEach((plan, index) => {
    const neighbourRegionIds = regionPlans
      .filter((_other, otherIndex) => Math.abs(otherIndex - index) === 1)
      .map((other) => other.id);
    context.insert(
      'regions',
      aRegion(
        {
          id: plan.id,
          countryId: plan.countryId,
          name: plan.name,
          population: plan.population,
          wrestlingInterest: plan.interest,
          neighbourRegionIds,
        },
        sequence,
      ),
    );
  });
}

// ---------------------------------------------------------------------------------------------
// The builder

type BuildStep = (context: BuildState) => void;

const GEOGRAPHY_PRESETS: Readonly<Record<GeographyPreset, BuildStep>> = {
  mini: addMiniGeography,
};

/**
 * A match that has been run, for `withCompletedMatch`. People are indexes into `ids.people`;
 * the show is an index into `ids.eventInstances`.
 */
export interface CompletedMatch {
  readonly show: number;
  /** The competitors of each side, side 0 first. */
  readonly sides: readonly (readonly number[])[];
  /** The winning side, `draw`, `noContest`, or null for a match with no result. */
  readonly result: number | 'draw' | 'noContest' | null;
  /** The slot in its section; the next free one when left out. */
  readonly slot?: number;
  readonly preShow?: boolean;
  /** Managers and seconds at ringside, by person index and side. */
  readonly ringside?: readonly { readonly person: number; readonly side: number }[];
  /** The segment score of its rating. Defaults to 60. */
  readonly score?: number;
  /** False leaves the segment unrated, as a match the show has not run yet. Defaults to true. */
  readonly run?: boolean;
}

function completedOutcome(result: CompletedMatch['result']): MatchOutcome | null {
  if (result === null) {
    return null;
  }
  if (result === 'draw' || result === 'noContest') {
    return { kind: result };
  }
  return { kind: 'win', winningSide: result, methodKey: DEFAULT_METHOD_KEY };
}

function requireIndexed<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) {
    throw new Error(`WorldBuilder: withCompletedMatch has no ${what} at index ${String(index)}`);
  }
  return value;
}

/** A network for `withNetwork` (ECO8-01). Covers every region of the world when left out. */
export interface NetworkPlan {
  readonly name?: string;
  readonly kind?: NetworkKind;
  readonly reachTier?: number;
  readonly coverage?: Partial<NetworkCoverage>;
  /** Anything else on the row (`status`, `closedOn`, `ownerPromotionId`, ...). */
  readonly overrides?: DeepPartial<Network>;
}

export class WorldBuilder {
  private readonly steps: BuildStep[] = [];
  private seasonCount = 1;
  private catalogs: Catalogs | null = null;
  private injuries: readonly InjuryKind[] | null = null;

  constructor(private readonly metaOverrides: TestMetaOverrides = {}) {}

  /** Adds a preset geography. Call it before adding promotions. */
  withGeography(preset: GeographyPreset): this {
    this.steps.push(GEOGRAPHY_PRESETS[preset]);
    return this;
  }

  /**
   * Adds a network (ECO8-01), launched long before the start date. Its id is the next
   * `ids.networks` entry; deals name it by that index or by its name.
   */
  withNetwork(plan: NetworkPlan = {}): this {
    this.steps.push((context) => {
      const coverage: NetworkCoverage = {
        continentIds: [],
        countryIds: [],
        regionIds: plan.coverage === undefined ? [...context.ids.regions] : [],
        ...plan.coverage,
      };
      context.insert(
        'networks',
        aNetwork(
          {
            ...(plan.name === undefined ? {} : { name: plan.name }),
            ...(plan.kind === undefined ? {} : { kind: plan.kind }),
            ...(plan.reachTier === undefined ? {} : { reachTier: plan.reachTier }),
            launchedOn: addYears(context.meta.startDate, -10),
            ...plan.overrides,
            coverage,
          },
          context.sequence,
        ),
      );
    });
    return this;
  }

  /** Adds a promotion; `configure` adds its brands, roster, titles and shows. */
  withPromotion(
    overrides: DeepPartial<Promotion> = {},
    configure?: (promotion: PromotionBuilder) => unknown,
  ): this {
    const plan = new PromotionBuilder();
    configure?.(plan);
    this.steps.push((context) => {
      addPromotion(context, overrides, plan);
    });
    return this;
  }

  /**
   * Creates `count` back-to-back seasons from the start date, each `settings.season.lengthDays`
   * long; all but the last are completed. The default is one active season.
   */
  withSeasons(count: number): this {
    this.seasonCount = count;
    return this;
  }

  /**
   * Puts catalogs on the world's metadata, as a new game snapshots them from the packs. The
   * default is `TEST_CATALOGS`, the shipped base catalogs. Without this call `catalogs` is `{}`.
   */
  withCatalogs(catalogs: Catalogs = TEST_CATALOGS): this {
    this.catalogs = catalogs;
    return this;
  }

  /**
   * Puts an injury catalog on the world's metadata (`meta.catalogs.injuries`, keyed by content
   * key), alongside any `withCatalogs` ones. The default is `TEST_INJURY_CATALOG`.
   */
  withInjuryCatalog(entries: readonly InjuryKind[] = TEST_INJURY_CATALOG): this {
    this.injuries = entries;
    return this;
  }

  /** Leaves the seasons table empty, as a world still being set up has it. */
  withoutSeason(): this {
    return this.withSeasons(0);
  }

  /**
   * Adds one dated show for promotion `label` (default `A`), held in the world's first region. The
   * show is a scheduled one-off on the start date unless `overrides` say otherwise; its id is
   * `ids.eventInstances` in the order shows were added.
   */
  withEventInstance(overrides: DeepPartial<EventInstance> = {}, label: PromotionLabel = 'A'): this {
    this.steps.push((context) => {
      const promotionId = context.ids.promotions[label];
      const [regionId] = context.ids.regions;
      if (promotionId === undefined || regionId === undefined) {
        throw new Error(
          `WorldBuilder: withEventInstance needs promotion ${label} and a geography added first`,
        );
      }
      context.insert(
        'eventInstances',
        anEventInstance(
          { promotionId, regionId, date: context.meta.startDate, ...overrides },
          context.sequence,
        ),
      );
    });
    return this;
  }

  /**
   * Adds a match with its result to show `match.show` (added with `withEventInstance` first),
   * rated as if show night had run it. Its id is the next `ids.segments` entry.
   */
  withCompletedMatch(match: CompletedMatch): this {
    this.steps.push((context) => {
      const eventInstanceId = requireIndexed(context.ids.eventInstances, match.show, 'show');
      const score = match.score ?? 60;
      const segment = context.insert(
        'segments',
        aMatch(
          {
            eventInstanceId,
            preShow: match.preShow ?? false,
            ...(match.slot === undefined ? {} : { slot: match.slot }),
            outcome: completedOutcome(match.result),
            rating:
              match.run === false
                ? null
                : {
                    score,
                    stars: 2.5,
                    workRate: score,
                    crowd: score,
                    expectation: 50,
                    traceId: null,
                  },
          },
          context.sequence,
        ),
      );
      const add = (person: number, side: number, role: 'competitor' | 'ringside') => {
        context.insert(
          'participants',
          aParticipant(
            {
              segmentId: segment.id,
              personId: requireIndexed(context.ids.people, person, 'person'),
              side,
              role,
            },
            context.sequence,
          ),
        );
      };
      match.sides.forEach((people, side) => {
        for (const person of people) {
          add(person, side, 'competitor');
        }
      });
      for (const second of match.ringside ?? []) {
        add(second.person, second.side, 'ringside');
      }
    });
    return this;
  }

  /**
   * Adds promotion history rows (DAY2-01) for promotion `promotionKey`, one per entry in order.
   * Each row is `aPromotionSnapshot` with the promotion filled in; ids follow the world's sequence.
   */
  withPromotionSnapshots(
    promotionKey: PromotionLabel,
    rows: readonly DeepPartial<PromotionSnapshot>[],
  ): this {
    this.steps.push((context) => {
      const promotionId = context.ids.promotions[promotionKey];
      if (promotionId === undefined) {
        throw new Error(
          `WorldBuilder: withPromotionSnapshots needs promotion ${promotionKey} added first`,
        );
      }
      for (const row of rows) {
        context.insert(
          'promotionSnapshots',
          aPromotionSnapshot({ ...row, promotionId }, context.sequence),
        );
      }
    });
    return this;
  }

  /**
   * Adds an injury row (WRK6-03) for the person at `personIndex` (in the order people were added),
   * as `health.injure` would leave it: `anInjury` with the person filled in and, for a current
   * injury (`returnedOn` null, the default), the matching `person.injury` pointer set too.
   */
  withInjury(personIndex: number, overrides: DeepPartial<InjuryRecord> = {}): this {
    this.steps.push((context) => {
      const personId = context.ids.people[personIndex];
      if (personId === undefined) {
        throw new Error(
          `WorldBuilder: withInjury has no person at index ${String(personIndex)}; add people first`,
        );
      }
      const row = context.insert(
        'injuries',
        anInjury({ ...overrides, personId }, context.sequence),
      );
      if (row.returnedOn === null) {
        context.tx.update('people', personId, {
          injury: {
            kindKey: row.kindKey,
            bodyPart: row.bodyPart,
            since: row.since,
            expectedReturn: row.expectedReturn,
            canWorkAngles: row.canWorkAngles,
          },
        });
      }
    });
    return this;
  }

  /** Runs a custom step inside the build transaction, after the steps added before it. */
  with(label: string, step: (context: BuildContext) => void): this {
    this.steps.push((context) => {
      try {
        step(context);
      } catch (error: unknown) {
        throw new Error(`WorldBuilder step "${label}" failed`, { cause: error });
      }
    });
    return this;
  }

  private metaCatalogs(base: Catalogs): Catalogs {
    const catalogs = this.catalogs ?? base;
    if (this.injuries === null) {
      return catalogs;
    }
    const injuries = Object.fromEntries(
      [...this.injuries]
        .sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0))
        .map((kind) => [kind.key, kind]),
    );
    return { ...catalogs, injuries };
  }

  /** Builds a new world. Every call returns an identical, independent world. */
  build(): BuiltWorld {
    const baseMeta = aWorldMeta(this.metaOverrides);
    const meta = { ...baseMeta, catalogs: this.metaCatalogs(baseMeta.catalogs) };
    const sequence = new TestIdSequence();
    const world = createWorld(TABLES, meta, {
      idFactory: sequence,
      validateWrites: testWriteValidation(),
    });
    const result = world.transact('build test world', (tx) => {
      const context = new BuildState(tx, sequence);
      this.addSeasons(context);
      for (const step of this.steps) {
        step(context);
      }
      return context.ids;
    });
    if (!result.ok) {
      throw new Error(`WorldBuilder could not build the world: ${result.error.message}`, {
        cause: result.error,
      });
    }
    return { world, ids: result.value };
  }

  private addSeasons(context: BuildState): void {
    const { startDate, settings } = context.meta;
    const lengthDays = settings.season.lengthDays;
    for (let number = 1; number <= this.seasonCount; number += 1) {
      const seasonStart = addDays(startDate, (number - 1) * lengthDays);
      context.insert(
        'seasons',
        aSeason(
          {
            number,
            startDate: seasonStart,
            endDate: addDays(seasonStart, lengthDays - 1),
            status: number === this.seasonCount ? 'active' : 'completed',
          },
          context.sequence,
        ),
      );
    }
  }
}

/** Starts a world builder. Dates are `YYYY-MM-DD`; the start date defaults to `TEST_START_DATE`. */
export function worldBuilder(meta: TestMetaOverrides = {}): WorldBuilder {
  return new WorldBuilder(meta);
}
