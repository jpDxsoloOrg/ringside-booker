/**
 * The risk a match's production notes bring (MTCH7-04), as MTCH4's own `RiskContribution`, so the
 * physical toll can take them unchanged. Nothing is applied here.
 *
 * A keep-it-safe note only flips MTCH4's switch: its catalog multipliers are not passed on, because
 * MTCH4 applies its own keep-it-safe factors and they must not count twice.
 *
 * Design: docs/design/match-options.md.
 */

import type { PersonId } from '../../../core/ids';
import type { NoteEntry } from '../../../model/option-catalogs/notes';
import type { OptionRisk } from '../../../model/option-catalogs/parts';
import { productionNoteLabel } from '../formulas/noteEffect';
import type { RiskContribution } from '../physical/riskModifiers';

/** The fields of a note that say what it risks. */
export type NoteRiskSource = Pick<NoteEntry, 'name' | 'risk' | 'spotRisk' | 'keepItSafe'>;

/** The source line of the risk a note puts on its spot workers. */
export function spotWorkersSource(noteName: string): string {
  return `${noteName} (spot workers)`;
}

function isNeutral(risk: OptionRisk): boolean {
  return risk.injury === 1 && risk.fatigue === 1 && risk.wear === 1;
}

function contributionOf(
  source: string,
  personIds: readonly PersonId[] | null,
  risk: OptionRisk,
): RiskContribution {
  return {
    source,
    personIds,
    injuryMultiplier: risk.injury,
    fatigueMultiplier: risk.fatigue,
    wearMultiplier: risk.wear,
  };
}

/**
 * Every note's contributions, in segment order: `risk` reaches every competitor and `spotRisk` only
 * `spotPersonIds`. A neutral risk, or a spot with nobody chosen, adds nothing.
 */
export function noteRiskContributions(
  notes: readonly NoteRiskSource[],
  spotPersonIds: readonly PersonId[],
): RiskContribution[] {
  const contributions: RiskContribution[] = [];
  for (const note of notes) {
    if (note.keepItSafe) {
      contributions.push({
        source: productionNoteLabel(note.name),
        personIds: null,
        keepItSafe: true,
      });
      continue;
    }
    if (!isNeutral(note.risk)) {
      contributions.push(contributionOf(productionNoteLabel(note.name), null, note.risk));
    }
    if (!isNeutral(note.spotRisk) && spotPersonIds.length > 0) {
      contributions.push(
        contributionOf(spotWorkersSource(note.name), [...spotPersonIds], note.spotRisk),
      );
    }
  }
  return contributions;
}
