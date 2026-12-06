/**
 * The stipulation catalog (MTCH7-01). The schemas live in the model
 * (`model/option-catalogs/stipulations.ts`) so `model/catalogs.ts` never imports from `systems/`;
 * this file re-exports them for the match system and the pack records.
 */

export * from '../../../model/option-catalogs/stipulations';
