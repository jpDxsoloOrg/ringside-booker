/**
 * Slot role, duration class and slot weight (D-10).
 *
 * You never set minutes. A segment's position on the card decides its role, the role implies a
 * duration class and a weight, and a match type may move the class one step. None of it is stored:
 * every caller derives it on demand, so reordering a card can never leave a stale role behind.
 *
 * Design: docs/design/match-rating.md#slots.
 */

import { constantOf, startCalc, startDecision, type Decision, type Traced } from '../../core/trace';
import type { DurationShift, MatchTypeDef } from '../../model/catalogs';
import { DURATION_CLASSES, type DurationClass } from '../../model/duration-class';
import type { EngineTunables, TunableKey } from '../tunables';

/** The roles a slot can have, in card order. */
export const SLOT_ROLES = ['preShow', 'opener', 'midcard', 'semiMain', 'mainEvent'] as const;
export type SlotRole = (typeof SLOT_ROLES)[number];

/** How long a segment runs, without minutes. Shortest first. Defined in the model leaf. */
export { DURATION_CLASSES, type DurationClass };

/** The role names as the player reads them. */
export const SLOT_ROLE_LABELS: Readonly<Record<SlotRole, string>> = {
  preShow: 'Pre-show',
  opener: 'Opener',
  midcard: 'Midcard',
  semiMain: 'Semi-main',
  mainEvent: 'Main event',
};

/** The duration class names as the player reads them. */
export const DURATION_CLASS_LABELS: Readonly<Record<DurationClass, string>> = {
  short: 'Short',
  standard: 'Standard',
  long: 'Long',
};

export const SLOTS_DOC_REF = 'match-rating.md#slots';
export const DURATION_SHIFT_DOC_REF = 'match-options.md#duration-shift';

/** Why the net shift stops at one class (D-10). */
export const MAX_DURATION_SHIFT_REASON = 'a slot moves at most one duration class';

/** Where a segment sits. Slots are 1-based and counted separately for the pre-show. */
export interface SlotPosition {
  /** The segment's slot: 1..`slots` on the main card, 1 or more on the pre-show. */
  slot: number;
  /** How many slots the main card has. */
  slots: number;
  /** True for a pre-show slot. */
  preShow: boolean;
}

/** What `durationClassOf` needs. */
export interface DurationClassInputs {
  role: SlotRole;
  /** The segment's match type, or null for a talking segment (no shift). */
  matchType: Pick<MatchTypeDef, 'name' | 'durationShift'> | null;
  /**
   * EVT4-08: the time the booker set for the segment (Short, Standard or Long), which replaces the
   * role's class before the match type shifts it. Null or left out: the role's own class. The main
   * event cannot be booked shorter than long.
   */
  booked?: DurationClass | null;
  /**
   * MTCH7-03: other things that move the class, such as the match's stipulations
   * (`durationShiftsOf`). They count alongside the match type's own shift, and the net shift is
   * at most one class either way. Left out or all 0: the class is decided exactly as before.
   * Ignored for a talking segment.
   */
  shifts?: readonly DurationShiftLine[] | undefined;
}

/** One thing that moves a slot's duration class: "Endurance Match", one step longer. */
export interface DurationShiftLine {
  readonly label: string;
  readonly steps: DurationShift;
}

/** What `slotWeightOf` needs. */
export interface SlotWeightInputs {
  role: SlotRole;
}

export interface SlotDeps {
  tunables: EngineTunables;
}

type ShiftableRole = Exclude<SlotRole, 'mainEvent'>;

const DURATION_CLASS_KEYS = {
  preShow: 'match.slot.durationClass.preShow',
  opener: 'match.slot.durationClass.opener',
  midcard: 'match.slot.durationClass.midcard',
  semiMain: 'match.slot.durationClass.semiMain',
} as const satisfies Readonly<Record<ShiftableRole, TunableKey>>;

const WEIGHT_KEYS = {
  preShow: 'match.slot.weight.preShow',
  opener: 'match.slot.weight.opener',
  midcard: 'match.slot.weight.midcard',
  semiMain: 'match.slot.weight.semiMain',
  mainEvent: 'match.slot.weight.mainEvent',
} as const satisfies Readonly<Record<SlotRole, TunableKey>>;

function isWholeNumber(value: number): boolean {
  return Number.isSafeInteger(value);
}

function checkPosition({ slot, slots, preShow }: SlotPosition): void {
  if (!isWholeNumber(slots) || slots < 1) {
    throw new RangeError(
      `slotRoleOf: slots must be a whole number of at least 1, got ${String(slots)}`,
    );
  }
  if (!isWholeNumber(slot) || slot < 1) {
    throw new RangeError(
      `slotRoleOf: slot must be a whole number of at least 1, got ${String(slot)}`,
    );
  }
  if (!preShow && slot > slots) {
    throw new RangeError(
      `slotRoleOf: slot ${String(slot)} is past the last of ${String(slots)} main-card slots`,
    );
  }
}

/**
 * The role a slot's position gives it. Rules, first match wins: a pre-show slot is `preShow`; the
 * last main-card slot is the `mainEvent`; the slot before it is the `semiMain` when the card has at
 * least `match.slot.semiMainFromSlots` slots; slot 1 is the `opener`; anything else is `midcard`.
 *
 * Throws `RangeError` for a slot outside the card; callers validate first.
 */
export function slotRoleOf(position: SlotPosition, deps: SlotDeps): Traced<SlotRole> {
  checkPosition(position);
  const { slot, slots, preShow } = position;
  const decision = startDecision<SlotRole>('Slot role', { docRef: SLOTS_DOC_REF });
  const where = preShow
    ? `Pre-show slot ${String(slot)}`
    : `Slot ${String(slot)} of ${String(slots)}`;
  decision.note(where);

  decision.rule('On the pre-show', preShow);
  if (preShow) {
    return decision.choose('preShow', 'On the pre-show');
  }
  const last = slot === slots;
  decision.rule('Last slot of the main card', last);
  if (last) {
    return decision.choose('mainEvent', 'Last slot of the main card');
  }
  const semiMainFrom = decision.tunable(
    deps.tunables,
    'match.slot.semiMainFromSlots',
    'Smallest main card with a semi-main',
  );
  const semiMain = slot === slots - 1 && slots >= semiMainFrom;
  const semiMainRule = `Slot before the main event on a card of ${String(semiMainFrom)} or more slots`;
  decision.rule(semiMainRule, semiMain);
  if (semiMain) {
    return decision.choose('semiMain', semiMainRule);
  }
  const first = slot === 1;
  decision.rule('First slot of the main card', first);
  if (first) {
    return decision.choose('opener', 'First slot of the main card');
  }
  return decision.choose('midcard', 'Between the opener and the top of the card');
}

/** How many steps `durationClass` is above (positive) or below (negative) `from`. */
export function durationStepsBetween(from: DurationClass, durationClass: DurationClass): number {
  return DURATION_CLASSES.indexOf(durationClass) - DURATION_CLASSES.indexOf(from);
}

/**
 * The usual class and the steps a booked time moves it, for a role and shifter. The usual class
 * already carries the other shifts (`inputs.shifts`), so only the booker's own time counts as steps.
 */
export function bookedSteps(
  inputs: DurationClassInputs,
  duration: DurationClass,
  tunables: EngineTunables,
): { usual: DurationClass; steps: number } {
  const usual = durationClassOf(
    { role: inputs.role, matchType: inputs.matchType, shifts: inputs.shifts },
    { tunables },
  );
  return { usual: usual.value, steps: durationStepsBetween(usual.value, duration) };
}

function classAt(index: number): DurationClass {
  const clamped = Math.min(Math.max(index, 0), DURATION_CLASSES.length - 1);
  return DURATION_CLASSES[clamped] ?? 'standard';
}

/** The class `booked` sets in place of the role's `base`, or `base` when it is ignored. */
function bookedBase(
  role: SlotRole,
  base: DurationClass,
  booked: DurationClass | null,
): DurationClass {
  if (booked === null || booked === base) {
    return base;
  }
  if (role === 'mainEvent') {
    return base;
  }
  return booked;
}

function shiftWords(steps: number): string {
  return steps > 0 ? 'one class longer' : 'one class shorter';
}

/**
 * The net shift of `lines` (MTCH7-03, D-10): their steps added up, then kept within one class
 * either way ("a slot moves at most one duration class"). One line per thing that moves it.
 */
export function netDurationShift(lines: readonly DurationShiftLine[]): Traced<number> {
  const calc = startCalc('Duration shift', 0, {
    startLabel: 'No shift',
    unit: 'count',
    docRef: DURATION_SHIFT_DOC_REF,
  });
  for (const line of lines) {
    calc.add(`${line.label}: ${shiftWords(line.steps)}`, line.steps);
  }
  if (calc.current > 1) {
    calc.min('At most one class longer', constantOf('One class', 1, MAX_DURATION_SHIFT_REASON));
  } else if (calc.current < -1) {
    calc.max('At most one class shorter', constantOf('One class', -1, MAX_DURATION_SHIFT_REASON));
  }
  return calc.done();
}

interface ShiftedInputs {
  readonly role: SlotRole;
  readonly base: DurationClass;
  readonly matchType: Pick<MatchTypeDef, 'name' | 'durationShift'>;
  /** The other shifts, none of them 0. */
  readonly others: readonly DurationShiftLine[];
}

/**
 * The class once the match type and the other shifts (stipulations) are counted together. Lines
 * read "Endurance Match: one class longer (Standard → Long)"; the main event still stays long.
 */
function chooseWithShifts(
  decision: Decision<DurationClass>,
  inputs: ShiftedInputs,
): Traced<DurationClass> {
  const { role, base, matchType, others } = inputs;
  const lines: DurationShiftLine[] = [
    ...(matchType.durationShift === 0
      ? []
      : [{ label: matchType.name, steps: matchType.durationShift }]),
    ...others,
  ];
  const net = netDurationShift(lines);
  decision.include('Duration shift', net);
  const steps = net.value;
  const baseLabel = DURATION_CLASS_LABELS[base];
  if (steps === 0) {
    const because = `The shifts cancel out: ${SLOT_ROLE_LABELS[role]} → ${baseLabel}`;
    decision.note(because);
    return decision.choose(base, because);
  }
  const who = lines.length === 1 && lines[0] !== undefined ? lines[0].label : 'Together';
  if (role === 'mainEvent' && steps < 0) {
    decision.rule(`${who} would pull it down a step`, true);
    decision.rule('Main event stays long', true);
    return decision.choose('long', 'Main event stays long');
  }
  const shifted = classAt(DURATION_CLASSES.indexOf(base) + steps);
  if (shifted === base) {
    const edge = steps > 0 ? 'the longest' : 'the shortest';
    const because = `${who}: ${shiftWords(steps)}, but ${baseLabel} is already ${edge}`;
    decision.rule(because, false);
    return decision.choose(base, because);
  }
  const because = `${who}: ${shiftWords(steps)} (${baseLabel} → ${DURATION_CLASS_LABELS[shifted]})`;
  decision.rule(because, true);
  return decision.choose(shifted, because);
}

/**
 * The duration class a role implies, or the one the booker set (EVT4-08), moved one step by the
 * match type and any other shifts (MTCH7-03's stipulations; at most one class in all). The main event is always long (D-10), so booking it shorter and a downward shift are
 * both ignored. A talking segment (no match type) is never shifted. The shift never goes past short
 * or long.
 */
export function durationClassOf(
  inputs: DurationClassInputs,
  deps: SlotDeps,
): Traced<DurationClass> {
  const { role, matchType } = inputs;
  const roleLabel = SLOT_ROLE_LABELS[role];
  const decision = startDecision<DurationClass>('Duration class', { docRef: SLOTS_DOC_REF });

  let base: DurationClass;
  if (role === 'mainEvent') {
    base = 'long';
    decision.note('D-10: the main event is always the long slot');
  } else {
    const key = DURATION_CLASS_KEYS[role];
    base = deps.tunables.get(key);
    decision.tunable(deps.tunables, key, `${roleLabel}'s duration class`);
  }
  const booked = inputs.booked ?? null;
  const chosen = bookedBase(role, base, booked);
  if (booked !== null && booked !== base) {
    decision.note(
      chosen === base
        ? `Booked ${DURATION_CLASS_LABELS[booked]}, but the main event stays long`
        : `Booked ${DURATION_CLASS_LABELS[booked]} (${roleLabel} is usually ${DURATION_CLASS_LABELS[base]})`,
    );
    base = chosen;
  }

  if (matchType === null) {
    decision.note('Talking segment: no match type to shift it');
    return decision.choose(base, `${roleLabel} → ${DURATION_CLASS_LABELS[base]}`);
  }
  const others = (inputs.shifts ?? []).filter((line) => line.steps !== 0);
  if (others.length > 0) {
    return chooseWithShifts(decision, { role, base, matchType, others });
  }
  const shift = matchType.durationShift;
  if (shift === 0) {
    decision.note(`${matchType.name} keeps the slot's class`);
    return decision.choose(base, `${roleLabel} → ${DURATION_CLASS_LABELS[base]}`);
  }
  if (role === 'mainEvent' && shift < 0) {
    decision.rule(`${matchType.name} would pull it down a step`, true);
    decision.rule('Main event stays long', true);
    return decision.choose('long', 'Main event stays long');
  }
  const baseIndex = DURATION_CLASSES.indexOf(base);
  const shifted = classAt(baseIndex + shift);
  const direction = shift > 0 ? 'pushes it up a step' : 'pulls it down a step';
  if (shifted === base) {
    const edge = shift > 0 ? 'the longest' : 'the shortest';
    const because = `${matchType.name} ${direction}, but ${DURATION_CLASS_LABELS[base]} is already ${edge}`;
    decision.rule(because, false);
    return decision.choose(base, because);
  }
  const because = `${matchType.name} ${direction} → ${DURATION_CLASS_LABELS[shifted]}`;
  decision.rule(because, true);
  return decision.choose(shifted, because);
}

/**
 * How much a role counts toward the show score: its `match.slot.weight.<role>` tunable. The main
 * event never weighs less than any other role, whatever the overrides say (D-10). A weight of 0
 * makes the role count for nothing.
 */
export function slotWeightOf(inputs: SlotWeightInputs, deps: SlotDeps): Traced<number> {
  const { role } = inputs;
  const label = SLOT_ROLE_LABELS[role];
  const calc = startCalc(`${label} weight`, 0, {
    startLabel: 'No weight',
    unit: 'multiplier',
    docRef: SLOTS_DOC_REF,
  });
  calc.add(`${label} weight`, calc.tunable(deps.tunables, WEIGHT_KEYS[role], `${label} weight`));
  if (role !== 'mainEvent') {
    return calc.done();
  }
  const heaviest = startCalc('Heaviest other slot', 0, {
    startLabel: 'No weight',
    unit: 'multiplier',
  });
  for (const other of SLOT_ROLES) {
    if (other === 'mainEvent') {
      continue;
    }
    const otherLabel = SLOT_ROLE_LABELS[other];
    heaviest.max(
      `${otherLabel} weight`,
      heaviest.tunable(deps.tunables, WEIGHT_KEYS[other], `${otherLabel} weight`),
    );
  }
  return calc.max('The main event never weighs less than another slot', heaviest.done()).done();
}
