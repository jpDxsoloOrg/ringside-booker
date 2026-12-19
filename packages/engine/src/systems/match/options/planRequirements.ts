/**
 * Plan requirement checks (MTCH7-05): whether a match's cast meets each requirement of its match
 * plan, with the measured value and the threshold in player words.
 *
 * Measured over the **competitors**, and for the gaps and `history` over pairs on **opposing
 * sides**:
 *
 * - `sizeGap`: the largest height gap or weight gap between opponents; either asked gap met is
 *   enough.
 * - `pushGap`: the largest gap in push rank (main event 4 … enhancement 0) between opponents, from
 *   each worker's active employment with the show's promotion. A worker with none (or with no push)
 *   is left out, "not on the roster".
 * - `ageGap`: the largest gap in age (`ageInYears` on the draft's date) between opponents.
 * - `heavyweights`: at least 2 competitors, every one at `minWeightKg` or more.
 * - `styles`: at least `minCount` competitors with a style in `anyOf`.
 * - `distinctStyles`: at least `minCount` different styles among the competitors.
 * - `starPower`: at least `minCount` competitors with popularity in the show's region at
 *   `minPopularity` or more.
 * - `history`: an opposing pair shares an active storyline of the promotion, holds a `rivals`
 *   bond, or met in a match on the promotion's last `recentShows` completed shows.
 * - `notePresent`: any of the listed notes is on the match.
 *
 * `factor` is 1 when met and the catalog's `missedFactor` when missed. Styles only ever add a bonus
 * (owner rule, 2026-11-12): a met style requirement's factor is its `metFactor`, and a missed one
 * counts as 1 whatever the catalog says.
 *
 * Everything read is public (height, weight, push, age, style, popularity, storylines, bonds and
 * past cards); never development or hidden vices.
 *
 * Design: docs/design/match-options.md#plan-requirements.
 */

import type { ContentKey } from '../../../core/content-key';
import { ageInYears, type GameDate } from '../../../core/date';
import type { EventInstanceId, PersonId, PromotionId, RegionId } from '../../../core/ids';
import { mapTraced, startDecision, type Traced } from '../../../core/trace';
import { notesOf } from '../../../model/catalogs';
import type { Employment } from '../../../model/entities/employment';
import { PUSH_LEVELS, type Push } from '../../../model/entities/push';
import { relationshipKey } from '../../../model/entities/relationship';
import { isMatch } from '../../../model/entities/segment';
import {
  STYLE_REQUIREMENT_KINDS,
  type PlanRequirement,
  type PlanRequirementKind,
} from '../../../model/option-catalogs/plans';
import { compareIds } from '../../../model/table';
import type { GameWorldView } from '../../../model/tables';
import type { DeepReadonly } from '../../../model/world';
import { formatNumber } from '../../world/people/labels';
import { recentCompletedShows } from './planReuse';

export const PLAN_REQUIREMENTS_DOC_REF = 'match-options.md#plan-requirements';

export const REQUIREMENT_MET_REASON = 'The cast meets it';
export const REQUIREMENT_MISSED_REASON = "The cast doesn't meet it";
export const STYLE_MISS_REASON = "The cast doesn't meet it; styles only ever add a bonus";
export const NOT_ON_ROSTER = 'not on the roster';
export const NO_HISTORY_DETAIL = 'No shared storyline, rivalry or recent meeting between opponents';

/** The highest push rank: a main eventer. */
const TOP_PUSH_RANK = 4;

/** One competitor in the match. */
export interface PlanCastMember {
  readonly personId: PersonId;
  readonly side: number;
}

/** What a requirement check reads besides the cast. */
export interface PlanRequirementContext {
  readonly read: GameWorldView;
  /** The show's promotion: push, storylines and recent shows are read for it. */
  readonly promotionId: PromotionId;
  /** The draft's date: ages and recent shows are measured on it. */
  readonly date: GameDate;
  /** The show's region: popularity is read there. */
  readonly regionId: RegionId;
  /** The production notes on the match. */
  readonly noteKeys: readonly ContentKey[];
  /** The show the match is on, or null for a lab draft; left out of "met recently". */
  readonly eventInstanceId?: EventInstanceId | null;
}

/** One checked requirement, for the checklist and for `planFit`. */
export interface PlanRequirementCheck {
  readonly kind: PlanRequirementKind;
  readonly label: string;
  readonly met: boolean;
  /** The measured value and the threshold, in player words. */
  readonly detail: string;
  /** 1 (or a style bonus) when met, `missedFactor` when missed; a missed style counts as 1. */
  readonly factor: Traced<number>;
}

interface Competitor {
  readonly personId: PersonId;
  readonly side: number;
  readonly name: string;
  readonly heightCm: number;
  readonly weightKg: number;
  readonly birthDate: GameDate;
  readonly style: string;
  readonly popularity: number;
  /** The push at the show's promotion, or null when not on its roster. */
  readonly push: Push | null;
}

interface Measured {
  readonly met: boolean;
  readonly detail: string;
}

/** The person's active employment with the promotion (lowest id when there are several). */
function employmentAt(
  read: GameWorldView,
  personId: PersonId,
  promotionId: PromotionId,
): DeepReadonly<Employment> | null {
  let found: DeepReadonly<Employment> | null = null;
  for (const employment of read.tables.employments.lookup('byPerson', personId)) {
    if (
      employment.promotionId === promotionId &&
      employment.status === 'active' &&
      (found === null || compareIds(employment.id, found.id) < 0)
    ) {
      found = employment;
    }
  }
  return found;
}

function competitorsOf(
  cast: readonly PlanCastMember[],
  context: PlanRequirementContext,
): Competitor[] {
  return cast.map((member) => {
    const person = context.read.tables.people.require(member.personId);
    const employment = employmentAt(context.read, member.personId, context.promotionId);
    return {
      personId: member.personId,
      side: member.side,
      name: employment?.ringName ?? person.defaultRingName,
      heightCm: person.heightCm,
      weightKg: person.weightKg,
      birthDate: person.birthDate,
      style: person.style,
      popularity: person.regionalPop[context.regionId] ?? 0,
      push: employment?.push ?? null,
    };
  });
}

/** Every pair of competitors on different sides, in cast order. */
function opposingPairs<T extends { readonly side: number }>(people: readonly T[]): [T, T][] {
  const pairs: [T, T][] = [];
  people.forEach((left, index) => {
    for (const right of people.slice(index + 1)) {
      if (left.side !== right.side) {
        pairs.push([left, right]);
      }
    }
  });
  return pairs;
}

/** The largest gap of `measure` across opposing pairs; 0 without one. */
function largestGap<T extends { readonly side: number }>(
  people: readonly T[],
  measure: (person: T) => number,
): number {
  let gap = 0;
  for (const [left, right] of opposingPairs(people)) {
    gap = Math.max(gap, Math.abs(measure(left) - measure(right)));
  }
  return gap;
}

function plural(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

/** Push rank: main event 4 … enhancement 0; null for no push. */
export function planPushRank(push: Push): number | null {
  return push === 'none' ? null : TOP_PUSH_RANK - PUSH_LEVELS.indexOf(push);
}

function measureSizeGap(
  req: Extract<PlanRequirement, { kind: 'sizeGap' }>,
  people: readonly Competitor[],
): Measured {
  const heightGap = largestGap(people, (person) => person.heightCm);
  const weightGap = largestGap(people, (person) => person.weightKg);
  const parts: string[] = [];
  let met = false;
  if (req.minHeightGapCm > 0) {
    parts.push(
      `height gap ${formatNumber(heightGap)} cm (needs ${formatNumber(req.minHeightGapCm)})`,
    );
    met ||= heightGap >= req.minHeightGapCm;
  }
  if (req.minWeightGapKg > 0) {
    parts.push(
      `weight gap ${formatNumber(weightGap)} kg (needs ${formatNumber(req.minWeightGapKg)})`,
    );
    met ||= weightGap >= req.minWeightGapKg;
  }
  const detail = parts.join(' or ');
  return { met, detail: detail.charAt(0).toUpperCase() + detail.slice(1) };
}

function measurePushGap(
  req: Extract<PlanRequirement, { kind: 'pushGap' }>,
  people: readonly Competitor[],
): Measured {
  const ranked: (Competitor & { readonly rank: number })[] = [];
  const leftOut: string[] = [];
  for (const person of people) {
    const rank = person.push === null ? null : planPushRank(person.push);
    if (rank === null) {
      leftOut.push(person.name);
    } else {
      ranked.push({ ...person, rank });
    }
  }
  const gap = largestGap(ranked, (person) => person.rank);
  const measured = `Push gap ${plural(gap, 'step', 'steps')} (needs ${formatNumber(req.minSteps)})`;
  const detail =
    leftOut.length === 0
      ? measured
      : `${measured}; left out, ${NOT_ON_ROSTER}: ${leftOut.join(', ')}`;
  return { met: gap >= req.minSteps, detail };
}

function measureAgeGap(
  req: Extract<PlanRequirement, { kind: 'ageGap' }>,
  people: readonly Competitor[],
  date: GameDate,
): Measured {
  const gap = largestGap(people, (person) => ageInYears(person.birthDate, date));
  return {
    met: gap >= req.minYears,
    detail: `Age gap ${plural(gap, 'year', 'years')} (needs ${formatNumber(req.minYears)})`,
  };
}

function measureHeavyweights(
  req: Extract<PlanRequirement, { kind: 'heavyweights' }>,
  people: readonly Competitor[],
): Measured {
  const needs = `(needs at least 2, each ${formatNumber(req.minWeightKg)} kg or more)`;
  if (people.length === 0) {
    return { met: false, detail: `No competitors ${needs}` };
  }
  const lightest = Math.min(...people.map((person) => person.weightKg));
  return {
    met: people.length >= 2 && lightest >= req.minWeightKg,
    detail: `${plural(people.length, 'competitor', 'competitors')}, the lightest ${formatNumber(lightest)} kg ${needs}`,
  };
}

function measureStyles(
  req: Extract<PlanRequirement, { kind: 'styles' }>,
  people: readonly Competitor[],
): Measured {
  const anyOf: readonly string[] = req.anyOf;
  const count = people.filter((person) => anyOf.includes(person.style)).length;
  return {
    met: count >= req.minCount,
    detail: `${plural(count, 'competitor', 'competitors')} with a suiting style (needs ${formatNumber(req.minCount)})`,
  };
}

function measureDistinctStyles(
  req: Extract<PlanRequirement, { kind: 'distinctStyles' }>,
  people: readonly Competitor[],
): Measured {
  const count = new Set(people.map((person) => person.style)).size;
  return {
    met: count >= req.minCount,
    detail: `${plural(count, 'different style', 'different styles')} (needs ${formatNumber(req.minCount)})`,
  };
}

function measureStarPower(
  req: Extract<PlanRequirement, { kind: 'starPower' }>,
  people: readonly Competitor[],
): Measured {
  const count = people.filter((person) => person.popularity >= req.minPopularity).length;
  return {
    met: count >= req.minCount,
    detail: `${plural(count, 'competitor', 'competitors')} with popularity ${formatNumber(req.minPopularity)} or more here (needs ${formatNumber(req.minCount)})`,
  };
}

function shareStoryline(context: PlanRequirementContext, left: PersonId, right: PersonId): boolean {
  return context.read.tables.storylines
    .lookup('byMember', left)
    .some(
      (storyline) =>
        storyline.status === 'active' &&
        storyline.promotionId === context.promotionId &&
        storyline.members.some((member) => member.personId === right),
    );
}

function areRivals(context: PlanRequirementContext, left: PersonId, right: PersonId): boolean {
  return context.read.tables.relationships
    .lookup('byPair', relationshipKey(left, right))
    .some((relationship) => relationship.bonds.includes('rivals'));
}

/** True when the two faced each other as competitors in a match on one of `showIds`. */
function metOn(
  context: PlanRequirementContext,
  showIds: ReadonlySet<EventInstanceId>,
  left: PersonId,
  right: PersonId,
): boolean {
  const { participants, segments } = context.read.tables;
  for (const entry of participants.lookup('byPerson', left)) {
    if (entry.role !== 'competitor') continue;
    const segment = segments.get(entry.segmentId);
    if (segment === undefined || !isMatch(segment) || !showIds.has(segment.eventInstanceId)) {
      continue;
    }
    const faced = participants
      .lookup('bySegmentPerson', `${entry.segmentId}|${right}`)
      .some((other) => other.role === 'competitor' && other.side !== entry.side);
    if (faced) return true;
  }
  return false;
}

function measureHistory(
  req: Extract<PlanRequirement, { kind: 'history' }>,
  people: readonly Competitor[],
  context: PlanRequirementContext,
): Measured {
  const pairs = opposingPairs(people);
  for (const [left, right] of pairs) {
    if (shareStoryline(context, left.personId, right.personId)) {
      return { met: true, detail: `${left.name} and ${right.name} share a storyline` };
    }
  }
  for (const [left, right] of pairs) {
    if (areRivals(context, left.personId, right.personId)) {
      return { met: true, detail: `${left.name} and ${right.name} are rivals` };
    }
  }
  const lastShows = plural(req.recentShows, 'show', 'shows');
  const showIds = new Set(
    recentCompletedShows(
      context.read,
      context.promotionId,
      context.date,
      req.recentShows,
      context.eventInstanceId ?? null,
    ).map((show) => show.id),
  );
  if (showIds.size > 0) {
    for (const [left, right] of pairs) {
      if (metOn(context, showIds, left.personId, right.personId)) {
        return {
          met: true,
          detail: `${left.name} and ${right.name} met in the last ${lastShows}`,
        };
      }
    }
  }
  return { met: false, detail: `${NO_HISTORY_DETAIL} (last ${lastShows})` };
}

function measureNotePresent(
  req: Extract<PlanRequirement, { kind: 'notePresent' }>,
  context: PlanRequirementContext,
): Measured {
  const names = new Map(notesOf(context.read).map((note) => [note.key, note.name]));
  const nameOf = (key: ContentKey): string => names.get(key) ?? key;
  const wanted: readonly ContentKey[] = req.noteKeys;
  const found = wanted.find((key) => context.noteKeys.includes(key));
  if (found !== undefined) {
    return { met: true, detail: `${nameOf(found)} is on the match` };
  }
  return {
    met: false,
    detail: `None of these notes is on the match: ${wanted.map(nameOf).join(', ')}`,
  };
}

function measure(
  req: PlanRequirement,
  people: readonly Competitor[],
  context: PlanRequirementContext,
): Measured {
  switch (req.kind) {
    case 'sizeGap':
      return measureSizeGap(req, people);
    case 'pushGap':
      return measurePushGap(req, people);
    case 'ageGap':
      return measureAgeGap(req, people, context.date);
    case 'heavyweights':
      return measureHeavyweights(req, people);
    case 'styles':
      return measureStyles(req, people);
    case 'distinctStyles':
      return measureDistinctStyles(req, people);
    case 'starPower':
      return measureStarPower(req, people);
    case 'history':
      return measureHistory(req, people, context);
    case 'notePresent':
      return measureNotePresent(req, context);
  }
}

/** True for the requirement kinds about ring styles, which never penalise a miss. */
export function isStyleRequirement(kind: PlanRequirementKind): boolean {
  return (STYLE_REQUIREMENT_KINDS as readonly string[]).includes(kind);
}

/**
 * Checks one plan requirement against the match's competitors (`cast`, competitors only). The
 * result's `factor` traces the met/missed decision with the measured value as its rule.
 */
export function checkRequirement(
  req: PlanRequirement,
  cast: readonly PlanCastMember[],
  context: PlanRequirementContext,
): PlanRequirementCheck {
  const { met, detail } = measure(req, competitorsOf(cast, context), context);
  const style = isStyleRequirement(req.kind);
  const decision = startDecision<'met' | 'missed'>(req.label, {
    docRef: PLAN_REQUIREMENTS_DOC_REF,
  }).rule(detail, met);
  const chosen = met
    ? decision.choose('met', REQUIREMENT_MET_REASON)
    : decision.choose('missed', style ? STYLE_MISS_REASON : REQUIREMENT_MISSED_REASON);
  const metFactor = req.kind === 'styles' || req.kind === 'distinctStyles' ? req.metFactor : 1;
  const missedFactor = style ? 1 : req.missedFactor;
  const factor = mapTraced(chosen, `${req.label}: factor`, (outcome) =>
    outcome === 'met' ? metFactor : missedFactor,
  );
  return { kind: req.kind, label: req.label, met, detail, factor };
}
