/**
 * Note effect: what a match's production notes do to its work rate or its crowd (MTCH7-04).
 *
 * ```
 * s = match.notes.effectScale; per note, in segment order:
 * work rate:  value = value × (1 + (factor − 1) × s) + add × s
 *             then, if blendTowardCrowd > 0:
 *             value += (max(crowdBefore, value) − value) × min(1, blendTowardCrowd × s)
 * crowd:      value += add × s × pyroShare
 *             pyroShare = pyroCapped ? min(1, pyroLevel / match.notes.effectsFullPyro) : 1
 * both:       value −= longSlotPenalty × s, in a long slot only
 * ```
 *
 * `add`, `factor` and the rest come from the note's catalog entry for the target. Nothing is clamped
 * here: the work rate and crowd stages keep their own finish after every modifier.
 *
 * Design: docs/design/match-options.md.
 */

import { inputOf, startCalc, type Calc, type Traced } from '../../../core/trace';
import type { EngineTunables } from '../../tunables';
import type { DurationClass } from '../slots';

export const NOTE_EFFECT_DOC_REF = 'match-options.md#note-effect';

export const NOTE_EFFECT_LABEL = 'Production notes';
export const NOTE_BLEND_LABEL = "Chaotic: the crowd's energy carries the match";
export const NOTE_LONG_SLOT_LABEL = 'Chaos is hard to sustain in a long slot';
export const NO_PYRO_NOTE = 'No pyro budget: effects add nothing';

/** The line one note's effect is recorded as. */
export function productionNoteLabel(noteName: string): string {
  return `Production note: ${noteName}`;
}

/** The line left on a pyro-capped note when the promotion has some pyro budget. */
export function pyroCapNote(pyroLevel: number, fullPyro: number): string {
  return `Special effects capped by pyro ${String(pyroLevel)}/${String(fullPyro)}`;
}

/** Which part of the rating the notes move. */
export type NoteEffectTarget = 'workRate' | 'crowd';

export interface NoteEffectNote {
  readonly name: string;
  /** The note's whole-step effect on the target. */
  readonly add: number;
  /** The note's work rate factor; not read for the crowd. */
  readonly factor: number;
  /** 0..1; read for the work rate only. */
  readonly blendTowardCrowd: number;
  readonly longSlotPenalty: number;
  /** Read for the crowd only. */
  readonly pyroCapped: boolean;
}

export interface NoteEffectInputs {
  readonly target: NoteEffectTarget;
  /** The stage value before any note. */
  readonly before: number;
  /** The crowd score a chaotic match is pulled toward. */
  readonly crowdBefore: number;
  readonly durationClass: DurationClass;
  /** The promotion's pyro production level, 0..10. */
  readonly pyroLevel: number;
  /** In segment order. */
  readonly notes: readonly NoteEffectNote[];
}

/** `amount × match.notes.effectScale`, as its own small calculation. */
function scaled(label: string, amount: number, tunables: EngineTunables): Traced<number> {
  const calc = startCalc(label, amount, { unit: 'points', startLabel: label });
  calc.multiply(
    'Note effect scale',
    calc.tunable(tunables, 'match.notes.effectScale', 'Note effect scale'),
  );
  return calc.done();
}

/** `1 + (factor − 1) × s`: the scale moves the factor toward or away from neutral. */
function scaledFactor(factor: number, tunables: EngineTunables): Traced<number> {
  const calc = startCalc('Work rate factor', factor, { startLabel: 'Note work rate factor' });
  calc.subtract('Neutral factor', 1);
  calc.multiply(
    'Note effect scale',
    calc.tunable(tunables, 'match.notes.effectScale', 'Note effect scale'),
  );
  return calc.add('Neutral factor', 1).done();
}

function applyWorkRate(
  calc: Calc,
  note: NoteEffectNote,
  crowdBefore: number,
  tunables: EngineTunables,
): void {
  const label = productionNoteLabel(note.name);
  if (note.factor !== 1) {
    calc.multiply(label, scaledFactor(note.factor, tunables));
  }
  // A note that changes nothing here still gets its line.
  if (note.add !== 0 || note.factor === 1) {
    calc.add(label, scaled(label, note.add, tunables));
  }
  if (note.blendTowardCrowd > 0) {
    // Capped at 1, so a large scale never pulls the work rate past the crowd.
    const strength = startCalc('Blend strength', note.blendTowardCrowd, {
      startLabel: 'Blend toward the crowd',
    });
    strength.multiply(
      'Note effect scale',
      strength.tunable(tunables, 'match.notes.effectScale', 'Note effect scale'),
    );
    strength.min('No further than the crowd', 1);
    const gap = startCalc('Pull toward the crowd', inputOf('Crowd before notes', crowdBefore), {
      unit: 'points',
    })
      .max('No lower than the work rate', calc.current)
      .subtract('Work rate so far', calc.current)
      .multiply('Blend strength', strength.done());
    calc.add(NOTE_BLEND_LABEL, gap.done());
  }
}

function applyCrowd(
  calc: Calc,
  note: NoteEffectNote,
  pyroLevel: number,
  tunables: EngineTunables,
): void {
  const label = productionNoteLabel(note.name);
  const points = scaled(label, note.add, tunables);
  if (!note.pyroCapped) {
    calc.add(label, points);
    return;
  }
  const fullPyro = tunables.get('match.notes.effectsFullPyro');
  const share = startCalc('Pyro share', pyroLevel, { startLabel: 'Pyro production level' });
  share.divide(
    'Level for full effects',
    share.tunable(tunables, 'match.notes.effectsFullPyro', 'Level for full effects'),
  );
  const capped = startCalc(label, points, { unit: 'points' })
    .multiply('Pyro share', share.min('No more than full strength', 1).done())
    .done();
  calc.note(pyroLevel === 0 ? NO_PYRO_NOTE : pyroCapNote(pyroLevel, fullPyro));
  calc.add(label, capped);
}

/** The stage value of `target` after every note. */
export function noteEffect(
  inputs: NoteEffectInputs,
  deps: { tunables: EngineTunables },
): Traced<number> {
  const startLabel = inputs.target === 'workRate' ? 'Work rate before notes' : 'Crowd before notes';
  const calc = startCalc(NOTE_EFFECT_LABEL, inputs.before, {
    unit: 'points',
    docRef: NOTE_EFFECT_DOC_REF,
    startLabel,
  });
  for (const note of inputs.notes) {
    if (inputs.target === 'workRate') {
      applyWorkRate(calc, note, inputs.crowdBefore, deps.tunables);
    } else {
      applyCrowd(calc, note, inputs.pyroLevel, deps.tunables);
    }
    if (inputs.durationClass === 'long' && note.longSlotPenalty > 0) {
      calc.subtract(
        NOTE_LONG_SLOT_LABEL,
        scaled(NOTE_LONG_SLOT_LABEL, note.longSlotPenalty, deps.tunables),
      );
    }
  }
  return calc.done();
}
