/**
 * Match option records (MTCH7-01): the stipulations, production notes and match plans booking and
 * the Match lab offer on top of a match type.
 *
 * - A **stipulation** is a rule a match is booked under (hardcore, a steel cage, an endurance
 *   match): its crowd and work-rate effects, duration shift, risk, which ring styles and traits suit
 *   it and what it asks of the match.
 * - A **production note** is what the booker asks of a match (a major spot, a stunt, effects,
 *   "keep it safe"): effects, risk, money cost and the notes it cannot be booked with.
 * - A **match plan** is what the match is meant to be (a technical showcase, passing the torch):
 *   stat weights, requirements, duration fit and risk.
 *
 * Pack files hold keys without a prefix (`hardcore`). Fields that mean "no change" may be left out
 * of stipulations and notes; the loader fills them in. The snapshot (`meta.catalogs`) holds every
 * field, keyed by content key: `stipulation.hardcore`, `note.major-spot`, `plan.sprint`. Keys the
 * records name are pack references the loader checks: `expectsNotes` and a note's `excludes` name
 * notes, a stipulation's `excludes` names stipulations, `eligibility.matchTypeKeys` names match
 * types, `finishRules.requireMethodKeys` names methods and `notePresent.anyOf` names notes.
 *
 * A patch replaces a whole top-level field (it is a shallow merge): to change one number, write the
 * whole field, such as `"crowd": { "factor": 1.1, "add": 0 }`.
 *
 * Format doc: docs/design/data-packs.md, "Match option catalogs". Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { parseContentKey, type ContentKey } from '../../../core/content-key';
import type { Catalogs } from '../../../model/catalogs';
import { DURATION_CLASSES } from '../../../systems/match/slots';
import {
  NOTE_KEY_PREFIX,
  NoteCrowdSchema,
  NoteWorkRateSchema,
  SpotWorkersSchema,
  noteBaseCostSchema,
  noteBlendSchema,
  noteLongSlotPenaltySchema,
  refineNote,
  type NoteEntry,
} from '../../../systems/match/catalog/notes';
import {
  PLAN_KEY_PREFIX,
  PlanDurationFitSchema,
  PlanReuseSchema,
  PlanStatWeightsSchema,
  planRequirementSchema,
  refinePlanRequirements,
  type PlanEntry,
} from '../../../systems/match/catalog/plans';
import {
  STIPULATION_KEY_PREFIX,
  StipulationFinishRulesSchema,
  optionNameSchema,
  optionSummarySchema,
  refineStipulation,
  stipulationTagListSchema,
  type StipulationEntry,
} from '../../../systems/match/catalog/stipulations';
import {
  FactorAddSchema,
  NEUTRAL_FACTOR_ADD,
  NEUTRAL_RISK,
  PromotionStyleFitSchema,
  RiskSchema,
  StyleFitSchema,
  TraitReactionSchema,
  eligibilityBaseShape,
  optionDurationShiftSchema,
} from '../../../systems/match/catalog/optionParts';
import { defineRecordKind } from '../fields';
import {
  EACH_ELEMENT,
  keySchema,
  parseRef,
  refListSchema,
  type PackKey,
  type PackRef,
  type RecordReference,
} from '../keys';
import type { MergedRecords } from '../merge';

/** The content-key namespace of each option catalog. */
export const STIPULATION_CONTENT_PREFIX = STIPULATION_KEY_PREFIX;
export const NOTE_CONTENT_PREFIX = NOTE_KEY_PREFIX;
export const PLAN_CONTENT_PREFIX = PLAN_KEY_PREFIX;

/** The content key a stipulation is stored under: `hardcore` → `stipulation.hardcore`. */
export function stipulationContentKey(packKey: PackKey | string): ContentKey {
  return parseContentKey(`${STIPULATION_KEY_PREFIX}.${packKey}`);
}

/** The content key a production note is stored under: `major-spot` → `note.major-spot`. */
export function noteContentKey(packKey: PackKey | string): ContentKey {
  return parseContentKey(`${NOTE_KEY_PREFIX}.${packKey}`);
}

/** The content key a match plan is stored under: `sprint` → `plan.sprint`. */
export function planContentKey(packKey: PackKey | string): ContentKey {
  return parseContentKey(`${PLAN_KEY_PREFIX}.${packKey}`);
}

// The namespaces of the catalogs the option records point at (MTCH1's match types and methods).
const MATCH_TYPE_PREFIX = 'match';
const METHOD_PREFIX = 'method';

function keyOf(ref: PackRef): string {
  return parseRef(ref).key;
}

function contentKeysOf(refs: readonly PackRef[] | undefined, prefix: string): ContentKey[] {
  return (refs ?? []).map((ref) => parseContentKey(`${prefix}.${keyOf(ref)}`));
}

// ---------------------------------------------------------------------------------------------
// Records

const stipulationEligibilityRecordSchema = z.strictObject({
  ...eligibilityBaseShape,
  matchTypeKeys: refListSchema.optional(),
});

const stipulationFinishRulesRecordSchema = z.strictObject({
  denyCategories: StipulationFinishRulesSchema.shape.denyCategories.optional(),
  requireMethodKeys: refListSchema.optional(),
});

export const stipulationRecord = defineRecordKind(
  z.strictObject({
    key: keySchema,
    name: optionNameSchema,
    summary: optionSummarySchema,
    tags: stipulationTagListSchema.optional(),
    crowd: FactorAddSchema.optional(),
    workRate: FactorAddSchema.optional(),
    durationShift: optionDurationShiftSchema.optional(),
    risk: RiskSchema.optional(),
    styleFit: StyleFitSchema.optional(),
    traitReactions: z.array(TraitReactionSchema).optional(),
    promotionStyleFit: PromotionStyleFitSchema.optional(),
    eligibility: stipulationEligibilityRecordSchema.optional(),
    finishRules: stipulationFinishRulesRecordSchema.optional(),
    /** Notes this stipulation is built around, by note key. */
    expectsNotes: refListSchema.optional(),
    /** Stipulations that cannot be booked with this one, by stipulation key. */
    excludes: refListSchema.optional(),
  }),
  (record, context) => {
    refineStipulation(
      {
        styleFit: record.styleFit ?? { favoured: [], disfavoured: [] },
        traitReactions: record.traitReactions ?? [],
        eligibility: record.eligibility ?? {},
      },
      context,
    );
  },
);

export const noteRecord = defineRecordKind(
  z.strictObject({
    key: keySchema,
    name: optionNameSchema,
    summary: optionSummarySchema,
    crowd: NoteCrowdSchema.optional(),
    workRate: NoteWorkRateSchema.optional(),
    blendTowardCrowd: noteBlendSchema.optional(),
    longSlotPenalty: noteLongSlotPenaltySchema.optional(),
    pyroCapped: z.boolean().optional(),
    spotWorkers: SpotWorkersSchema.nullable().optional(),
    risk: RiskSchema.optional(),
    spotRisk: RiskSchema.optional(),
    keepItSafe: z.boolean().optional(),
    /** Whole currency units. */
    baseCost: noteBaseCostSchema.optional(),
    /** Notes that cannot be booked with this one, by note key. */
    excludes: refListSchema.optional(),
  }),
  (record, context) => {
    refineNote(
      { spotWorkers: record.spotWorkers ?? null, spotRisk: record.spotRisk ?? NEUTRAL_RISK },
      context,
    );
  },
);

export const matchPlanRecord = defineRecordKind(
  z.strictObject({
    key: keySchema,
    name: optionNameSchema,
    summary: optionSummarySchema,
    statWeights: PlanStatWeightsSchema,
    /** Left out = no requirements (a plan any card can use). */
    requirements: z
      .array(planRequirementSchema(refListSchema))
      .superRefine(refinePlanRequirements)
      .optional(),
    /** Left out = suits every slot. */
    durationFit: PlanDurationFitSchema.optional(),
    promotionStyleFit: PromotionStyleFitSchema.optional(),
    traitReactions: z.array(TraitReactionSchema).optional(),
    risk: RiskSchema.optional(),
    /** Always written out: `lookbackShows: 0` means the plan never decays. */
    reuse: PlanReuseSchema,
  }),
);

export type StipulationRecord = z.output<typeof stipulationRecord.full>;
export type NoteRecord = z.output<typeof noteRecord.full>;
export type MatchPlanRecord = z.output<typeof matchPlanRecord.full>;

// ---------------------------------------------------------------------------------------------
// Records to runtime entries, defaults filled in

/** A stipulation record as its runtime catalog entry. */
export function toStipulationDef(record: StipulationRecord): StipulationEntry {
  const eligibility = record.eligibility ?? {};
  const { matchTypeKeys, ...limits } = eligibility;
  return {
    key: stipulationContentKey(record.key),
    name: record.name,
    summary: record.summary,
    tags: [...(record.tags ?? [])],
    crowd: { ...(record.crowd ?? NEUTRAL_FACTOR_ADD) },
    workRate: { ...(record.workRate ?? NEUTRAL_FACTOR_ADD) },
    durationShift: record.durationShift ?? 0,
    risk: { ...(record.risk ?? NEUTRAL_RISK) },
    styleFit: {
      favoured: [...(record.styleFit?.favoured ?? [])],
      disfavoured: [...(record.styleFit?.disfavoured ?? [])],
    },
    traitReactions: (record.traitReactions ?? []).map((reaction) => ({ ...reaction })),
    promotionStyleFit: { ...(record.promotionStyleFit ?? {}) },
    eligibility: {
      ...limits,
      ...(matchTypeKeys === undefined
        ? {}
        : { matchTypeKeys: contentKeysOf(matchTypeKeys, MATCH_TYPE_PREFIX) }),
    },
    finishRules: {
      denyCategories: [...(record.finishRules?.denyCategories ?? [])],
      requireMethodKeys: contentKeysOf(record.finishRules?.requireMethodKeys, METHOD_PREFIX),
    },
    expectsNotes: contentKeysOf(record.expectsNotes, NOTE_KEY_PREFIX),
    excludes: contentKeysOf(record.excludes, STIPULATION_KEY_PREFIX),
  };
}

/** A production note record as its runtime catalog entry. */
export function toNoteDef(record: NoteRecord): NoteEntry {
  return {
    key: noteContentKey(record.key),
    name: record.name,
    summary: record.summary,
    crowd: { ...(record.crowd ?? { add: 0 }) },
    workRate: { ...(record.workRate ?? NEUTRAL_FACTOR_ADD) },
    blendTowardCrowd: record.blendTowardCrowd ?? 0,
    longSlotPenalty: record.longSlotPenalty ?? 0,
    pyroCapped: record.pyroCapped ?? false,
    spotWorkers:
      record.spotWorkers === undefined || record.spotWorkers === null
        ? null
        : { ...record.spotWorkers },
    risk: { ...(record.risk ?? NEUTRAL_RISK) },
    spotRisk: { ...(record.spotRisk ?? NEUTRAL_RISK) },
    keepItSafe: record.keepItSafe ?? false,
    baseCost: record.baseCost ?? 0,
    excludes: contentKeysOf(record.excludes, NOTE_KEY_PREFIX),
  };
}

const ANY_SLOT_FIT = {
  best: [...DURATION_CLASSES],
  poorFactor: 1,
  poorLabel: 'fits any slot',
} as const;

/** A match plan record as its runtime catalog entry. */
export function toMatchPlanDef(record: MatchPlanRecord): PlanEntry {
  return {
    key: planContentKey(record.key),
    name: record.name,
    summary: record.summary,
    statWeights: { ...record.statWeights },
    requirements: (record.requirements ?? []).map((requirement) =>
      requirement.kind === 'notePresent'
        ? { ...requirement, noteKeys: contentKeysOf(requirement.noteKeys, NOTE_KEY_PREFIX) }
        : { ...requirement },
    ),
    durationFit: {
      best: [...(record.durationFit?.best ?? ANY_SLOT_FIT.best)],
      poorFactor: record.durationFit?.poorFactor ?? ANY_SLOT_FIT.poorFactor,
      poorLabel: record.durationFit?.poorLabel ?? ANY_SLOT_FIT.poorLabel,
    },
    promotionStyleFit: { ...(record.promotionStyleFit ?? {}) },
    traitReactions: (record.traitReactions ?? []).map((reaction) => ({ ...reaction })),
    risk: { ...(record.risk ?? NEUTRAL_RISK) },
    reuse: { ...record.reuse },
  };
}

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function catalogOf<PackRecord, Def extends { readonly key: ContentKey }>(
  merged: ReadonlyMap<string, { readonly record: PackRecord }>,
  toDef: (record: PackRecord) => Def,
): Record<string, Def> | undefined {
  if (merged.size === 0) {
    return undefined;
  }
  const catalog: Record<string, Def> = {};
  for (const key of [...merged.keys()].sort(compareText)) {
    const entry = merged.get(key);
    if (entry !== undefined) {
      const def = toDef(entry.record);
      catalog[def.key] = def;
    }
  }
  return catalog;
}

/**
 * The option catalogs for `WorldMeta.catalogs`, from merged pack records. A kind no pack defines is
 * left out, so a world built without option packs reports `available: false` in `match.options`.
 */
export function optionCatalogsFromRecords(
  records: Pick<MergedRecords, 'stipulation' | 'productionNote' | 'matchPlan'>,
): Pick<Catalogs, 'stipulations' | 'productionNotes' | 'matchPlans'> {
  const stipulations = catalogOf(records.stipulation, toStipulationDef);
  const productionNotes = catalogOf(records.productionNote, toNoteDef);
  const matchPlans = catalogOf(records.matchPlan, toMatchPlanDef);
  return {
    ...(stipulations === undefined ? {} : { stipulations }),
    ...(productionNotes === undefined ? {} : { productionNotes }),
    ...(matchPlans === undefined ? {} : { matchPlans }),
  };
}

// ---------------------------------------------------------------------------------------------
// Reference fields. Keys are bare pack keys, so the loader checks them like any other reference.

export const stipulationReferences = [
  { path: ['expectsNotes', EACH_ELEMENT], target: 'productionNote' },
  { path: ['excludes', EACH_ELEMENT], target: 'stipulation' },
  { path: ['eligibility', 'matchTypeKeys', EACH_ELEMENT], target: 'matchType' },
  { path: ['finishRules', 'requireMethodKeys', EACH_ELEMENT], target: 'method' },
] as const satisfies readonly RecordReference[];

export const productionNoteReferences = [
  { path: ['excludes', EACH_ELEMENT], target: 'productionNote' },
] as const satisfies readonly RecordReference[];

export const matchPlanReferences = [
  { path: ['requirements', EACH_ELEMENT, 'noteKeys', EACH_ELEMENT], target: 'productionNote' },
] as const satisfies readonly RecordReference[];
