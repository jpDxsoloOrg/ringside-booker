/**
 * The match options query (MTCH7-01): `match.options` lists the stipulations, production notes and
 * match plans a booker can choose from, each with its effect chips, so the lab and booking never
 * hard-code them. The catalogs are public: every viewer sees the same answer.
 *
 * A game started before match options existed holds none of the three catalogs: the result then
 * says `available: false` with empty lists, and the panel tells the player to start a new game.
 *
 * Design: docs/design/match-options.md.
 */

import { z } from 'zod';
import { defineQuery, type QueryDefinition } from '../../../core/api/query';
import type { ContentKey } from '../../../core/content-key';
import { fromWhole, type Cents } from '../../../core/money';
import { notesOf, plansOf, stipulationsOf } from '../../../model/catalogs';
import { effectChipsOf, type EffectChip } from './chips';
import type { StipulationTag } from '../catalog/stipulations';

/**
 * Most stipulations and notes one match may carry. Placeholders until the MTCH7 tunables
 * (MTCH7-03 and MTCH7-04) own them; the query reads them here so the panel has one place to ask.
 */
export const OPTION_LIMITS = { maxStipulations: 3, maxNotes: 3 } as const;

/** The text the lab shows for a save that has no option catalogs. */
export const NO_OPTION_CATALOGS_MESSAGE =
  'This save was started before match options existed. Start a new game to use them.';

interface OptionBase {
  key: ContentKey;
  name: string;
  /** One line of player text. */
  summary: string;
  tags: string[];
  chips: EffectChip[];
  /** The options of the same kind this one cannot be booked with. */
  excludes: ContentKey[];
}

export interface StipulationOption extends OptionBase {
  tags: StipulationTag[];
  /** Notes the stipulation is built around. */
  expectsNotes: ContentKey[];
}

export interface NoteOption extends OptionBase {
  /** What the note costs to put on. */
  baseCost: Cents;
  /** The workers its spot involves, or null when it concerns the whole match. */
  spotWorkers: { min: number; max: number } | null;
}

export interface PlanOption extends OptionBase {
  /** What the plan asks of the match, in player words. */
  requirements: string[];
}

export interface MatchOptionsResult {
  /** False when the save holds no option catalogs; the lists are then empty. */
  available: boolean;
  stipulations: StipulationOption[];
  notes: NoteOption[];
  plans: PlanOption[];
  limits: { maxStipulations: number; maxNotes: number };
}

declare module '../../../core/api/maps' {
  interface QueryMap {
    'match.options': { args: Record<string, never>; result: MatchOptionsResult };
  }
}

export const optionsQuery = defineQuery('match.options', {
  args: z.strictObject({}),
  run: (ctx): MatchOptionsResult => {
    const { catalogs } = ctx.read.meta;
    const limits = { ...OPTION_LIMITS };
    if (
      catalogs.stipulations === undefined ||
      catalogs.productionNotes === undefined ||
      catalogs.matchPlans === undefined
    ) {
      return { available: false, stipulations: [], notes: [], plans: [], limits };
    }
    return {
      available: true,
      stipulations: stipulationsOf(ctx.read).map(
        (entry): StipulationOption => ({
          key: entry.key,
          name: entry.name,
          summary: entry.summary,
          tags: [...entry.tags],
          chips: effectChipsOf(entry),
          excludes: [...entry.excludes],
          expectsNotes: [...entry.expectsNotes],
        }),
      ),
      notes: notesOf(ctx.read).map(
        (entry): NoteOption => ({
          key: entry.key,
          name: entry.name,
          summary: entry.summary,
          tags: [],
          chips: effectChipsOf(entry),
          excludes: [...entry.excludes],
          baseCost: fromWhole(entry.baseCost),
          spotWorkers: entry.spotWorkers === null ? null : { ...entry.spotWorkers },
        }),
      ),
      plans: plansOf(ctx.read).map(
        (entry): PlanOption => ({
          key: entry.key,
          name: entry.name,
          summary: entry.summary,
          tags: [],
          chips: effectChipsOf(entry),
          excludes: [],
          requirements: entry.requirements.map((requirement) => requirement.label),
        }),
      ),
      limits,
    };
  },
});

export const optionQueries: readonly QueryDefinition[] = [optionsQuery];
