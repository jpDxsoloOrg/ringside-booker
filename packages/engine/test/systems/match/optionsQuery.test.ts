// `match.options` (MTCH7-01): the stipulations, production notes and match plans with effect chips;
// a save without the catalogs says `available: false`.
// Design: docs/design/match-options.md
import { describe, expect, it } from 'vitest';
import { createEngine, initialEngineState, type Engine, type Viewer } from '../../../src/core/api';
import { fromWhole } from '../../../src/core/money';
import type { Catalogs } from '../../../src/model/catalogs';
import { defaultSystems } from '../../../src/systems';
import { effectChipsOf } from '../../../src/systems/match/options/chips';
import { TEST_CATALOGS } from '../../support/catalogs';
import { worldBuilder } from '../../support';
import { expectSerialisable } from '../../support/trace';

const PLAYER: Viewer = { kind: 'controller', controller: { kind: 'human', playerId: 'player-1' } };

function engineWith(catalogs: Catalogs): Engine {
  const built = worldBuilder().withCatalogs(catalogs).build();
  return createEngine({ state: initialEngineState(built.world), systems: defaultSystems });
}

function options() {
  const result = engineWith(TEST_CATALOGS).query('match.options', {}, PLAYER);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.reasons));
  }
  return result.data;
}

describe('match.options', () => {
  it('lists every stipulation, note and plan', () => {
    const data = options();
    expect(data.available).toBe(true);
    // The card says 15 stipulations but names 16; all 16 named entries ship.
    expect(data.stipulations).toHaveLength(16);
    expect(data.notes).toHaveLength(6);
    expect(data.plans).toHaveLength(9);
    expect(data.limits.maxStipulations).toBeGreaterThan(0);
    expect(data.limits.maxNotes).toBeGreaterThan(0);
    expectSerialisable(data);
  });

  it('gives the endurance stipulation a Longer chip', () => {
    const endurance = options().stipulations.find(
      (option) => option.key === 'stipulation.endurance',
    );
    expect(endurance?.chips.map((chip) => chip.label)).toContain('Longer');
    expect(endurance?.chips.find((chip) => chip.label === 'Longer')?.direction).toBe('up');
  });

  it('gives the major spot note Costs money and Needs spot workers chips', () => {
    const spot = options().notes.find((option) => option.key === 'note.major-spot');
    const labels = spot?.chips.map((chip) => chip.label) ?? [];
    expect(labels).toContain('Costs money');
    expect(labels).toContain('Needs spot workers');
    expect(spot?.baseCost).toBe(fromWhole(12000));
    expect(spot?.spotWorkers).toEqual({ min: 1, max: 2 });
    expect(spot?.excludes).toEqual(['note.keep-it-safe']);
  });

  it('gives a plan its requirement labels', () => {
    const torch = options().plans.find((option) => option.key === 'plan.passing-the-torch');
    expect(torch?.requirements).toHaveLength(2);
    const sprint = options().plans.find((option) => option.key === 'plan.sprint');
    expect(sprint?.requirements).toEqual([]);
  });

  it('says available: false with empty lists for a save without the catalogs', () => {
    const result = engineWith({}).query('match.options', {}, PLAYER);
    expect(result.ok && result.data).toMatchObject({
      available: false,
      stipulations: [],
      notes: [],
      plans: [],
    });
  });

  it('is the same for every viewer', () => {
    const engine = engineWith(TEST_CATALOGS);
    const omniscient: Viewer = { kind: 'omniscient' };
    expect(engine.query('match.options', {}, omniscient)).toEqual(
      engine.query('match.options', {}, PLAYER),
    );
  });
});

describe('effectChipsOf', () => {
  it('leaves out neutral fields and orders the rest', () => {
    expect(
      effectChipsOf({
        crowd: { factor: 1, add: 0 },
        workRate: { factor: 0.9, add: 0 },
        durationShift: -1,
        risk: { injury: 1.2, fatigue: 0.8, wear: 1 },
      }),
    ).toEqual([
      { label: 'Work rate', direction: 'down' },
      { label: 'Shorter', direction: 'down' },
      { label: 'Injury risk', direction: 'up' },
      { label: 'Fatigue', direction: 'down' },
    ]);
  });

  it('shows a plain marker for a factor and a step that pull opposite ways', () => {
    expect(effectChipsOf({ crowd: { factor: 1.1, add: -2 } })).toEqual([
      { label: 'Crowd', direction: 'neutral' },
    ]);
  });

  it('has no chips for an entry that changes nothing', () => {
    expect(effectChipsOf({})).toEqual([]);
  });
});
