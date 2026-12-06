/**
 * Stipulation effect: what a match's stipulations do to its work rate or its crowd (MTCH7-03).
 *
 * ```
 * for each stipulation, in segment order:
 *   share           = main ? 1 : match.stipulation.secondaryShare
 *   effectiveFactor = 1 + (factor − 1) × match.stipulation.effectScale × styleFit × share
 *   value           = value × effectiveFactor + add × match.stipulation.effectScale × share
 * crowd only:
 *   value −= match.stipulation.missingNotePenalty          per stipulation missing its notes
 *   value −= match.stipulation.belowPushPenalty × workers  per stipulation expecting bigger names
 * ```
 *
 * `factor` and `add` are the stipulation's catalog numbers; `styleFit` is how the promotion's style
 * takes to it (1 when the catalog does not say). The fit scales the distance from neutral, so it can
 * weaken an effect but never flip it. Nothing is clamped here: the stage does that.
 *
 * Design: docs/design/match-options.md#stipulation-effect.
 */

import { constantOf, inputOf, startCalc, type Traced } from '../../../core/trace';
import type { ContentKey } from '../../../core/content-key';
import type { PromotionStyle } from '../../../model/entities/promotion-style';
import type { Push } from '../../../model/entities/push';
import type { EngineTunables } from '../../tunables';
import { PUSH_LABELS } from '../../workers/formulas/expectedPush';
import { formatNumber } from '../../world/people/labels';
import { PROMOTION_STYLE_LABELS } from './segmentScore';

export const STIPULATION_EFFECT_DOC_REF = 'match-options.md#stipulation-effect';

/** Which part of the rating the effect moves. */
export type StipulationEffectTarget = 'workRate' | 'crowd';

export interface StipulationEffectEntry {
  readonly name: string;
  /** The catalog factor on `target`; 1 changes nothing. */
  readonly factor: number;
  /** The catalog points on `target`; 0 changes nothing. */
  readonly add: number;
  /** The stipulation's `promotionStyleFit` for this promotion's style, 1 when left out. */
  readonly styleFit: number;
  /** True for the match's first stipulation. */
  readonly main: boolean;
}

export interface StipulationEffectInputs {
  readonly target: StipulationEffectTarget;
  /** The stage's value before stipulations. */
  readonly before: number;
  readonly promotionStyle: PromotionStyle;
  readonly entries: readonly StipulationEffectEntry[];
  /** Stipulations with none of their expected notes on the match, with the notes' names. */
  readonly missingNotes: readonly { readonly name: string; readonly expected: readonly string[] }[];
  /** Stipulations with workers below the card position they expect. */
  readonly belowPush: readonly {
    readonly name: string;
    readonly minPush: Push;
    readonly workerNames: readonly string[];
  }[];
}

/** True when a stipulation expects notes and the match has none of them. */
export function isMissingExpectedNotes(
  expectsNotes: readonly ContentKey[],
  noteKeys: readonly ContentKey[],
): boolean {
  return expectsNotes.length > 0 && !expectsNotes.some((key) => noteKeys.includes(key));
}

const MATCH_SUFFIX = /\bmatch$/i;
const VOWEL_START = /^[aeiou]/i;

function missingNoteLabel(name: string, expected: readonly string[]): string {
  const match = MATCH_SUFFIX.test(name) ? name : `${name} match`;
  const notes = expected.map((note) => note.toLowerCase());
  const last = notes.pop() ?? 'expected note';
  const list = notes.length === 0 ? last : `${notes.join(', ')} or ${last}`;
  return `${match} with no ${list}`;
}

function promotionFitLabel(style: PromotionStyle, fit: number): string {
  const word = PROMOTION_STYLE_LABELS[style].toLowerCase();
  const article = VOWEL_START.test(word) ? 'an' : 'a';
  return `Suits ${article} ${word} promotion ×${formatNumber(fit)}`;
}

function secondShareLabel(share: number): string {
  return `Second stipulation counts ×${formatNumber(share)}`;
}

/** One stipulation's factor after the effect scale, the promotion's fit and its share. */
function effectiveFactor(
  entry: StipulationEffectEntry,
  promotionStyle: PromotionStyle,
  tunables: EngineTunables,
): Traced<number> {
  const calc = startCalc(
    `Stipulation: ${entry.name}`,
    inputOf(`Catalog: ${entry.name}`, entry.factor, undefined, 'multiplier'),
    { unit: 'multiplier', docRef: STIPULATION_EFFECT_DOC_REF },
  );
  calc.subtract('Distance from neutral', constantOf('Neutral factor', 1, '1 changes nothing'));
  calc.multiply(
    'Stipulation effect scale',
    calc.tunable(tunables, 'match.stipulation.effectScale', 'Stipulation effect scale'),
  );
  if (entry.styleFit !== 1) {
    calc.multiply(promotionFitLabel(promotionStyle, entry.styleFit), entry.styleFit);
  }
  if (!entry.main) {
    const share = calc.tunable(
      tunables,
      'match.stipulation.secondaryShare',
      'Second stipulation share',
    );
    calc.multiply(secondShareLabel(share), share);
  }
  calc.add('Back to a factor', constantOf('Neutral factor', 1, '1 changes nothing'));
  return calc.done();
}

/** One stipulation's catalog points after the effect scale and its share. */
function effectiveAdd(entry: StipulationEffectEntry, tunables: EngineTunables): Traced<number> {
  const calc = startCalc(
    `Stipulation: ${entry.name}`,
    inputOf(`Catalog: ${entry.name}`, entry.add, undefined, 'points'),
    { unit: 'points', docRef: STIPULATION_EFFECT_DOC_REF },
  );
  calc.multiply(
    'Stipulation effect scale',
    calc.tunable(tunables, 'match.stipulation.effectScale', 'Stipulation effect scale'),
  );
  if (!entry.main) {
    const share = calc.tunable(
      tunables,
      'match.stipulation.secondaryShare',
      'Second stipulation share',
    );
    calc.multiply(secondShareLabel(share), share);
  }
  return calc.done();
}

/** The stage value (work rate or crowd) after the match's stipulations. */
export function stipulationEffect(
  inputs: StipulationEffectInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const calc = startCalc('Stipulations', inputs.before, {
    unit: 'points',
    docRef: STIPULATION_EFFECT_DOC_REF,
    startLabel: inputs.target === 'crowd' ? 'Crowd before' : 'Work rate before',
  });
  for (const entry of inputs.entries) {
    const label = `Stipulation: ${entry.name}`;
    calc.multiply(label, effectiveFactor(entry, inputs.promotionStyle, deps.tunables));
    if (entry.add !== 0) {
      calc.add(label, effectiveAdd(entry, deps.tunables));
    }
  }
  if (inputs.target !== 'crowd') {
    return calc.done();
  }
  for (const missing of inputs.missingNotes) {
    calc.subtract(
      missingNoteLabel(missing.name, missing.expected),
      calc.tunable(deps.tunables, 'match.stipulation.missingNotePenalty', 'Missing note penalty'),
    );
  }
  for (const entry of inputs.belowPush) {
    const count = entry.workerNames.length;
    if (count === 0) {
      continue;
    }
    const penalty = startCalc(
      'Bigger names expected',
      inputOf(`Workers: ${entry.workerNames.join(', ')}`, count, undefined, 'count'),
      { unit: 'points', docRef: STIPULATION_EFFECT_DOC_REF },
    );
    penalty.multiply(
      'Penalty per worker',
      penalty.tunable(deps.tunables, 'match.stipulation.belowPushPenalty', 'Below push penalty'),
    );
    const workers = count === 1 ? '1 worker' : `${String(count)} workers`;
    const position = PUSH_LABELS[entry.minPush].toLowerCase();
    calc.subtract(
      `${entry.name} expects bigger names: ${workers} below ${position}`,
      penalty.done(),
    );
  }
  return calc.done();
}
