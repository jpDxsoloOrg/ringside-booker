/**
 * `segment-keys`: the match and segment catalogs are usable, and every stored segment key resolves.
 *
 * - Builds the catalogs from the merged records exactly as a new game snapshots them
 *   (`packs.catalogsFromRecords`) and runs the engine's `checkSegmentContentKeys` on the loaded
 *   world with them: an unknown match type, win method or angle type on a segment is an error
 *   naming the segment and the field.
 * - A match's production notes (`match.noteKeys`) each name a note in the notes catalog, with no
 *   note twice, and a non-null `match.planKey` names a plan in the match plan catalog (error, naming
 *   the segment and the field). Matches with no notes and no plan pass.
 * - Booking needs a singles-like match type: at least one match type that is not hidden, with
 *   `sides.min` 2 and `sideSize.min` 1 (error).
 * - No two entries of one catalog share a name, compared the way `unique-names` compares (error).
 * - Every angle type's `defaultBeatKey` is a content key in the `beat.` namespace (error). The
 *   record schema already refuses anything else; this keeps the rule honest if it ever loosens.
 *
 * - The finish catalog (MTCH2) passes the engine's `checkFinishCatalog`: entries are well formed,
 *   their methods and match types resolve, every match type has an automatic win finish, and a
 *   win finish that can change a title lists a method that can move one (error, on the record).
 *
 * A world whose packs define no match types at all has no match type catalog, so the singles check
 * is skipped, the same way the engine skips a catalog the world does not hold.
 */

import {
  checkFinishCatalog,
  checkOptionCatalogs,
  checkSegmentContentKeys,
  type FinishCatalogIssue,
  type OptionCatalogIssue,
  isContentKey,
  packs,
  type GameWorldView,
  type IntegrityIssue,
  type MergedContent,
} from '@ringside/engine';
import { validationError, type ValidationIssue } from '../issues';
import { recordIssue, sortedRecords, type ContentRule } from './helpers';
import { comparableName } from './uniqueNames';

type CatalogKind = 'matchType' | 'angleType' | 'method';

const CATALOG_KINDS: readonly CatalogKind[] = ['matchType', 'angleType', 'method'];

const KIND_LABELS: Readonly<Record<CatalogKind, string>> = {
  matchType: 'match type',
  angleType: 'angle type',
  method: 'method',
};

/** A segment issue from the engine, located in the last pack loaded (segments have no record). */
function segmentIssue(issue: IntegrityIssue, packId: string): ValidationIssue {
  return validationError({
    code: 'segment-keys',
    packId,
    path: [
      issue.table,
      ...(issue.id === undefined ? [] : [issue.id]),
      ...(issue.path === undefined ? [] : issue.path.split('.')),
    ],
    message: issue.message,
  });
}

function checkSegments(world: GameWorldView, content: MergedContent): ValidationIssue[] {
  const catalogs = packs.catalogsFromRecords(content.records);
  const view: GameWorldView = { ...world, meta: { ...world.meta, catalogs } };
  const packId = content.packs.at(-1)?.id ?? '';
  return checkSegmentContentKeys(view).map((issue) => segmentIssue(issue, packId));
}

function checkSinglesLike(content: MergedContent): ValidationIssue[] {
  const matchTypes = sortedRecords(content, 'matchType');
  if (matchTypes.length === 0) {
    return [];
  }
  const singlesLike = matchTypes.some(
    ([, merged]) =>
      merged.record.hidden !== true &&
      merged.record.sides.min === 2 &&
      merged.record.sideSize.min === 1,
  );
  if (singlesLike) {
    return [];
  }
  const [firstKey, first] = matchTypes[0] ?? [];
  if (firstKey === undefined || first === undefined) {
    return [];
  }
  return [
    recordIssue(
      'error',
      'segment-keys',
      'matchType',
      firstKey,
      first,
      [],
      'No visible match type has sides.min 2 and sideSize.min 1; booking needs at least one singles-like match type',
    ),
  ];
}

function checkUniqueNames(content: MergedContent, kind: CatalogKind): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const firstByName = new Map<string, string>();
  for (const [key, merged] of sortedRecords(content, kind)) {
    const { name } = merged.record;
    const comparable = comparableName(name);
    const first = firstByName.get(comparable);
    if (first === undefined) {
      firstByName.set(comparable, key);
      continue;
    }
    issues.push(
      recordIssue(
        'error',
        'segment-keys',
        kind,
        key,
        merged,
        ['name'],
        `${KIND_LABELS[kind]} ${key} is named "${name}", already used by ${first}`,
      ),
    );
  }
  return issues;
}

function checkDefaultBeats(content: MergedContent): ValidationIssue[] {
  const prefix = `${packs.BEAT_CONTENT_PREFIX}.`;
  return sortedRecords(content, 'angleType')
    .filter(([, merged]) => {
      const beatKey: string = merged.record.defaultBeatKey;
      return !isContentKey(beatKey) || !beatKey.startsWith(prefix);
    })
    .map(([key, merged]) =>
      recordIssue(
        'error',
        'segment-keys',
        'angleType',
        key,
        merged,
        ['defaultBeatKey'],
        `defaultBeatKey ${merged.record.defaultBeatKey} is not a beat content key (expected "${prefix}<name>")`,
      ),
    );
}

/** `methods[1].methodKey` → `['methods', 1, 'methodKey']`. */
function pathSteps(path: string | undefined): (string | number)[] {
  if (path === undefined) {
    return [];
  }
  return path
    .split(/[.[\]]/)
    .filter((step) => step !== '')
    .map((step) => (/^\d+$/.test(step) ? Number(step) : step));
}

function finishCatalogIssue(content: MergedContent, issue: FinishCatalogIssue): ValidationIssue {
  const finishPrefix = `${packs.FINISH_CONTENT_PREFIX}.`;
  const matchTypePrefix = `${packs.MATCH_TYPE_CONTENT_PREFIX}.`;
  const field = pathSteps(issue.path);
  if (issue.key.startsWith(finishPrefix)) {
    const key = issue.key.slice(finishPrefix.length);
    const merged = content.records.finish.get(key);
    if (merged !== undefined) {
      return recordIssue('error', 'segment-keys', 'finish', key, merged, field, issue.message);
    }
  }
  if (issue.key.startsWith(matchTypePrefix)) {
    const key = issue.key.slice(matchTypePrefix.length);
    const merged = content.records.matchType.get(key);
    if (merged !== undefined) {
      return recordIssue('error', 'segment-keys', 'matchType', key, merged, field, issue.message);
    }
  }
  return validationError({
    code: 'segment-keys',
    packId: content.packs.at(-1)?.id ?? '',
    path: [issue.key, ...field],
    message: issue.message,
  });
}

function checkFinishes(content: MergedContent): ValidationIssue[] {
  const catalogs = packs.catalogsFromRecords(content.records);
  return checkFinishCatalog(catalogs).map((issue) => finishCatalogIssue(content, issue));
}

/** An option catalog issue, located on the record its key names (by content-key namespace). */
function optionCatalogIssue(content: MergedContent, issue: OptionCatalogIssue): ValidationIssue {
  const field = pathSteps(issue.path);
  const stipulationKey = issue.key.slice(packs.STIPULATION_CONTENT_PREFIX.length + 1);
  const noteKey = issue.key.slice(packs.NOTE_CONTENT_PREFIX.length + 1);
  const planKey = issue.key.slice(packs.PLAN_CONTENT_PREFIX.length + 1);
  if (issue.key.startsWith(`${packs.STIPULATION_CONTENT_PREFIX}.`)) {
    const merged = content.records.stipulation.get(stipulationKey);
    if (merged !== undefined) {
      return recordIssue(
        'error',
        'segment-keys',
        'stipulation',
        stipulationKey,
        merged,
        field,
        issue.message,
      );
    }
  }
  if (issue.key.startsWith(`${packs.NOTE_CONTENT_PREFIX}.`)) {
    const merged = content.records.productionNote.get(noteKey);
    if (merged !== undefined) {
      return recordIssue(
        'error',
        'segment-keys',
        'productionNote',
        noteKey,
        merged,
        field,
        issue.message,
      );
    }
  }
  if (issue.key.startsWith(`${packs.PLAN_CONTENT_PREFIX}.`)) {
    const merged = content.records.matchPlan.get(planKey);
    if (merged !== undefined) {
      return recordIssue(
        'error',
        'segment-keys',
        'matchPlan',
        planKey,
        merged,
        field,
        issue.message,
      );
    }
  }
  return validationError({
    code: 'segment-keys',
    packId: content.packs.at(-1)?.id ?? '',
    path: [issue.key, ...field],
    message: issue.message,
  });
}

/**
 * MTCH7-02: a match's `noteKeys` name production notes, with no key twice, and a non-null `planKey`
 * names a match plan. A catalog the packs do not define is not checked, the same way
 * `checkSegmentContentKeys` skips one. Segments with no notes and no plan always pass.
 */
function checkSegmentOptions(world: GameWorldView, content: MergedContent): ValidationIssue[] {
  const { productionNotes, matchPlans } = packs.catalogsFromRecords(content.records);
  const packId = content.packs.at(-1)?.id ?? '';
  const issues: ValidationIssue[] = [];
  const issue = (segmentId: string, path: (string | number)[], message: string) =>
    validationError({
      code: 'segment-keys',
      packId,
      path: ['segments', segmentId, 'match', ...path],
      message: `segments ${segmentId}: ${message}`,
    });
  for (const segment of world.tables.segments.values()) {
    if (segment.kind !== 'match') {
      continue;
    }
    const { noteKeys, planKey } = segment.match;
    const seen = new Set<string>();
    noteKeys.forEach((noteKey, index) => {
      const path = ['noteKeys', index];
      const field = `match.noteKeys[${String(index)}]`;
      if (seen.has(noteKey)) {
        issues.push(issue(segment.id, path, `${field} ${noteKey} is already given earlier`));
        return;
      }
      seen.add(noteKey);
      if (productionNotes !== undefined && !Object.hasOwn(productionNotes, noteKey)) {
        issues.push(
          issue(segment.id, path, `${field} ${noteKey} is not a production note in the catalog`),
        );
      }
    });
    if (planKey !== null && matchPlans !== undefined && !Object.hasOwn(matchPlans, planKey)) {
      issues.push(
        issue(
          segment.id,
          ['planKey'],
          `match.planKey ${planKey} is not a match plan in the catalog`,
        ),
      );
    }
  }
  return issues;
}

/** MTCH7-01: stipulations, production notes and match plans are sound as a set. */
function checkOptions(content: MergedContent): ValidationIssue[] {
  const catalogs = packs.catalogsFromRecords(content.records);
  return checkOptionCatalogs(catalogs).map((issue) => optionCatalogIssue(content, issue));
}

export const segmentKeys: ContentRule = {
  id: 'segment-keys',
  description:
    'Every stored segment key (notes and plan included) names a catalog entry; the catalogs have a singles-like match type, unique names and beat default keys, and the finish catalog is sound',
  check(world, content) {
    return [
      ...checkSegments(world, content),
      ...checkSegmentOptions(world, content),
      ...checkSinglesLike(content),
      ...CATALOG_KINDS.flatMap((kind) => checkUniqueNames(content, kind)),
      ...checkDefaultBeats(content),
      ...checkFinishes(content),
      ...checkOptions(content),
    ];
  },
};
