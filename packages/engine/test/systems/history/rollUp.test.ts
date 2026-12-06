// The history roll-up (POL4-08): the last `history.keepDetailDays` days in detail, older play as
// totals, and no current number touched.
// Design: docs/design/save-format.md#history-retention
import { describe, expect, it } from 'vitest';
import { SLOW_TESTS } from '../../support/slow';
import {
  createEngine,
  engineLoadOptions,
  engineSaveState,
  initialEngineState,
  OMNISCIENT_VIEWER,
  type Engine,
} from '../../../src/core/api';
import type { SystemBundle } from '../../../src/core/api/system';
import { addDays, compareDates, weekday, yearMonthOf, type GameDate } from '../../../src/core/date';
import { TABLES } from '../../../src/model/tables';
import { encodeSave } from '../../../src/persistence/codec';
import { loadSave } from '../../../src/persistence/load';
import type { SerializedTables } from '../../../src/persistence/save-document';
import { createSaveDocument } from '../../../src/persistence/world-document';
import { defaultSystems } from '../../../src/systems';
import {
  detailKeptFrom,
  detailKeptNoteFor,
  historySystem,
  keepDetailPeriodText,
} from '../../../src/systems/history';
import { withMyShowsRun } from '../../support';
import { aDeal, aNetwork } from '../../support/builders/media';
import { cardEveryShowSystem } from '../../support/card-every-show';
import { rosterWorld } from '../../support/worlds';

const DAYS = 70;
const KEEP = 28;

/** Each deal's newest airings kept past the window: low, so ten weeks of airings get rolled up. */
const KEEP_PER_DEAL = 2;

async function run(
  systems: readonly SystemBundle[],
  rosterSize = 60,
  days = DAYS,
): Promise<Engine> {
  const { world } = rosterWorld(rosterSize);
  // A TV deal for the (computer-run) promotion, so its weekly show airs (ECO8-04).
  const added = world.transact('a TV deal', (tx) => {
    const regionIds = [...tx.view.tables.regions.ids()];
    const networkId = tx.insert(
      'networks',
      aNetwork({
        id: tx.mintId('networks'),
        coverage: { continentIds: [], countryIds: [], regionIds },
      }),
    ).id;
    for (const promotionId of tx.view.tables.promotions.ids()) {
      tx.insert('deals', aDeal({ id: tx.mintId('deals'), networkId, promotionId }));
    }
  });
  if (!added.ok) throw added.error;
  const engine = createEngine({
    state: {
      ...initialEngineState(world),
      tunableOverrides: { 'broadcast.airing.keepPerDeal': KEEP_PER_DEAL },
    },
    systems: withMyShowsRun([...systems, cardEveryShowSystem]),
  });
  const advanced = await engine.advanceDays({ maxDays: days });
  expect(advanced.failures).toEqual([]);
  return engine;
}

/** Each promotion's money by month and category: rows plus rolled-up totals. */
function moneyByMonth(tables: SerializedTables): Map<string, number> {
  const totals = new Map<string, number>();
  const add = (key: string, amount: number): void => {
    totals.set(key, (totals.get(key) ?? 0) + amount);
  };
  for (const row of tables.ledgerEntries) {
    add(`${row.promotionId}|${yearMonthOf(row.date)}|${row.category}`, row.amount);
  }
  for (const promotion of tables.promotions) {
    for (const month of promotion.ledgerMonths) {
      for (const [category, amount] of Object.entries(month.byCategory)) {
        add(`${promotion.id}|${month.month}|${category}`, amount);
      }
    }
  }
  return totals;
}

/** The last Monday on or before `date`: the day the newest roll-up ran. */
function lastMonday(date: GameDate): GameDate {
  let day = date;
  while (weekday(day) !== 0) {
    day = addDays(day, -1);
  }
  return day;
}

describe('history.rollUp', () => {
  it.runIf(SLOW_TESTS)(
    'changes no current number: a run without it ends the same',
    { timeout: 60_000 },
    async () => {
      const rolledState = (await run(defaultSystems)).exportState();
      const rolled = rolledState.world.tables;
      const kept = (
        await run(defaultSystems.filter((system) => system.id !== historySystem.id))
      ).exportState().world.tables;

      const withoutRollUp = (rows: SerializedTables['promotions']) =>
        rows.map((row) => ({ ...row, ledgerMonths: [] }));
      expect(withoutRollUp(rolled.promotions)).toEqual(withoutRollUp(kept.promotions));
      expect(rolled.people).toEqual(kept.people);
      expect(rolled.employments).toEqual(kept.employments);
      expect(rolled.titles).toEqual(kept.titles);
      expect(rolled.titleReigns).toEqual(kept.titleReigns);
      // Division records (RNK-01) are never rolled up.
      expect(rolled.matchRecords).toEqual(kept.matchRecords);
      // Aftermaths before the window keep only the show region's change, which Recent form reads.
      const showRegionOnly = (rows: SerializedTables['aftermaths']) =>
        rows.map((row) => {
          const shown = row.popularity.byRegion[row.showRegionId];
          return {
            ...row,
            popularity: {
              ...row.popularity,
              byRegion: shown === undefined ? {} : { [row.showRegionId]: shown },
            },
          };
        });
      expect(showRegionOnly(rolled.aftermaths)).toEqual(showRegionOnly(kept.aftermaths));
      expect(JSON.stringify(rolled.aftermaths).length).toBeLessThan(
        JSON.stringify(kept.aftermaths).length,
      );
      // Progress rows before the window are trimmed (CRTV4-02); `progressTotals` keep the counts.
      const windowFrom = detailKeptFrom(
        lastMonday(addDays(rolledState.world.meta.currentDate, -1)),
        KEEP,
      );
      const recentProgress = (rows: SerializedTables['storylines']) =>
        rows.map((row) => ({
          ...row,
          progress: row.progress.filter((entry) => compareDates(entry.date, windowFrom) >= 0),
        }));
      expect(recentProgress(rolled.storylines)).toEqual(recentProgress(kept.storylines));
      const withoutHistory = (rows: SerializedTables['eventInstances']) =>
        rows.map((row) =>
          row.result === null ? row : { ...row, result: { ...row.result, history: undefined } },
        );
      expect(withoutHistory(rolled.eventInstances)).toEqual(withoutHistory(kept.eventInstances));
      // Money by month and category adds up the same, from rows or from rolled-up totals.
      expect(moneyByMonth(rolled)).toEqual(moneyByMonth(kept));
      // Airings (ECO8-04): the window's rows and each deal's newest are kept as they were; older
      // rival rows go, their viewers kept on each show's result (compared above).
      expect(kept.airings.length).toBeGreaterThan(rolled.airings.length);
      const keptById = new Map(kept.airings.map((row) => [row.id, row]));
      for (const row of rolled.airings) {
        expect(keptById.get(row.id)).toEqual(row);
      }
      const inWindow = (rows: SerializedTables['airings']) =>
        rows.filter((row) => compareDates(row.airDate, windowFrom) >= 0);
      expect(inWindow(rolled.airings)).toEqual(inWindow(kept.airings));
      for (const row of kept.airings.filter((airing) => airing.status === 'aired')) {
        const show = rolled.eventInstances.find((instance) => instance.id === row.eventInstanceId);
        expect(show?.result?.viewers, row.id).toBe(row.viewers);
      }
      // And the save really is smaller.
      expect(rolled.segments.length).toBeLessThan(kept.segments.length);
      expect(rolled.participants.length).toBeLessThan(kept.participants.length);
      expect(rolled.ledgerEntries.length).toBeLessThan(kept.ledgerEntries.length);
      expect(rolled.popularityShowChanges.length).toBeLessThan(kept.popularityShowChanges.length);
    },
  );

  // The roll-up keeps each worker's newest 10 matches, so this needs a small roster and more than
  // 10 weekly shows before any match can go.
  it('keeps division records after their matches are deleted', async () => {
    const engine = await run(defaultSystems, 8, 140);
    const { tables } = engine.exportState().world;
    const segmentIds = new Set(tables.segments.map((segment) => segment.id));
    expect(tables.matchRecords.some((row) => !segmentIds.has(row.segmentId))).toBe(true);
  });

  it('keeps only the window in detail, summarises older shows and still loads', async () => {
    const engine = await run(defaultSystems);
    const state = engine.exportState();
    const { tables } = state.world;
    // `currentDate` is the next day to run; the newest roll-up ran on the Monday before it.
    const from = detailKeptFrom(lastMonday(addDays(state.world.meta.currentDate, -1)), KEEP);

    expect(tables.ledgerEntries.every((row) => compareDates(row.date, from) >= 0)).toBe(true);
    expect(tables.popularityShowChanges.every((row) => compareDates(row.date, from) >= 0)).toBe(
      true,
    );
    const old = tables.eventInstances.filter(
      (show) => show.status === 'completed' && compareDates(show.date, from) < 0,
    );
    expect(old.length).toBeGreaterThan(0);
    for (const show of old) {
      expect(show.result?.history, show.id).toBeDefined();
    }
    for (const promotion of tables.promotions) {
      expect(promotion.ledgerMonths.length, promotion.id).toBeGreaterThan(0);
    }
    // Rival airings past the window: only each deal's newest stay (ECO8-04).
    expect(tables.airings.length).toBeGreaterThan(0);
    for (const deal of tables.deals) {
      const old = tables.airings.filter(
        (row) => row.dealId === deal.id && compareDates(row.airDate, from) < 0,
      );
      expect(old.length, deal.id).toBeLessThanOrEqual(KEEP_PER_DEAL);
    }

    // The results page of an old show: a summary and a plain note, no card, never "off-screen".
    const [first] = old;
    if (first === undefined) throw new Error('no old show');
    const results = engine.query('shows.results', { eventInstanceId: first.id }, OMNISCIENT_VIEWER);
    if (!results.ok || results.data === null) throw new Error('no results');
    expect(results.data.segments).toEqual([]);
    expect(results.data.offscreen).toBe(false);
    expect(results.data.history).toMatchObject({
      segments: first.result?.history?.segments,
      note: 'Details are kept for the last 4 weeks.',
    });
    expect(results.data.result?.score).toBe(first.result?.score);

    const doc = createSaveDocument(engineSaveState(state), {
      headerPromotionId: null,
      savedAt: '2026-11-08T12:00:00.000Z',
      label: 'History',
      engineVersion: '0.1.0',
    });
    expect((await loadSave(await encodeSave(doc), TABLES, engineLoadOptions())).ok).toBe(true);
  });
});

describe('the detail note', () => {
  it('says how long details are kept in plain words', () => {
    expect(keepDetailPeriodText(28)).toBe('4 weeks');
    expect(keepDetailPeriodText(7)).toBe('week');
    expect(keepDetailPeriodText(10)).toBe('10 days');
    expect(detailKeptNoteFor(28)).toBe('Details are kept for the last 4 weeks.');
    expect(detailKeptNoteFor(1)).toBe('Details are kept for the last day.');
    expect(detailKeptNoteFor(0)).toBe('Details are kept only for today.');
  });
});
