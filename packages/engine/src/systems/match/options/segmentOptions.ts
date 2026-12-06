/**
 * `segmentOptionsOf` (MTCH7-02): the one place a match's options are read.
 *
 * A match describes its options in one shape (`SegmentOptions`): stipulations, production notes, the
 * spot workers and the match plan. The stored segment (`segment.match`), the Match lab's draft and a
 * show night all hand the same shape in, so every MTCH7 modifier reads it through this function and
 * never cares which of them it runs for. Keys are resolved in the order the booker gave them (the
 * first stipulation is the main one). A key the catalogs do not have (a mod removed it under an
 * existing save) is skipped and reported in `unknownKeys`, never thrown. Under the rival shortcut
 * `policy.simpleInputs` notes and plans are dropped, with `dropped` saying so; stipulations still
 * count, because they are part of the match and not a booking nicety (D-01).
 *
 * Design: docs/design/match-options.md#where-options-live.
 */

import type { ContentKey } from '../../../core/content-key';
import type { PersonId } from '../../../core/ids';
import type { RatingPolicy } from '../rating/policy';

/** A match's options, as the lab's draft and a stored `segment.match` both carry them. */
export interface SegmentOptionsInput {
  readonly stipulationKeys: readonly ContentKey[];
  readonly noteKeys: readonly ContentKey[];
  readonly spotPersonIds: readonly PersonId[];
  readonly planKey: ContentKey | null;
}

/** No options at all: what a preview without `options` and a save from before MTCH7-02 mean. */
export const NO_SEGMENT_OPTIONS: SegmentOptionsInput = Object.freeze({
  stipulationKeys: Object.freeze([]) as readonly ContentKey[],
  noteKeys: Object.freeze([]) as readonly ContentKey[],
  spotPersonIds: Object.freeze([]) as readonly PersonId[],
  planKey: null,
});

/** The least an option catalog entry has; MTCH7-01's entries extend it. */
export interface OptionEntry {
  readonly key: ContentKey;
  readonly name: string;
}
export type StipulationEntry = OptionEntry;
export type NoteEntry = OptionEntry;
export type PlanEntry = OptionEntry;

/** The three option catalogs, looked up by key. A missing catalog is an empty one. */
export interface OptionCatalogs {
  readonly stipulations?: ReadonlyMap<ContentKey, StipulationEntry>;
  readonly notes?: ReadonlyMap<ContentKey, NoteEntry>;
  readonly plans?: ReadonlyMap<ContentKey, PlanEntry>;
}

/** What `segmentOptionsOf` hands every modifier. */
export interface SegmentOptions {
  /** In the segment's order; the first is the main stipulation. */
  readonly stipulations: readonly StipulationEntry[];
  /** In the segment's order; empty when the policy dropped them. */
  readonly notes: readonly NoteEntry[];
  readonly spotPersonIds: readonly PersonId[];
  /** Null for none, and when the policy dropped it. */
  readonly plan: PlanEntry | null;
  /** What the policy's simple booking inputs left out. */
  readonly dropped: { readonly notes: boolean; readonly plan: boolean };
  /** Keys the catalogs do not have, in the order met. */
  readonly unknownKeys: readonly ContentKey[];
}

/** The entries `keys` name, in order, skipping (and reporting) the unknown ones. */
function resolve(
  keys: readonly ContentKey[],
  catalog: ReadonlyMap<ContentKey, OptionEntry> | undefined,
  unknown: ContentKey[],
): OptionEntry[] {
  const entries: OptionEntry[] = [];
  for (const key of keys) {
    const entry = catalog?.get(key);
    if (entry === undefined) {
      unknown.push(key);
    } else {
      entries.push(entry);
    }
  }
  return entries;
}

/**
 * The options of `segmentMatch` resolved against `catalogs` under `policy`. Unknown keys are
 * reported whether or not the policy then drops them, so a rival's stale note is still found.
 */
export function segmentOptionsOf(
  segmentMatch: SegmentOptionsInput,
  catalogs: OptionCatalogs,
  policy: Pick<RatingPolicy, 'simpleInputs'>,
): SegmentOptions {
  const unknownKeys: ContentKey[] = [];
  const stipulations = resolve(segmentMatch.stipulationKeys, catalogs.stipulations, unknownKeys);
  const notes = resolve(segmentMatch.noteKeys, catalogs.notes, unknownKeys);
  const plan =
    segmentMatch.planKey === null
      ? null
      : (resolve([segmentMatch.planKey], catalogs.plans, unknownKeys)[0] ?? null);
  const drop = policy.simpleInputs;
  return {
    stipulations,
    notes: drop ? [] : notes,
    spotPersonIds: [...segmentMatch.spotPersonIds],
    plan: drop ? null : plan,
    dropped: {
      notes: drop && segmentMatch.noteKeys.length > 0,
      plan: drop && segmentMatch.planKey !== null,
    },
    unknownKeys,
  };
}
