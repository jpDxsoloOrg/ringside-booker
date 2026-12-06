/**
 * The production note catalog (MTCH7-01): what a booker asks of a match on top of its rules (a major
 * spot, a stunt, an elaborate entrance, special effects, "let it get chaotic", "keep it safe").
 *
 * Structured data: every effect is a typed field with a range. `baseCost` is whole currency units;
 * convert with `fromWhole` (`core/money.ts`) where money is needed.
 *
 * Import rule: see `parts.ts`. Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { zContentKey } from '../primitives';
import { FactorAddSchema, RiskSchema, optionAddSchema, uniqueKeys } from './parts';
import { optionNameSchema, optionSummarySchema } from './stipulations';

/** The content-key namespace of production notes: `note.major-spot`. */
export const NOTE_KEY_PREFIX = 'note';

/** Most a note may cost, in whole currency units. */
export const NOTE_BASE_COST_MAX = 10_000_000;
/** Range of a note's `blendTowardCrowd`. */
export const NOTE_BLEND_MAX = 1;
/** Range of a note's `longSlotPenalty`, in whole steps. */
export const NOTE_LONG_SLOT_PENALTY_MAX = 20;
/** Range of how many workers a note's spot involves. */
export const NOTE_SPOT_WORKERS_MIN = 1;
export const NOTE_SPOT_WORKERS_MAX = 4;

export const noteKeySchema = zContentKey.refine((key) => key.startsWith(`${NOTE_KEY_PREFIX}.`), {
  message: `must be a note content key starting with "${NOTE_KEY_PREFIX}."`,
});

const spotWorkerCountSchema = z
  .number()
  .int()
  .min(NOTE_SPOT_WORKERS_MIN)
  .max(NOTE_SPOT_WORKERS_MAX);

/** How many of the match's workers a spot or stunt involves. */
export const SpotWorkersSchema = z.strictObject({
  min: spotWorkerCountSchema,
  max: spotWorkerCountSchema,
});

export type SpotWorkers = z.infer<typeof SpotWorkersSchema>;

/** A note's effect on the crowd: whole steps only, no factor. */
export const NoteCrowdSchema = z.strictObject({ add: optionAddSchema });

/** A note's effect on work rate. */
export const NoteWorkRateSchema = FactorAddSchema;

export const noteBlendSchema = z.number().min(0).max(NOTE_BLEND_MAX);
export const noteLongSlotPenaltySchema = z.number().min(0).max(NOTE_LONG_SLOT_PENALTY_MAX);
export const noteBaseCostSchema = z.number().int().min(0).max(NOTE_BASE_COST_MAX);

/** The cross-field rules of a note: `min ≤ max`, and spot risk needs spot workers. */
export interface NoteShapeForCheck {
  readonly spotWorkers?: SpotWorkers | null | undefined;
  readonly spotRisk?: z.infer<typeof RiskSchema> | undefined;
}

export function refineNote(note: NoteShapeForCheck, context: z.RefinementCtx): void {
  const { spotWorkers, spotRisk } = note;
  if (spotWorkers !== null && spotWorkers !== undefined && spotWorkers.max < spotWorkers.min) {
    context.addIssue({
      code: 'custom',
      message: 'must be at least spotWorkers.min',
      path: ['spotWorkers', 'max'],
    });
  }
  const spotRiskIsNeutral =
    spotRisk === undefined ||
    (spotRisk.injury === 1 && spotRisk.fatigue === 1 && spotRisk.wear === 1);
  if ((spotWorkers === null || spotWorkers === undefined) && !spotRiskIsNeutral) {
    context.addIssue({
      code: 'custom',
      message: 'spotRisk must be neutral (1, 1, 1) when spotWorkers is null',
      path: ['spotRisk'],
    });
  }
}

export const NoteEntrySchema = z
  .strictObject({
    key: noteKeySchema,
    name: optionNameSchema,
    summary: optionSummarySchema,
    crowd: NoteCrowdSchema,
    workRate: NoteWorkRateSchema,
    /** 0..1: how far the work rate is pulled toward the crowd score. */
    blendTowardCrowd: noteBlendSchema,
    /** 0..20: whole steps lost when the slot is long. */
    longSlotPenalty: noteLongSlotPenaltySchema,
    /** Special effects cap how much the note may add. */
    pyroCapped: z.boolean(),
    /** The workers a spot involves, or null when the note is about the whole match. */
    spotWorkers: SpotWorkersSchema.nullable(),
    /** Risk for every competitor. */
    risk: RiskSchema,
    /** Risk for the spot workers only; neutral when `spotWorkers` is null. */
    spotRisk: RiskSchema,
    /** The booker wants no risks: caps the injury roll for this match. */
    keepItSafe: z.boolean(),
    /** Whole currency units (convert with `fromWhole`). */
    baseCost: noteBaseCostSchema,
    /** Notes that cannot be booked with this one (note content keys). */
    excludes: uniqueKeys(zContentKey),
  })
  .superRefine(refineNote);

export type NoteEntry = z.infer<typeof NoteEntrySchema>;

/** One note catalog: entries by content key. */
export const NoteCatalogSchema = z.record(zContentKey, NoteEntrySchema);
