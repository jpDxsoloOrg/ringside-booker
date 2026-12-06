/**
 * The option catalog check (MTCH7-01): stipulations, production notes and match plans as a set.
 * validate:world runs it next to the finish catalog check (its `segment-keys` rule), and a unit test
 * runs it on the shipped data.
 *
 * - every entry parses with its schema, sits under its own key, and no two entries share a key;
 * - `excludes` is symmetric (A excludes B means B excludes A), and no entry excludes itself;
 * - every `denyCategories` name is a known finish category;
 * - a stipulation never expects two notes of which one excludes the other;
 * - keys an entry names (expected notes, excluded entries, match types, methods, required notes)
 *   exist in their catalog, when that catalog exists;
 * - at least one plan has no requirements, so there is always a plan any card can use.
 *
 * Nothing throws; each problem is one issue. A catalog the world does not hold is not checked.
 * Design: docs/design/match-options.md.
 */

import type { z } from 'zod';
import { FINISH_CATEGORIES, type Catalogs } from '../../../model/catalogs';
import type { DeepReadonly } from '../../../model/world';
import { NoteEntrySchema, type NoteEntry } from './notes';
import { PlanEntrySchema, type PlanEntry } from './plans';
import { StipulationEntrySchema, type StipulationEntry } from './stipulations';

/** One problem with the option catalogs. */
export interface OptionCatalogIssue {
  /** Stable code, one of {@link OPTION_CATALOG_ISSUE_CODES}. */
  readonly code: string;
  /** The entry the issue is about (its stored key), or the catalog name for a whole-catalog issue. */
  readonly key: string;
  /** The field inside the entry, such as `finishRules.denyCategories[0]`, when there is one. */
  readonly path?: string;
  readonly message: string;
}

/** Issue codes `checkOptionCatalogs` reports. */
export const OPTION_CATALOG_ISSUE_CODES = {
  invalid: 'options.invalid',
  keyMismatch: 'options.keyMismatch',
  duplicateKey: 'options.duplicateKey',
  selfExclude: 'options.selfExclude',
  asymmetricExclude: 'options.asymmetricExclude',
  unknownDenyCategory: 'options.unknownDenyCategory',
  expectedNotesClash: 'options.expectedNotesClash',
  unknownReference: 'options.unknownReference',
  noOpenPlan: 'options.noOpenPlan',
} as const;

const CODES = OPTION_CATALOG_ISSUE_CODES;

type Kind = 'stipulation' | 'note' | 'plan';

function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((step, index) =>
      typeof step === 'number' ? `[${String(step)}]` : `${index === 0 ? '' : '.'}${String(step)}`,
    )
    .join('');
}

interface KeyedEntry {
  readonly key: string;
}

interface ExcludingEntry extends KeyedEntry {
  readonly excludes: readonly string[];
}

/** A catalog's entries by stored key, in key order. A catalog is a record keyed by content key. */
function sortedEntries<Entry>(catalog: Readonly<Record<string, Entry>>): [string, Entry][] {
  return Object.entries(catalog).sort(([left], [right]) => compareText(left, right));
}

/** Schema, key-under-own-key and duplicate-key checks for one catalog. */
function checkEntries(
  kind: Kind,
  schema: z.ZodType,
  catalog: Readonly<Record<string, KeyedEntry>>,
  issues: OptionCatalogIssue[],
): void {
  const seen = new Map<string, string>();
  for (const [recordKey, entry] of sortedEntries(catalog)) {
    const parsed = schema.safeParse(entry);
    if (!parsed.success) {
      for (const zodIssue of parsed.error.issues) {
        const path = formatPath(zodIssue.path);
        issues.push({
          code: CODES.invalid,
          key: recordKey,
          ...(path === '' ? {} : { path }),
          message: `${kind} ${recordKey}: ${path === '' ? '' : `${path} `}${zodIssue.message}`,
        });
      }
    }
    if (entry.key !== recordKey) {
      issues.push({
        code: CODES.keyMismatch,
        key: recordKey,
        path: 'key',
        message: `${kind} ${recordKey}: is stored under ${recordKey} but its key is ${entry.key}`,
      });
    }
    const first = seen.get(entry.key);
    if (first !== undefined) {
      issues.push({
        code: CODES.duplicateKey,
        key: recordKey,
        path: 'key',
        message: `${kind} ${recordKey}: key ${entry.key} is also used by the entry under ${first}`,
      });
    } else {
      seen.set(entry.key, recordKey);
    }
  }
}

/** Self-exclusion, symmetry and unknown targets for one catalog's `excludes` lists. */
function checkExcludes(
  kind: Kind,
  catalog: Readonly<Record<string, ExcludingEntry>>,
  issues: OptionCatalogIssue[],
): void {
  const stored = sortedEntries(catalog);
  const byKey = new Map(stored);
  for (const [recordKey, entry] of stored) {
    entry.excludes.forEach((otherKey, index) => {
      const path = `excludes[${String(index)}]`;
      if (otherKey === entry.key) {
        issues.push({
          code: CODES.selfExclude,
          key: recordKey,
          path,
          message: `${kind} ${recordKey}: excludes itself`,
        });
        return;
      }
      const other = byKey.get(otherKey);
      if (other === undefined) {
        issues.push({
          code: CODES.unknownReference,
          key: recordKey,
          path,
          message: `${kind} ${recordKey}: excludes ${otherKey}, which is not in the ${kind} catalog`,
        });
        return;
      }
      if (!other.excludes.includes(entry.key)) {
        issues.push({
          code: CODES.asymmetricExclude,
          key: recordKey,
          path,
          message: `${kind} ${recordKey}: excludes ${otherKey}, but ${otherKey} does not exclude ${entry.key} back`,
        });
      }
    });
  }
}

function unknownReference(
  kind: Kind,
  recordKey: string,
  path: string,
  target: string,
  what: string,
): OptionCatalogIssue {
  return {
    code: CODES.unknownReference,
    key: recordKey,
    path,
    message: `${kind} ${recordKey}: ${target} is not in the ${what} catalog`,
  };
}

/**
 * Every problem with the world's option catalogs, stipulations first, then notes, then plans, each
 * in key order. Empty when the catalogs hold none of the three.
 */
export function checkOptionCatalogs(catalogs: DeepReadonly<Catalogs>): OptionCatalogIssue[] {
  const issues: OptionCatalogIssue[] = [];
  const { stipulations, productionNotes, matchPlans } = catalogs;
  const notes = new Map(sortedEntries<DeepReadonly<NoteEntry>>(productionNotes ?? {}));

  if (stipulations !== undefined) {
    checkEntries('stipulation', StipulationEntrySchema, stipulations, issues);
    checkExcludes('stipulation', stipulations, issues);
    const categories: readonly string[] = FINISH_CATEGORIES;
    for (const [recordKey, entry] of sortedEntries<DeepReadonly<StipulationEntry>>(stipulations)) {
      entry.finishRules.denyCategories.forEach((category, index) => {
        if (!categories.includes(category)) {
          issues.push({
            code: CODES.unknownDenyCategory,
            key: recordKey,
            path: `finishRules.denyCategories[${String(index)}]`,
            message: `stipulation ${recordKey}: ${category} is not a finish category (${categories.join(', ')})`,
          });
        }
      });
      entry.expectsNotes.forEach((noteKey, index) => {
        if (productionNotes !== undefined && !notes.has(noteKey)) {
          issues.push(
            unknownReference(
              'stipulation',
              recordKey,
              `expectsNotes[${String(index)}]`,
              noteKey,
              'note',
            ),
          );
        }
      });
      // A stipulation never expects two notes that exclude each other.
      entry.expectsNotes.forEach((noteKey, index) => {
        const note = notes.get(noteKey);
        for (const otherKey of entry.expectsNotes.slice(index + 1)) {
          if (note?.excludes.includes(otherKey) === true) {
            issues.push({
              code: CODES.expectedNotesClash,
              key: recordKey,
              path: 'expectsNotes',
              message: `stipulation ${recordKey}: expects ${noteKey} and ${otherKey} together, but ${noteKey} excludes ${otherKey}`,
            });
          }
        }
      });
      const matchTypes = catalogs.matchTypes;
      (entry.eligibility.matchTypeKeys ?? []).forEach((matchTypeKey, index) => {
        if (matchTypes !== undefined && !Object.hasOwn(matchTypes, matchTypeKey)) {
          issues.push(
            unknownReference(
              'stipulation',
              recordKey,
              `eligibility.matchTypeKeys[${String(index)}]`,
              matchTypeKey,
              'match type',
            ),
          );
        }
      });
      const methods = catalogs.methods;
      entry.finishRules.requireMethodKeys.forEach((methodKey, index) => {
        if (methods !== undefined && !Object.hasOwn(methods, methodKey)) {
          issues.push(
            unknownReference(
              'stipulation',
              recordKey,
              `finishRules.requireMethodKeys[${String(index)}]`,
              methodKey,
              'method',
            ),
          );
        }
      });
    }
  }

  if (productionNotes !== undefined) {
    checkEntries('note', NoteEntrySchema, productionNotes, issues);
    checkExcludes('note', productionNotes, issues);
  }

  if (matchPlans !== undefined) {
    checkEntries('plan', PlanEntrySchema, matchPlans, issues);
    const plans = sortedEntries<DeepReadonly<PlanEntry>>(matchPlans);
    for (const [recordKey, plan] of plans) {
      plan.requirements.forEach((requirement, index) => {
        if (requirement.kind !== 'notePresent' || productionNotes === undefined) {
          return;
        }
        requirement.noteKeys.forEach((noteKey, noteIndex) => {
          if (!notes.has(noteKey)) {
            issues.push(
              unknownReference(
                'plan',
                recordKey,
                `requirements[${String(index)}].noteKeys[${String(noteIndex)}]`,
                noteKey,
                'note',
              ),
            );
          }
        });
      });
    }
    if (plans.length > 0 && !plans.some(([, plan]) => plan.requirements.length === 0)) {
      issues.push({
        code: CODES.noOpenPlan,
        key: 'matchPlans',
        message:
          'no match plan is free of requirements, so some cards would have no plan they can use',
      });
    }
  }
  return issues;
}
