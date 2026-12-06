/**
 * The stipulation catalog (MTCH7-01): rules a match can be booked under (hardcore, a steel cage, an
 * endurance match). A stipulation is structured data: every effect is a typed field with a range.
 *
 * The runtime entry holds every field filled in and content keys for every key it names
 * (`stipulation.hardcore`, `note.major-spot`, `method.submission`). Pack files hold bare keys and may
 * leave out the fields that mean "no change"; the record schema is in
 * `persistence/packs/records/options.ts`.
 *
 * Catalog numbers are content, owned by a pack author. Global scales and caps are tunables (later
 * MTCH7 tickets). Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { zName } from '../../../model/entities/entity-refinements';
import { zContentKey } from '../../../model/primitives';
import {
  FactorAddSchema,
  OPTION_NAME_MAX_LENGTH,
  OPTION_SUMMARY_MAX_LENGTH,
  PromotionStyleFitSchema,
  RiskSchema,
  StyleFitSchema,
  TraitReactionSchema,
  eligibilityBaseShape,
  optionDurationShiftSchema,
  refineEligibility,
  refineStyleFit,
  refineTraitReactions,
  uniqueKeys,
} from './optionParts';

/** The content-key namespace of stipulations: `stipulation.hardcore`. */
export const STIPULATION_KEY_PREFIX = 'stipulation';

/** What a stipulation is about, for the lab's filters and chips. */
export const STIPULATION_TAGS = [
  'weapons',
  'hardcore',
  'technical',
  'endurance',
  'spectacle',
  'comedy',
] as const;
export type StipulationTag = (typeof STIPULATION_TAGS)[number];

export const stipulationTagListSchema = uniqueKeys(z.enum(STIPULATION_TAGS));

export const stipulationKeySchema = zContentKey.refine(
  (key) => key.startsWith(`${STIPULATION_KEY_PREFIX}.`),
  { message: `must be a stipulation content key starting with "${STIPULATION_KEY_PREFIX}."` },
);

export const optionNameSchema = zName(OPTION_NAME_MAX_LENGTH);
export const optionSummarySchema = zName(OPTION_SUMMARY_MAX_LENGTH);

/** The shape a stipulation's eligibility, `refineStipulation` reads. */
export interface StipulationShapeForCheck {
  readonly styleFit: z.infer<typeof StyleFitSchema>;
  readonly traitReactions: readonly z.infer<typeof TraitReactionSchema>[];
  readonly eligibility: {
    readonly minSides?: number | undefined;
    readonly maxSides?: number | undefined;
    readonly minCompetitors?: number | undefined;
    readonly maxCompetitors?: number | undefined;
  };
}

/**
 * The cross-field rules of a stipulation, shared by the runtime entry and the pack record:
 * `favoured` and `disfavoured` are disjoint, `minSides ≤ maxSides` and a trait appears once.
 */
export function refineStipulation(
  entry: StipulationShapeForCheck,
  context: z.RefinementCtx,
): void {
  refineStyleFit(entry.styleFit, context);
  refineEligibility(entry.eligibility, context);
  refineTraitReactions(entry.traitReactions, context);
}

/** What a stipulation needs of a match before it can be booked. Keys are content keys. */
export const StipulationEligibilitySchema = z.strictObject({
  ...eligibilityBaseShape,
  matchTypeKeys: uniqueKeys(zContentKey).optional(),
});

/** How a stipulation limits how a match may end. `denyCategories` are finish categories. */
export const StipulationFinishRulesSchema = z.strictObject({
  denyCategories: uniqueKeys(z.string().min(1)),
  requireMethodKeys: uniqueKeys(zContentKey),
});

export const StipulationEntrySchema = z
  .strictObject({
    key: stipulationKeySchema,
    name: optionNameSchema,
    /** One line of player text, at most 160 characters. */
    summary: optionSummarySchema,
    tags: stipulationTagListSchema,
    crowd: FactorAddSchema,
    workRate: FactorAddSchema,
    /** Moves the slot's duration class one step shorter (-1) or longer (+1). */
    durationShift: optionDurationShiftSchema,
    risk: RiskSchema,
    styleFit: StyleFitSchema,
    traitReactions: z.array(TraitReactionSchema),
    promotionStyleFit: PromotionStyleFitSchema,
    eligibility: StipulationEligibilitySchema,
    finishRules: StipulationFinishRulesSchema,
    /** Production notes this stipulation is built around (note content keys). */
    expectsNotes: uniqueKeys(zContentKey),
    /** Stipulations that cannot be booked with this one (stipulation content keys). */
    excludes: uniqueKeys(zContentKey),
  })
  .superRefine(refineStipulation);

export type StipulationEntry = z.infer<typeof StipulationEntrySchema>;

/** One stipulation catalog: entries by content key. */
export const StipulationCatalogSchema = z.record(zContentKey, StipulationEntrySchema);
