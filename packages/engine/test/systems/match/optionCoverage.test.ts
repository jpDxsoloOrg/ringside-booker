// Option effect coverage (MTCH7-01): every effect field of the stipulation, production note and match
// plan schemas is set to a non-neutral value by at least one shipped entry, so base content exercises
// every effect. (MTCH7-05 adds the second half: every field changes a traced result.)
// Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { NoteEntrySchema, type NoteEntry } from '../../../src/systems/match/catalog/notes';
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
  { path: 'crowd.factor', changes: (entry) => entry.crowd.factor !== 1 },
  { path: 'crowd.add', changes: (entry) => entry.crowd.add !== 0 },
  { path: 'workRate.factor', changes: (entry) => entry.workRate.factor !== 1 },
  { path: 'workRate.add', changes: (entry) => entry.workRate.add !== 0 },
  { path: 'durationShift', changes: (entry) => entry.durationShift !== 0 },
  { path: 'risk.injury', changes: (entry) => entry.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (entry) => entry.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (entry) => entry.risk.wear !== 1 },
  { path: 'styleFit.favoured', changes: (entry) => nonEmpty(entry.styleFit.favoured) },
  { path: 'styleFit.disfavoured', changes: (entry) => nonEmpty(entry.styleFit.disfavoured) },
  { path: 'traitReactions', changes: (entry) => nonEmpty(entry.traitReactions) },
  { path: 'promotionStyleFit', changes: (entry) => hasKeys(entry.promotionStyleFit) },
  { path: 'eligibility.minSides', changes: (entry) => entry.eligibility.minSides !== undefined },
  { path: 'eligibility.maxSides', changes: (entry) => entry.eligibility.maxSides !== undefined },
  {
    path: 'eligibility.minCompetitors',
    changes: (entry) => entry.eligibility.minCompetitors !== undefined,
  },
  {
    path: 'eligibility.maxCompetitors',
    changes: (entry) => entry.eligibility.maxCompetitors !== undefined,
  },
  {
    path: 'eligibility.matchTypeKeys',
    changes: (entry) => nonEmpty(entry.eligibility.matchTypeKeys ?? []),
  },
  { path: 'eligibility.minPush', changes: (entry) => entry.eligibility.minPush !== undefined },
  {
    path: 'finishRules.denyCategories',
    changes: (entry) => nonEmpty(entry.finishRules.denyCategories),
  },
  {
    path: 'finishRules.requireMethodKeys',
    changes: (entry) => nonEmpty(entry.finishRules.requireMethodKeys),
  },
  { path: 'expectsNotes', changes: (entry) => nonEmpty(entry.expectsNotes) },
  { path: 'excludes', changes: (entry) => nonEmpty(entry.excludes) },
];

const NOTE_LEAVES: readonly Leaf<NoteEntry>[] = [
  { path: 'crowd.add', changes: (entry) => entry.crowd.add !== 0 },
  { path: 'workRate.factor', changes: (entry) => entry.workRate.factor !== 1 },
  { path: 'workRate.add', changes: (entry) => entry.workRate.add !== 0 },
  { path: 'blendTowardCrowd', changes: (entry) => entry.blendTowardCrowd !== 0 },
  { path: 'longSlotPenalty', changes: (entry) => entry.longSlotPenalty !== 0 },
  { path: 'pyroCapped', changes: (entry) => entry.pyroCapped },
  { path: 'spotWorkers', changes: (entry) => entry.spotWorkers !== null },
  { path: 'risk.injury', changes: (entry) => entry.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (entry) => entry.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (entry) => entry.risk.wear !== 1 },
  { path: 'spotRisk.injury', changes: (entry) => entry.spotRisk.injury !== 1 },
  { path: 'spotRisk.fatigue', changes: (entry) => entry.spotRisk.fatigue !== 1 },
  { path: 'spotRisk.wear', changes: (entry) => entry.spotRisk.wear !== 1 },
  { path: 'keepItSafe', changes: (entry) => entry.keepItSafe },
  { path: 'baseCost', changes: (entry) => entry.baseCost > 0 },
  { path: 'excludes', changes: (entry) => nonEmpty(entry.excludes) },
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
  { path: 'statWeights', changes: (entry) => hasKeys(entry.statWeights) },
  ...PLAN_REQUIREMENT_KINDS.map((kind): Leaf<PlanEntry> => ({
    path: `requirements.${kind}`,
    changes: (entry) => usesRequirement(entry, kind),
  })),
  { path: 'durationFit.best', changes: (entry) => entry.durationFit.best.length < 3 },
  { path: 'durationFit.poorFactor', changes: (entry) => entry.durationFit.poorFactor < 1 },
  { path: 'durationFit.poorLabel', changes: (entry) => entry.durationFit.poorFactor < 1 },
  { path: 'promotionStyleFit', changes: (entry) => hasKeys(entry.promotionStyleFit) },
  { path: 'traitReactions', changes: (entry) => nonEmpty(entry.traitReactions) },
  { path: 'risk.injury', changes: (entry) => entry.risk.injury !== 1 },
  { path: 'risk.fatigue', changes: (entry) => entry.risk.fatigue !== 1 },
  { path: 'risk.wear', changes: (entry) => entry.risk.wear !== 1 },
  { path: 'reuse.lookbackShows', changes: (entry) => entry.reuse.lookbackShows > 0 },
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
    expect(topLevel(PLAN_LEAVES)).toEqual(effectFields(PlanEntrySchema.shape));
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
