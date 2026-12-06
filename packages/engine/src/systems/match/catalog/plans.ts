/**
 * The match plan catalog (MTCH7-01): what a match is meant to be (a technical showcase, a sprint, a
 * size mismatch, passing the torch). A plan folds the older ideas of "purpose" and "story" into one
 * concept.
 *
 * Structured data: weights, requirement kinds and factors are typed fields with ranges. Style rule
 * (owner, 2026-11-12): a style that suits a plan earns a bonus (`metFactor`), and a style that does
 * not earns nothing. A style requirement therefore always has `missedFactor` 1; the schema refuses
 * anything else. Penalties stay for things that are not style (a trait that refuses, a plan the
 * match cannot meet such as a size gap).
 *
 * Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { hasDuplicates, zName } from '../../../model/entities/entity-refinements';
import { RingStyleSchema } from '../../../model/entities/person';
import { zContentKey } from '../../../model/primitives';
import { DURATION_CLASSES } from '../slots';
import {
  OPTION_LABEL_MAX_LENGTH,
  PromotionStyleFitSchema,
  RiskSchema,
  TraitReactionSchema,
  refineTraitReactions,
  uniqueKeys,
} from './optionParts';
import { optionNameSchema, optionSummarySchema } from './stipulations';

/** The content-key namespace of match plans: `plan.sprint`. */
export const PLAN_KEY_PREFIX = 'plan';

/** The attributes a plan may weight. */
export const PLAN_STATS = [
  'ringwork',
  'psychology',
  'stamina',
  'safety',
  'athleticism',
  'charisma',
  'presence',
] as const;
export type PlanStat = (typeof PLAN_STATS)[number];

export const PLAN_STAT_WEIGHT_MAX = 3;
/** Most a met style requirement may reward. */
export const PLAN_MET_FACTOR_MAX = 1.5;
/** Longest `durationFit.poorLabel`. */
export const PLAN_POOR_LABEL_MAX_LENGTH = 60;
/** Most shows a plan's reuse lookback may reach back. 0 = the plan never decays. */
export const PLAN_LOOKBACK_MAX = 20;

export const planKeySchema = zContentKey.refine((key) => key.startsWith(`${PLAN_KEY_PREFIX}.`), {
  message: `must be a plan content key starting with "${PLAN_KEY_PREFIX}."`,
});

/** Stat weights, 0..3, at least one above 0. A stat left out reads as 0. */
export const PlanStatWeightsSchema = z
  .partialRecord(z.enum(PLAN_STATS), z.number().min(0).max(PLAN_STAT_WEIGHT_MAX))
  .refine((weights) => Object.values(weights).some((weight) => (weight ?? 0) > 0), {
    message: 'at least one stat weight must be above 0',
  });

const labelSchema = zName(OPTION_LABEL_MAX_LENGTH);
const missedFactorSchema = z.number().min(0).max(1);
const metFactorSchema = z.number().min(1).max(PLAN_MET_FACTOR_MAX);

/** The requirement kinds a plan may state, as the `kind` values. */
export const PLAN_REQUIREMENT_KINDS = [
  'sizeGap',
  'pushGap',
  'ageGap',
  'heavyweights',
  'styles',
  'distinctStyles',
  'starPower',
  'history',
  'notePresent',
] as const;
export type PlanRequirementKind = (typeof PLAN_REQUIREMENT_KINDS)[number];

/** The requirement kinds that are about ring styles: they reward a fit and never penalise a miss. */
export const STYLE_REQUIREMENT_KINDS = [
  'styles',
  'distinctStyles',
] as const satisfies readonly PlanRequirementKind[];

/**
 * The requirement union. `noteKeys` is the schema of `notePresent.anyOf`: a list of note content
 * keys in the runtime catalog, a list of note references in a pack record.
 */
export function planRequirementSchema<NoteKeys extends z.ZodType<readonly string[]>>(
  noteKeys: NoteKeys,
) {
  return z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('sizeGap'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      /** Height gap between the two sides' biggest and smallest, in centimetres. 0 = not asked. */
      minHeightGapCm: z.number().int().min(0).max(100),
      /** Weight gap in kilograms. 0 = not asked. Either gap met is enough. */
      minWeightGapKg: z.number().int().min(0).max(200),
    }),
    z.strictObject({
      kind: z.literal('pushGap'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      /** Steps between the pushes of the two sides, 1..4. */
      minSteps: z.number().int().min(1).max(4),
    }),
    z.strictObject({
      kind: z.literal('ageGap'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      minYears: z.number().int().min(1).max(40),
    }),
    z.strictObject({
      kind: z.literal('heavyweights'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      minWeightKg: z.number().int().min(60).max(250),
    }),
    z.strictObject({
      kind: z.literal('styles'),
      label: labelSchema,
      /** Must be 1: a style that does not suit the plan earns no bonus and no penalty. */
      missedFactor: missedFactorSchema,
      /** The bonus when the requirement is met, 1..1.5. */
      metFactor: metFactorSchema,
      anyOf: z
        .array(RingStyleSchema)
        .min(1)
        .refine((styles) => !hasDuplicates(styles), { message: 'Each style may appear only once' }),
      minCount: z.number().int().min(1).max(6),
    }),
    z.strictObject({
      kind: z.literal('distinctStyles'),
      label: labelSchema,
      /** Must be 1: see `styles`. */
      missedFactor: missedFactorSchema,
      metFactor: metFactorSchema,
      minCount: z.number().int().min(2).max(6),
    }),
    z.strictObject({
      kind: z.literal('starPower'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      minCount: z.number().int().min(1).max(6),
      minPopularity: z.number().int().min(0).max(100),
    }),
    z.strictObject({
      kind: z.literal('history'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      /** The two sides met in the last this-many shows. */
      recentShows: z.number().int().min(1).max(20),
    }),
    z.strictObject({
      kind: z.literal('notePresent'),
      label: labelSchema,
      missedFactor: missedFactorSchema,
      /**
       * Met when any of these notes is on the match. Named `noteKeys`, not `anyOf` like the style
       * requirement, so the pack reference check can tell the two apart.
       */
      noteKeys: noteKeys.refine((keys) => keys.length > 0, { message: 'list at least one note' }),
    }),
  ]);
}

/** The shape `refinePlanRequirements` reads. */
export interface PlanRequirementShapeForCheck {
  readonly kind: PlanRequirementKind;
  readonly missedFactor: number;
  readonly minHeightGapCm?: number;
  readonly minWeightGapKg?: number;
}

/**
 * The rules across a plan's requirements: a style requirement never penalises (`missedFactor` 1),
 * and a size gap asks for a height gap or a weight gap.
 */
export function refinePlanRequirements(
  requirements: readonly PlanRequirementShapeForCheck[],
  context: z.RefinementCtx,
): void {
  requirements.forEach((requirement, index) => {
    if (
      (STYLE_REQUIREMENT_KINDS as readonly string[]).includes(requirement.kind) &&
      requirement.missedFactor !== 1
    ) {
      context.addIssue({
        code: 'custom',
        message: 'a style requirement never penalises: missedFactor must be 1',
        path: [index, 'missedFactor'],
      });
    }
    if (
      requirement.kind === 'sizeGap' &&
      (requirement.minHeightGapCm ?? 0) === 0 &&
      (requirement.minWeightGapKg ?? 0) === 0
    ) {
      context.addIssue({
        code: 'custom',
        message: 'a size gap needs minHeightGapCm or minWeightGapKg above 0',
        path: [index],
      });
    }
  });
}

/** How a plan fits the slot's duration class. */
export const PlanDurationFitSchema = z.strictObject({
  /** The duration classes the plan suits best; any other class is a poor fit. */
  best: uniqueKeys(z.enum(DURATION_CLASSES)).refine((classes) => classes.length > 0, {
    message: 'list at least one duration class',
  }),
  /** Factor for a poor fit, 0..1. 1 = no effect. */
  poorFactor: z.number().min(0).max(1),
  /** Player text for the poor fit, such as "poor fit for a short slot". */
  poorLabel: zName(PLAN_POOR_LABEL_MAX_LENGTH),
});

/** How quickly repeating a plan wears it out. */
export const PlanReuseSchema = z.strictObject({
  /** Shows to look back over; 0 means the plan never decays. */
  lookbackShows: z.number().int().min(0).max(PLAN_LOOKBACK_MAX),
});

export const PlanEntrySchema = z.strictObject({
  key: planKeySchema,
  name: optionNameSchema,
  summary: optionSummarySchema,
  statWeights: PlanStatWeightsSchema,
  requirements: z
    .array(planRequirementSchema(z.array(zContentKey)))
    .superRefine(refinePlanRequirements),
  durationFit: PlanDurationFitSchema,
  promotionStyleFit: PromotionStyleFitSchema,
  traitReactions: z.array(TraitReactionSchema).superRefine((reactions, context) => {
    refineTraitReactions(reactions, context, []);
  }),
  risk: RiskSchema,
  reuse: PlanReuseSchema,
});

export type PlanEntry = z.infer<typeof PlanEntrySchema>;
export type PlanRequirement = PlanEntry['requirements'][number];

/** One plan catalog: entries by content key. */
export const PlanCatalogSchema = z.record(zContentKey, PlanEntrySchema);
