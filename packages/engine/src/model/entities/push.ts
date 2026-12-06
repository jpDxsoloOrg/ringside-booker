/**
 * Card positions (push levels). A leaf module: it imports only zod, so schemas that must not pull in
 * the employment table (the option catalogs in `model/option-catalogs/`) can use it without an import
 * cycle. `employment.ts` re-exports everything here.
 */

import { z } from 'zod';

/** Card positions, from the top of the card down. `none` = not pushed at all (crew, managers). */
export const PUSH_LEVELS = [
  'mainEvent',
  'upperCard',
  'midCard',
  'lowerCard',
  'enhancement',
  'none',
] as const;
export const PushSchema = z.enum(PUSH_LEVELS);
export type Push = z.infer<typeof PushSchema>;
