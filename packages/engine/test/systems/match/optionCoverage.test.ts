// Option effect coverage (MTCH7-01): every effect field of the stipulation, production note and match
// plan schemas is set to a non-neutral value by at least one shipped entry, so base content exercises
// every effect. (MTCH7-05 adds the second half: every field changes a traced result.)
// Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import {
  NoteEntrySchema,
  type NoteEntry,
} from '../../../src/systems/match/catalog/notes';
import {
  PLAN_REQUIREMENT_KINDS,
  PlanEntrySchema,
  type PlanEntry,
  type PlanRequirementKind,
} from '../../../src/systems/match/catalog/plans';
import {
  StipulationEntrySchema,
  type StipulationEntry,
} from '../../../src/systems/match/catalog/stipulations';
import { TEST_CATALOGS } from '../../support/catalogs';

interface Leaf<Entry> {
  /** The field path, such as `crowd.factor`. */
  readonly path: string;
  /** True when the entry sets the field to something other than "no change". */
  readonly changes: (entry: Entry) => boolean;
}

const nonEmpty = (list: readonly unknown[]): boolean => list.length > 0;
const hasKeys = (record: object): boolean => Object.keys(record).length > 0;

const STIPULATION_LEAVES: readonly Leaf<StipulationEntry>[] = [
  { path: 'crowd.factor', changes: (e) => e.crowd.factor !== 1 },
  { path: 'crowd.add', changes: (e) => e.crowd.add !== 0 },
  { path: 'workRate.factor', changes: (e) => e.workRate.factor !== 1 },
  { path: 'workRate.add', changes: (e) => e.workRate.add !== 0 },
  { path: 'durationShift', changes: (e) => e.durationShift !== 0 },
  { path: 'risk.injury', changes: (e) => e.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (e) => e.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (e) => e.risk.wear !== 1 },
  { path: 'styleFit.favoured', changes: (e) => nonEmpty(e.styleFit.favoured) },
  { path: 'styleFit.disfavoured', changes: (e) => nonEmpty(e.styleFit.disfavoured) },
  { path: 'traitReactions', changes: (e) => nonEmpty(e.traitReactions) },
  { path: 'promotionStyleFit', changes: (e) => hasKeys(e.promotionStyleFit) },
  { path: 'eligibility.minSides', changes: (e) => e.eligibility.minSides !== undefined },
  { path: 'eligibility.maxSides', changes: (e) => e.eligibility.maxSides !== undefined },
  {
    path: 'eligibility.minCompetitors',
    changes: (e) => e.eligibility.minCompetitors !== undefined,
  },
  {
    path: 'eligibility.maxCompetitors',
    changes: (e) => e.eligibility.maxCompetitors !== undefined,
  },
  {
    path: 'eligibility.matchTypeKeys',
    changes: (e) => nonEmpty(e.eligibility.matchTypeKeys ?? []),
  },
  { path: 'eligibility.minPush', changes: (e) => e.eligibility.minPush !== undefined },
  { path: 'finishRules.denyCategories', changes: (e) => nonEmpty(e.finishRules.denyCategories) },
  {
    path: 'finishRules.requireMethodKeys',
    changes: (e) => nonEmpty(e.finishRules.requireMethodKeys),
  },
  { path: 'expectsNotes', changes: (e) => nonEmpty(e.expectsNotes) },
  { path: 'excludes', changes: (e) => nonEmpty(e.excludes) },
];

const NOTE_LEAVES: readonly Leaf<NoteEntry>[] = [
  { path: 'crowd.add', changes: (e) => e.crowd.add !== 0 },
  { path: 'workRate.factor', changes: (e) => e.workRate.factor !== 1 },
  { path: 'workRate.add', changes: (e) => e.workRate.add !== 0 },
  { path: 'blendTowardCrowd', changes: (e) => e.blendTowardCrowd !== 0 },
  { path: 'longSlotPenalty', changes: (e) => e.longSlotPenalty !== 0 },
  { path: 'pyroCapped', changes: (e) => e.pyroCapped },
  { path: 'spotWorkers', changes: (e) => e.spotWorkers !== null },
  { path: 'risk.injury', changes: (e) => e.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (e) => e.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (e) => e.risk.wear !== 1 },
  { path: 'spotRisk.injury', changes: (e) => e.spotRisk.injury !== 1 },
  { path: 'spotRisk.fatigue', changes: (e) => e.spotRisk.fatigue !== 1 },
  { path: 'spotRisk.wear', changes: (e) => e.spotRisk.wear !== 1 },
  { path: 'keepItSafe', changes: (e) => e.keepItSafe },
  { path: 'baseCost', changes: (e) => e.baseCost > 0 },
  { path: 'excludes', changes: (e) => nonEmpty(e.excludes) },
];

/** Whether a plan holds a requirement of a kind that rewards or penalises something. */
function usesRequirement(plan: PlanEntry, kind: PlanRequirementKind): boolean {
  return plan.requirements.some((requirement) => {
    if (requirement.kind !== kind) {
      return false;
    }
    return requirement.kind === 'styles' || requirement.kind === 'distinctStyles'
      ? requirement.metFactor > 1
      : requirement.missedFactor < 1;
  });
}

const PLAN_LEAVES: readonly Leaf<PlanEntry>[] = [
  { path: 'statWeights', changes: (e) => hasKeys(e.statWeights) },
  ...PLAN_REQUIREMENT_KINDS.map(
    (kind): Leaf<PlanEntry> => ({
      path: `requirements.${kind}`,
      changes: (e) => usesRequirement(e, kind),
    }),
  ),
  { path: 'durationFit.best', changes: (e) => e.durationFit.best.length < 3 },
  { path: 'durationFit.poorFactor', changes: (e) => e.durationFit.poorFactor < 1 },
  { path: 'durationFit.poorLabel', changes: (e) => e.durationFit.poorFactor < 1 },
  { path: 'promotionStyleFit', changes: (e) => hasKeys(e.promotionStyleFit) },
  { path: 'traitReactions', changes: (e) => nonEmpty(e.traitReactions) },
  { path: 'risk.injury', changes: (e) => e.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (e) => e.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (e) => e.risk.wear !== 1 },
  { path: 'reuse.lookbackShows', changes: (e) => e.reuse.lookbackShows > 0 },
];

/** The top-level fields of a schema that are not effects. */
const NOT_EFFECTS = ['key', 'name', 'summary', 'tags'];

function topLevel(leaves: readonly Leaf<never>[]): string[] {
  return [...new Set(leaves.map((leaf) => leaf.path.split('.')[0] ?? ''))].sort();
}

function effectFields(shape: object): string[] {
  return Object.keys(shape)
    .filter((field) => !NOT_EFFECTS.includes(field))
    .sort();
}

describe('every effect field of the option schemas', () => {
  it('is listed here, so a new schema field cannot dodge the coverage check', () => {
    expect(topLevel(STIPULATION_LEAVES)).toEqual(effectFields(StipulationEntrySchema.shape));
    expect(topLevel(NOTE_LEAVES)).toEqual(effectFields(NoteEntrySchema.shape));
    expect(topLevel(PLAN_LEAVES)).toEqual(
      effectFields(PlanEntrySchema.shape),
    );
  });

  it.each(STIPULATION_LEAVES.map((leaf) => [leaf.path, leaf] as const))(
    'stipulation %s is set by a shipped entry',
    (_path, leaf) => {
      const entries = Object.values(TEST_CATALOGS.stipulations ?? {});
      expect(entries.some((entry) => leaf.changes(entry))).toBe(true);
    },
  );

  it.each(NOTE_LEAVES.map((leaf) => [leaf.path, leaf] as const))(
    'note %s is set by a shipped entry',
    (_path, leaf) => {
      const entries = Object.values(TEST_CATALOGS.productionNotes ?? {});
      expect(entries.some((entry) => leaf.changes(entry))).toBe(true);
    },
  );

  it.each(PLAN_LEAVES.map((leaf) => [leaf.path, leaf] as const))(
    'plan %s is set by a shipped entry',
    (_path, leaf) => {
      const entries = Object.values(TEST_CATALOGS.matchPlans ?? {});
      expect(entries.some((entry) => leaf.changes(entry))).toBe(true);
    },
  );
});
