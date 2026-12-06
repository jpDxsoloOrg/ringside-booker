/**
 * The building blocks the three option catalogs share (MTCH7-01). The schemas live in the model
 * (`model/option-catalogs/parts.ts`) so `model/catalogs.ts` never imports from `systems/`; this file
 * re-exports them for the match system and the pack records.
 */

export * from '../../../model/option-catalogs/parts';
