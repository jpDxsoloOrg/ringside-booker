/**
 * The building blocks the three option catalogs share (MTCH7-01): stipulations, production notes
 * and match plans. Every effect is a typed field with a range, never a free-text modifier string, so
 * a spelling that drifts is a schema error instead of a modifier that quietly never fires.
 *
 * Ring styles, traits, pushes and promotion styles come from the model; they are never declared
 * again here. Style rule (owner, 2026-11-12): a style that suits a match earns a bonus and a style
 * that does not earns nothing. Nothing in these schemas can state a style penalty.
 *
 * Import rule: this folder is imported by `model/catalogs.ts`, which `model/world-meta.ts` loads. It
 * may import only zod, `model/primitives` and leaf modules that do not lead back to either file
 * (`entities/push`, `entities/promotion-style`, `entities/person`, `entities/participant`,
 * `entities/entity-refinements`, `duration-class`). It must never import from `systems/`, and never
 * from `entities/employment` (that one imports the brand and world tables and closes a cycle).
 *
 * Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { hasDuplicates } from '../entities/entity-refinements';
import { MAX_SIDE } from '../entities/participant';
import { RingStyleSchema, TraitKeySchema } from '../entities/person';
import { PromotionStyleSchema } from '../entities/promotion-style';
import { PushSchema } from '../entities/push';

/** Range of a crowd or work-rate factor. */
export const OPTION_FACTOR_MIN = 0.5;
export const OPTION_FACTOR_MAX = 1.5;
/** Range of a whole-step crowd or work-rate effect. */
export const OPTION_ADD_MIN = -10;
export const OPTION_ADD_MAX = 10;
/** Range of a risk dial (injury, fatigue, wear); 1 is neutral. */
export const OPTION_RISK_MAX = 4;
/** Range of a promotion style fit; 1 is neutral. */
export const OPTION_PROMOTION_FIT_MAX = 2;
/** Longest player summary of an option. */
export const OPTION_SUMMARY_MAX_LENGTH = 160;
/** Longest option name. */
export const OPTION_NAME_MAX_LENGTH = 40;
/** Longest player label of a plan requirement. */
export const OPTION_LABEL_MAX_LENGTH = 80;

export const optionFactorSchema = z.number().min(OPTION_FACTOR_MIN).max(OPTION_FACTOR_MAX);
export const optionAddSchema = z.number().min(OPTION_ADD_MIN).max(OPTION_ADD_MAX);
export const optionRiskDialSchema = z.number().min(0).max(OPTION_RISK_MAX);

/** `-1`, `0` or `1` slot duration steps. */
export const optionDurationShiftSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]);

/** A factor and a whole-step effect: `{ factor: 1, add: 0 }` changes nothing. */
export const FactorAddSchema = z.strictObject({
  factor: optionFactorSchema,
  add: optionAddSchema,
});

/** How much a match's injury, fatigue and wear risk is scaled; 1 changes nothing. */
export const RiskSchema = z.strictObject({
  injury: optionRiskDialSchema,
  fatigue: optionRiskDialSchema,
  wear: optionRiskDialSchema,
});

export type OptionRisk = z.infer<typeof RiskSchema>;
export type OptionFactorAdd = z.infer<typeof FactorAddSchema>;

export const NEUTRAL_RISK: OptionRisk = { injury: 1, fatigue: 1, wear: 1 };
export const NEUTRAL_FACTOR_ADD: OptionFactorAdd = { factor: 1, add: 0 };

const styleListSchema = z
  .array(RingStyleSchema)
  .refine((styles) => !hasDuplicates(styles), { message: 'Each style may appear only once' });

/**
 * Ring styles that suit an option. A favoured style earns a bonus; a disfavoured one is simply
 * neutral (it earns none). Never a penalty.
 */
export const StyleFitSchema = z.strictObject({
  favoured: styleListSchema,
  disfavoured: styleListSchema,
});

export type OptionStyleFit = z.infer<typeof StyleFitSchema>;

/** A trait that loves the option (a bonus) or refuses it (a penalty; this is not a style). */
export const TraitReactionSchema = z.strictObject({
  traitKey: TraitKeySchema,
  reaction: z.enum(['loves', 'refuses']),
});

export type TraitReaction = z.infer<typeof TraitReactionSchema>;

/** Each trait may appear once. */
export function refineTraitReactions(
  reactions: readonly TraitReaction[],
  context: z.RefinementCtx,
  path: readonly (string | number)[] = ['traitReactions'],
): void {
  const seen = new Set<string>();
  reactions.forEach((reaction, index) => {
    if (seen.has(reaction.traitKey)) {
      context.addIssue({
        code: 'custom',
        message: `trait ${reaction.traitKey} appears more than once`,
        path: [...path, index, 'traitKey'],
      });
    }
    seen.add(reaction.traitKey);
  });
}

/** How well each promotion style takes to an option, 0..2; a style left out reads as 1. */
export const PromotionStyleFitSchema = z.partialRecord(
  PromotionStyleSchema,
  z.number().min(0).max(OPTION_PROMOTION_FIT_MAX),
);

export type OptionPromotionStyleFit = z.infer<typeof PromotionStyleFitSchema>;

/** Fewest and most sides and competitors an eligibility rule may state. */
export const ELIGIBILITY_SIDES_MIN = 2;
export const ELIGIBILITY_SIDES_MAX = MAX_SIDE + 1;
export const ELIGIBILITY_COMPETITORS_MIN = 1;
export const ELIGIBILITY_COMPETITORS_MAX = 100;

const sidesSchema = z.number().int().min(ELIGIBILITY_SIDES_MIN).max(ELIGIBILITY_SIDES_MAX);
const competitorsSchema = z
  .number()
  .int()
  .min(ELIGIBILITY_COMPETITORS_MIN)
  .max(ELIGIBILITY_COMPETITORS_MAX);

/** The eligibility fields that do not hold keys; the keys differ between pack and runtime. */
export const eligibilityBaseShape = {
  minSides: sidesSchema.optional(),
  maxSides: sidesSchema.optional(),
  minCompetitors: competitorsSchema.optional(),
  maxCompetitors: competitorsSchema.optional(),
  minPush: PushSchema.optional(),
} as const;

/** The eligibility rules whose order must hold. */
export interface EligibilityRangeShape {
  readonly minSides?: number | undefined;
  readonly maxSides?: number | undefined;
  readonly minCompetitors?: number | undefined;
  readonly maxCompetitors?: number | undefined;
}

/** `minSides ≤ maxSides` and `minCompetitors ≤ maxCompetitors`. */
export function refineEligibility(
  eligibility: EligibilityRangeShape,
  context: z.RefinementCtx,
  path: readonly (string | number)[] = ['eligibility'],
): void {
  if (
    eligibility.minSides !== undefined &&
    eligibility.maxSides !== undefined &&
    eligibility.maxSides < eligibility.minSides
  ) {
    context.addIssue({
      code: 'custom',
      message: 'must be at least minSides',
      path: [...path, 'maxSides'],
    });
  }
  if (
    eligibility.minCompetitors !== undefined &&
    eligibility.maxCompetitors !== undefined &&
    eligibility.maxCompetitors < eligibility.minCompetitors
  ) {
    context.addIssue({
      code: 'custom',
      message: 'must be at least minCompetitors',
      path: [...path, 'maxCompetitors'],
    });
  }
}

/** Adds an issue for each style in both lists. */
export function refineStyleFit(
  styleFit: OptionStyleFit,
  context: z.RefinementCtx,
  path: readonly (string | number)[] = ['styleFit'],
): void {
  for (const style of styleFit.favoured) {
    if (styleFit.disfavoured.includes(style)) {
      context.addIssue({
        code: 'custom',
        message: `style ${style} is both favoured and disfavoured`,
        path: [...path, 'disfavoured'],
      });
    }
  }
}

/** A list of content keys, each once. */
export function uniqueKeys<Item extends z.ZodType<string>>(item: Item) {
  return z
    .array(item)
    .refine((keys) => !hasDuplicates(keys), { message: 'Each key may appear only once' });
}
