/**
 * `noteCostsOf` (MTCH7-04): what each production note on a match would cost at this show, traced.
 *
 * One cost formula (`formulas/noteCost.ts`) and one charge: nothing is charged here. MTCH7-07 charges
 * these amounts once, through ECO1's ledger, when the show runs, and flips `NOTE_COSTS_CHARGED` then.
 * Until it does, queries show the amounts as "would cost".
 *
 * Notes dropped by the rival shortcut (`policy.simpleInputs`) are already gone from
 * `segmentOptionsOf`'s notes, so a rival is never billed for a note that did nothing.
 *
 * Design: docs/design/match-options.md#note-cost.
 */

import type { ContentKey } from '../../../core/content-key';
import { cents, fromWhole, type Cents } from '../../../core/money';
import type { TraceNode } from '../../../core/trace';
import type { EventImportance } from '../../../model/entities/event-definition';
import type { NoteEntry } from '../../../model/option-catalogs/notes';
import type { EngineTunables } from '../../tunables';
import { noteCost } from '../formulas/noteCost';

/**
 * Whether note costs are charged when the show runs. False until MTCH7-07 registers the ECO1 + EVT3
 * applier; queries read it so the UI can say "would cost" or "charged when the show runs".
 */
export const NOTE_COSTS_CHARGED = false;

/** The fields of a note its cost needs. */
export type NoteCostSource = Pick<NoteEntry, 'key' | 'name' | 'baseCost'>;

/** One note's cost at this show. */
export interface NoteCostRow {
  readonly noteKey: ContentKey;
  readonly name: string;
  readonly amount: Cents;
  readonly trace: TraceNode;
}

/** Every note's cost, in segment order; notes that cost nothing are left out. */
export function noteCostsOf(
  segmentOptions: { readonly notes: readonly NoteCostSource[] },
  importance: EventImportance,
  tunables: EngineTunables,
): NoteCostRow[] {
  const rows: NoteCostRow[] = [];
  for (const note of segmentOptions.notes) {
    const cost = noteCost(
      { noteName: note.name, baseCostCents: fromWhole(note.baseCost), importance },
      { tunables },
    );
    if (cost.value === 0) continue;
    rows.push({ noteKey: note.key, name: note.name, amount: cents(cost.value), trace: cost.trace });
  }
  return rows;
}
