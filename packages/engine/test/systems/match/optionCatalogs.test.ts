// The option catalogs (MTCH7-01): the shipped stipulations, production notes and match plans parse
// and pass `checkOptionCatalogs`; hand-built bad catalogs give one issue each; a pack patch wins.
// Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { parseContentKey } from '../../../src/core/content-key';
import type { Catalogs } from '../../../src/model/catalogs';
import {
  catalogsFromRecords,
  mergeRecords,
  resolvePacks,
  type MergedContent,
  type RawPack,
} from '../../../src/persistence/packs';
import {
  OPTION_CATALOG_ISSUE_CODES,
  checkOptionCatalogs,
} from '../../../src/systems/match/catalog/optionChecks';
import { testPack } from '../../support/fixture-packs';
import { TEST_CATALOGS } from '../../support/catalogs';

function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new Error(`missing ${what}`);
  }
  return value;
}

/** A copy of the shipped catalogs to break on purpose. */
function copyOfShipped(): Catalogs {
  return structuredClone(TEST_CATALOGS);
}

function stipulationIn(catalogs: Catalogs, key: string) {
  return must(must(catalogs.stipulations, 'stipulations')[parseContentKey(key)], key);
}

function noteIn(catalogs: Catalogs, key: string) {
  return must(must(catalogs.productionNotes, 'notes')[parseContentKey(key)], key);
}

function planIn(catalogs: Catalogs, key: string) {
  return must(must(catalogs.matchPlans, 'plans')[parseContentKey(key)], key);
}

describe('the shipped option catalogs', () => {
  it('load with the other match catalogs and hold every entry', () => {
    // The card says 15 stipulations but names 16; all 16 named entries ship.
    expect(Object.keys(TEST_CATALOGS.stipulations ?? {})).toHaveLength(16);
    expect(Object.keys(TEST_CATALOGS.productionNotes ?? {})).toHaveLength(6);
    expect(Object.keys(TEST_CATALOGS.matchPlans ?? {})).toHaveLength(9);
  });

  it('use content keys in each catalog namespace', () => {
    for (const key of Object.keys(TEST_CATALOGS.stipulations ?? {})) {
      expect(key.startsWith('stipulation.')).toBe(true);
    }
    for (const key of Object.keys(TEST_CATALOGS.productionNotes ?? {})) {
      expect(key.startsWith('note.')).toBe(true);
    }
    for (const key of Object.keys(TEST_CATALOGS.matchPlans ?? {})) {
      expect(key.startsWith('plan.')).toBe(true);
    }
  });

  it('pass checkOptionCatalogs with no issues', () => {
    expect(checkOptionCatalogs(TEST_CATALOGS)).toEqual([]);
  });

  it('never state a style penalty: every style requirement misses at factor 1', () => {
    for (const plan of Object.values(TEST_CATALOGS.matchPlans ?? {})) {
      for (const requirement of plan.requirements) {
        if (requirement.kind === 'styles' || requirement.kind === 'distinctStyles') {
          expect(requirement.missedFactor).toBe(1);
        }
      }
    }
  });
});

describe('checkOptionCatalogs on hand-built bad catalogs', () => {
  it('reports nothing for a world without option catalogs', () => {
    expect(checkOptionCatalogs({})).toEqual([]);
  });

  it('reports an asymmetric excludes once', () => {
    const catalogs = copyOfShipped();
    stipulationIn(catalogs, 'stipulation.steel-cage').excludes = [];
    const issues = checkOptionCatalogs(catalogs);
    expect(issues.map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.asymmetricExclude,
    ]);
    expect(issues[0]?.key).toBe('stipulation.elimination-cage');
  });

  it('reports an entry that excludes itself once', () => {
    const catalogs = copyOfShipped();
    noteIn(catalogs, 'note.entrance').excludes = [parseContentKey('note.entrance')];
    expect(checkOptionCatalogs(catalogs).map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.selfExclude,
    ]);
  });

  it('reports an unknown deny category once', () => {
    const catalogs = copyOfShipped();
    stipulationIn(catalogs, 'stipulation.lumberjack').finishRules.denyCategories = ['nonsense'];
    expect(checkOptionCatalogs(catalogs).map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.unknownDenyCategory,
    ]);
  });

  it('reports a style that is both favoured and disfavoured once', () => {
    const catalogs = copyOfShipped();
    stipulationIn(catalogs, 'stipulation.hardcore').styleFit.disfavoured = ['brawler'];
    const issues = checkOptionCatalogs(catalogs);
    expect(issues.map((issue) => issue.code)).toEqual([OPTION_CATALOG_ISSUE_CODES.invalid]);
    expect(issues[0]?.path).toBe('styleFit.disfavoured');
  });

  it('reports a plan with every stat weight 0 once', () => {
    const catalogs = copyOfShipped();
    planIn(catalogs, 'plan.sprint').statWeights = { athleticism: 0 };
    const issues = checkOptionCatalogs(catalogs);
    expect(issues.map((issue) => issue.code)).toEqual([OPTION_CATALOG_ISSUE_CODES.invalid]);
    expect(issues[0]?.key).toBe('plan.sprint');
  });

  it('reports a note with spotRisk but no spotWorkers once', () => {
    const catalogs = copyOfShipped();
    noteIn(catalogs, 'note.stunt').spotRisk = { injury: 2, fatigue: 1, wear: 1 };
    const issues = checkOptionCatalogs(catalogs);
    expect(issues.map((issue) => issue.code)).toEqual([OPTION_CATALOG_ISSUE_CODES.invalid]);
    expect(issues[0]?.path).toBe('spotRisk');
  });

  it('reports a style requirement that would penalise once', () => {
    const catalogs = copyOfShipped();
    const showcase = planIn(catalogs, 'plan.technical-showcase');
    const [requirement] = showcase.requirements;
    if (requirement?.kind !== 'styles') {
      throw new Error('expected a styles requirement');
    }
    requirement.missedFactor = 0.9;
    expect(checkOptionCatalogs(catalogs).map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.invalid,
    ]);
  });

  it('reports when every plan has requirements', () => {
    const catalogs = copyOfShipped();
    for (const key of ['plan.sprint', 'plan.comedy']) {
      planIn(catalogs, key).requirements = [
        {
          kind: 'history',
          label: 'The two sides met lately',
          missedFactor: 0.9,
          recentShows: 2,
        },
      ];
    }
    expect(checkOptionCatalogs(catalogs).map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.noOpenPlan,
    ]);
  });

  it('reports a stipulation that expects two notes that exclude each other once', () => {
    const catalogs = copyOfShipped();
    stipulationIn(catalogs, 'stipulation.ladder').expectsNotes = [
      parseContentKey('note.major-spot'),
      parseContentKey('note.keep-it-safe'),
    ];
    expect(checkOptionCatalogs(catalogs).map((issue) => issue.code)).toEqual([
      OPTION_CATALOG_ISSUE_CODES.expectedNotesClash,
    ]);
  });
});

function merged(packs: readonly RawPack[], rootIds: readonly string[]): MergedContent {
  const resolved = resolvePacks(packs, rootIds);
  if (!resolved.ok) {
    throw new Error(JSON.stringify(resolved.issues));
  }
  const result = mergeRecords(resolved.value);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.issues));
  }
  return result.value;
}

describe('a pack patch to an option', () => {
  const base = testPack({
    id: 'option-base',
    kind: 'base',
    records: {
      stipulation: [
        {
          key: 'hardcore',
          name: 'Hardcore',
          summary: 'Weapons are legal.',
          crowd: { factor: 1.06, add: 0 },
        },
      ],
    },
  });
  const addon = testPack({
    id: 'option-addon',
    dependsOn: [{ id: 'option-base', version: '^1.0.0' }],
    records: {
      stipulation: [
        { key: 'hardcore', $override: 'patch', crowd: { factor: 1.2, add: 0 } },
      ],
    },
  });

  it('loads and wins over the base value', () => {
    const content = merged([base, addon], ['option-addon']);
    expect(content.records.stipulation.get('hardcore')?.sourcePackId).toBe('option-addon');
    const catalogs = catalogsFromRecords(content.records);
    const entry = must(
      catalogs.stipulations?.[parseContentKey('stipulation.hardcore')],
      'stipulation.hardcore',
    );
    expect(entry.crowd.factor).toBe(1.2);
    // The fields the patch did not name keep their defaults.
    expect(entry.workRate).toEqual({ factor: 1, add: 0 });
  });

  it('is refused when the patched value is out of range', () => {
    const badAddon = testPack({
      id: 'option-addon',
      dependsOn: [{ id: 'option-base', version: '^1.0.0' }],
      records: {
        stipulation: [
          { key: 'hardcore', $override: 'patch', crowd: { factor: 1.8, add: 0 } },
        ],
      },
    });
    const resolved = resolvePacks([base, badAddon], ['option-addon']);
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(mergeRecords(resolved.value).ok).toBe(false);
    }
  });
});
