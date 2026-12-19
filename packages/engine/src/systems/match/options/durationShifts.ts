/**
 * Duration shift from stipulations (MTCH7-03, D-10): an endurance or best-of-three-falls match runs
 * one class longer, a quickfire one one class shorter. This turns a match's stipulations into the
 * `shifts` that MTCH1's `durationClassOf` counts alongside the match type's own shift; nobody ever
 * enters minutes.
 *
 * Design: docs/design/match-options.md#duration-shift.
 */

import type { ContentKey } from '../../../core/content-key';
import { stipulationOf, type CatalogReader } from '../../../model/catalogs';
import type { Segment } from '../../../model/entities/segment';
import type { StipulationEntry } from '../../../model/option-catalogs/stipulations';
import type { DeepReadonly } from '../../../model/world';
import type { DurationShiftLine } from '../slots';

/** One shift line per stipulation, in the segment's order, labelled with its name. */
export function durationShiftsOf(
  stipulations: readonly Pick<StipulationEntry, 'name' | 'durationShift'>[],
): DurationShiftLine[] {
  return stipulations.map((entry) => ({ label: entry.name, steps: entry.durationShift }));
}

/** The shifts of the stipulations `keys` name. A key the catalog does not have is skipped. */
export function stipulationDurationShifts(
  read: CatalogReader,
  keys: readonly ContentKey[] | undefined,
): DurationShiftLine[] {
  if (keys === undefined || keys.length === 0) {
    return [];
  }
  return durationShiftsOf(
    keys.flatMap((key) => {
      const entry = stipulationOf(read, key);
      return entry === undefined ? [] : [entry];
    }),
  );
}

/** The shifts a stored segment's stipulations bring; none for a talking segment. */
export function segmentDurationShifts(
  read: CatalogReader,
  segment: DeepReadonly<Segment> | undefined,
): DurationShiftLine[] {
  return segment?.kind === 'match'
    ? stipulationDurationShifts(read, segment.match.stipulationKeys)
    : [];
}
