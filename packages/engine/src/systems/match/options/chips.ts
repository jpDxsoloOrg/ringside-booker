/**
 * Effect chips (MTCH7-01): the short badges the lab shows beside a stipulation, note or plan
 * ("Crowd ↑", "Longer", "Costs money"). Derived from the catalog entry, never stored, and only for
 * fields that are not neutral, so a chip always means something.
 *
 * Order: Crowd, Work rate, Longer or Shorter, Injury risk, Fatigue, Wear, Costs money, Needs spot
 * workers.
 */

/** The labels a chip may carry. */
export const EFFECT_CHIP_LABELS = [
  'Crowd',
  'Work rate',
  'Longer',
  'Shorter',
  'Injury risk',
  'Fatigue',
  'Wear',
  'Costs money',
  'Needs spot workers',
] as const;
export type EffectChipLabel = (typeof EFFECT_CHIP_LABELS)[number];

export interface EffectChip {
  label: EffectChipLabel;
  /** Whether the effect raises, lowers or only marks the match. `neutral` is a plain marker. */
  direction: 'up' | 'down' | 'neutral';
}

interface RiskLike {
  readonly injury: number;
  readonly fatigue: number;
  readonly wear: number;
}

/** What `effectChipsOf` reads; stipulations, notes and plans each fill in some of it. */
export interface ChipSource {
  readonly crowd?: { readonly factor?: number | undefined; readonly add: number } | undefined;
  readonly workRate?: { readonly factor?: number | undefined; readonly add: number } | undefined;
  readonly durationShift?: number | undefined;
  readonly risk?: RiskLike | undefined;
  readonly spotRisk?: RiskLike | undefined;
  readonly baseCost?: number | undefined;
  readonly spotWorkers?: object | null | undefined;
}

type Direction = EffectChip['direction'];

/** `up` when the effect adds, `down` when it takes away, `null` when it changes nothing. */
function directionOfEffect(
  effect: { factor?: number | undefined; add: number } | undefined,
): Direction | null {
  if (effect === undefined) {
    return null;
  }
  const factorSign = Math.sign((effect.factor ?? 1) - 1);
  const addSign = Math.sign(effect.add);
  if (factorSign === 0 && addSign === 0) {
    return null;
  }
  if (factorSign !== 0 && addSign !== 0 && factorSign !== addSign) {
    // A factor and a step pulling opposite ways: show a plain marker.
    return 'neutral';
  }
  const sign = factorSign !== 0 ? factorSign : addSign;
  return sign > 0 ? 'up' : 'down';
}

/** `up` when any dial is above 1, else `down` when any is below 1, `null` when all are 1. */
function directionOfRisk(
  dial: (risk: RiskLike) => number,
  ...risks: (RiskLike | undefined)[]
): 'up' | 'down' | null {
  const values = risks.flatMap((risk) => (risk === undefined ? [] : [dial(risk)]));
  if (values.some((value) => value > 1)) {
    return 'up';
  }
  if (values.some((value) => value < 1)) {
    return 'down';
  }
  return null;
}

/** The chips of a stipulation, note or plan, in the fixed order, neutral fields left out. */
export function effectChipsOf(entry: ChipSource): EffectChip[] {
  const chips: EffectChip[] = [];
  const crowd = directionOfEffect(entry.crowd);
  if (crowd !== null) {
    chips.push({ label: 'Crowd', direction: crowd });
  }
  const workRate = directionOfEffect(entry.workRate);
  if (workRate !== null) {
    chips.push({ label: 'Work rate', direction: workRate });
  }
  if (entry.durationShift !== undefined && entry.durationShift > 0) {
    chips.push({ label: 'Longer', direction: 'up' });
  }
  if (entry.durationShift !== undefined && entry.durationShift < 0) {
    chips.push({ label: 'Shorter', direction: 'down' });
  }
  const dials: readonly [EffectChipLabel, (risk: RiskLike) => number][] = [
    ['Injury risk', (risk) => risk.injury],
    ['Fatigue', (risk) => risk.fatigue],
    ['Wear', (risk) => risk.wear],
  ];
  for (const [label, dial] of dials) {
    const direction = directionOfRisk(dial, entry.risk, entry.spotRisk);
    if (direction !== null) {
      chips.push({ label, direction });
    }
  }
  if (entry.baseCost !== undefined && entry.baseCost > 0) {
    chips.push({ label: 'Costs money', direction: 'up' });
  }
  if (entry.spotWorkers !== undefined && entry.spotWorkers !== null) {
    chips.push({ label: 'Needs spot workers', direction: 'neutral' });
  }
  return chips;
}
