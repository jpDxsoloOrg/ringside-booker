/**
 * The match options' balance numbers (MTCH7-03), category `Stipulations`: how many stipulations a
 * match may carry, how strongly they count, what a suiting style or a missed expectation is worth,
 * and how much a trait reaction moves the work rate. Every minimum is 0, so 0 means 0. There is no
 * style penalty: styles only ever add a bonus.
 *
 * The per-stipulation numbers are catalog content, not tunables. Design:
 * docs/design/match-options.md#stipulation-effect, #style-fit and #trait-reactions.
 */

import { defineTunables } from '../../../core/tunables/define';

export const STIPULATIONS_TUNABLE_CATEGORY = 'Stipulations';

const EFFECT_DOC = 'match-options.md#stipulation-effect';
const STYLE_DOC = 'match-options.md#style-fit';
const TRAIT_DOC = 'match-options.md#trait-reactions';

function points(defaultValue: number, max: number, docRef: string, description: string) {
  return {
    kind: 'number',
    default: defaultValue,
    min: 0,
    max,
    step: 0.5,
    unit: 'points',
    category: STIPULATIONS_TUNABLE_CATEGORY,
    description,
    docRef,
  } as const;
}

export const optionTunables = defineTunables({
  'match.stipulation.maxPerMatch': {
    kind: 'integer',
    default: 2,
    min: 0,
    max: 5,
    unit: 'count',
    category: STIPULATIONS_TUNABLE_CATEGORY,
    description: 'Most stipulations one match may carry; 0 allows none',
    docRef: EFFECT_DOC,
  },
  'match.stipulation.effectScale': {
    kind: 'number',
    default: 1,
    min: 0,
    max: 3,
    step: 0.05,
    unit: 'multiplier',
    category: STIPULATIONS_TUNABLE_CATEGORY,
    description: 'How strongly stipulation effects and style bonuses count; 0 turns them off',
    docRef: EFFECT_DOC,
  },
  'match.stipulation.secondaryShare': {
    kind: 'number',
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'ratio',
    category: STIPULATIONS_TUNABLE_CATEGORY,
    description: 'How much the second and later stipulations of a match count',
    docRef: EFFECT_DOC,
  },
  'match.stipulation.styleFitBonus': points(
    2,
    10,
    STYLE_DOC,
    'Work rate a wrestler whose style suits the stipulation adds, before averaging',
  ),
  'match.stipulation.missingNotePenalty': points(
    4,
    20,
    EFFECT_DOC,
    'Crowd lost when a stipulation has none of the production notes it is built around',
  ),
  'match.stipulation.belowPushPenalty': points(
    2,
    10,
    EFFECT_DOC,
    'Crowd lost per worker below the card position a stipulation expects',
  ),
  'match.traitReaction.loves': points(
    2,
    10,
    TRAIT_DOC,
    'Work rate a wrestler who loves the match adds, before averaging',
  ),
  'match.traitReaction.refuses': points(
    6,
    20,
    TRAIT_DOC,
    'Work rate a wrestler who refuses the match costs, before averaging',
  ),
});
