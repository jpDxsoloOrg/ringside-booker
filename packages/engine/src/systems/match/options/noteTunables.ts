/**
 * The production note balance numbers (MTCH7-04), category `Production notes`: how many notes one
 * match may carry, how strong their effects are, the pyro level at which special effects reach full
 * strength, and what a note costs at each size of show. Design: docs/design/match-options.md.
 */

import { defineTunables } from '../../../core/tunables/define';

export const PRODUCTION_NOTES_TUNABLE_CATEGORY = 'Production notes';

const EFFECT_DOC = 'match-options.md#note-effect';
const COST_DOC = 'match-options.md#note-cost';

function multiplier(defaultValue: number, max: number, docRef: string, description: string) {
  return {
    kind: 'number',
    default: defaultValue,
    min: 0,
    max,
    step: 0.05,
    unit: 'multiplier',
    category: PRODUCTION_NOTES_TUNABLE_CATEGORY,
    description,
    docRef,
  } as const;
}

function costFactor(defaultValue: number, showSize: string) {
  return multiplier(defaultValue, 10, COST_DOC, `What a production note costs at ${showSize}`);
}

export const noteTunables = defineTunables({
  'match.notes.maxPerMatch': {
    kind: 'integer',
    default: 3,
    min: 0,
    max: 6,
    unit: 'count',
    category: PRODUCTION_NOTES_TUNABLE_CATEGORY,
    description: 'Most production notes one match may carry',
    docRef: EFFECT_DOC,
  },
  'match.notes.effectScale': multiplier(
    1,
    3,
    EFFECT_DOC,
    'How strongly production notes move work rate and crowd',
  ),
  'match.notes.effectsFullPyro': {
    kind: 'integer',
    default: 6,
    min: 1,
    max: 10,
    unit: 'points',
    category: PRODUCTION_NOTES_TUNABLE_CATEGORY,
    description: 'Pyro production level at which special effects reach full strength',
    docRef: EFFECT_DOC,
  },
  'match.notes.costScale': multiplier(1, 10, COST_DOC, 'Scales what every production note costs'),
  'match.notes.costFactor.house': costFactor(0.25, 'a house show'),
  'match.notes.costFactor.minor': costFactor(0.5, 'a minor show'),
  'match.notes.costFactor.regular': costFactor(1, 'a regular show'),
  'match.notes.costFactor.major': costFactor(1.75, 'a major show'),
  'match.notes.costFactor.flagship': costFactor(2.5, 'a flagship show'),
});
