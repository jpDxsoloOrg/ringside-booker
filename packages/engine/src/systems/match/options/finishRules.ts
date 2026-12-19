/**
 * How a match's stipulations limit the way it may end (MTCH7-03). The finish filter that applies
 * these rules comes with MTCH7-07.
 *
 * Design: docs/design/match-options.md.
 */

import type { ContentKey } from '../../../core/content-key';
import type { StipulationEntry } from '../catalog/stipulations';

export interface StipulationFinishLimits {
  /** Finish categories no stipulation on the match allows. */
  denyCategories: Set<string>;
  /** Method keys the match must end by, when any are named. */
  requireMethodKeys: Set<ContentKey>;
  /** Player text for each denied category and required method, by category or method key. */
  reasons: Map<string, string>;
}

const VOWEL_START = /^[aeiou]/i;

/**
 * The combined finish rules of the match's stipulations, in segment order. The first stipulation
 * that names a category or method gives its reason.
 */
export function finishRulesOf(
  stipulations: readonly Pick<StipulationEntry, 'name' | 'finishRules'>[],
): StipulationFinishLimits {
  const denyCategories = new Set<string>();
  const requireMethodKeys = new Set<ContentKey>();
  const reasons = new Map<string, string>();
  for (const { name, finishRules } of stipulations) {
    const named = `${VOWEL_START.test(name) ? 'an' : 'a'} ${name}`;
    for (const category of finishRules.denyCategories) {
      denyCategories.add(category);
      if (!reasons.has(category)) {
        reasons.set(category, `Not allowed in ${named}`);
      }
    }
    for (const methodKey of finishRules.requireMethodKeys) {
      requireMethodKeys.add(methodKey);
      if (!reasons.has(methodKey)) {
        reasons.set(methodKey, `Required in ${named}`);
      }
    }
  }
  return { denyCategories, requireMethodKeys, reasons };
}
