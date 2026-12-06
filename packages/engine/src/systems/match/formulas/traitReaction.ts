/**
 * Trait reaction: the work rate a match gains or loses from wrestlers who love or refuse something
 * about it (MTCH7-03; match plans use it too, MTCH7-05).
 *
 * ```
 * delta = (loves × match.traitReaction.loves − refuses × match.traitReaction.refuses) / competitors
 * ```
 *
 * The formula already averages over the competitors, so it belongs to the whole match's work rate,
 * not to one worker's performance. It reads public traits only and changes nobody's morale.
 *
 * Design: docs/design/match-options.md#trait-reactions.
 */

import { constantOf, startCalc, type Traced } from '../../../core/trace';
import type { TraitKey } from '../../../model/entities/person';
import type { TraitReaction } from '../../../model/option-catalogs/parts';
import type { EngineTunables } from '../../tunables';
import { TRAIT_LABELS } from '../../workers/labels';
import { signedNumber } from './shared';

export const TRAIT_REACTION_DOC_REF = 'match-options.md#trait-reactions';

export interface TraitReactionWorker {
  readonly name: string;
  readonly traitKey: TraitKey;
  readonly reaction: TraitReaction['reaction'];
}

export interface TraitReactionInputs {
  /** What they react to, such as a stipulation's name. */
  readonly sourceName: string;
  /** Only the workers who react. */
  readonly workers: readonly TraitReactionWorker[];
  /** Everyone competing in the match, reacting or not. */
  readonly competitorCount: number;
}

/** The work rate points the reactions add (above 0) or cost (below 0). */
export function traitReaction(
  inputs: TraitReactionInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const calc = startCalc(`${inputs.sourceName}: trait reactions`, 0, {
    unit: 'points',
    docRef: TRAIT_REACTION_DOC_REF,
    startLabel: 'No reactions yet',
  });
  for (const worker of inputs.workers) {
    const loves = worker.reaction === 'loves';
    const points = calc.tunable(
      deps.tunables,
      loves ? 'match.traitReaction.loves' : 'match.traitReaction.refuses',
      loves ? 'Loves it' : 'Refuses it',
    );
    const trait = TRAIT_LABELS[worker.traitKey].toLowerCase();
    const label = `${worker.name} ${trait} ${signedNumber(loves ? points : -points)}`;
    if (loves) {
      calc.add(label, points);
    } else {
      calc.subtract(label, points);
    }
  }
  if (inputs.workers.length === 0) {
    return calc.done();
  }
  calc.divide(
    'Averaged over the match',
    constantOf('Competitors', inputs.competitorCount, 'averaged over everyone in the match'),
  );
  return calc.done();
}
