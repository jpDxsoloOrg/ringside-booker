/**
 * How long a segment runs, without minutes. A leaf module with no imports, so the option catalogs in
 * `model/option-catalogs/` can use it without reaching into `systems/`. `systems/match/slots.ts`
 * re-exports it.
 */

/** Shortest first. */
export const DURATION_CLASSES = ['short', 'standard', 'long'] as const;
export type DurationClass = (typeof DURATION_CLASSES)[number];
