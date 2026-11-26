/**
 * Tunings: the note each open string of an instrument is tuned to.
 */

import { centsBetween, midiToFrequency, noteToMidi } from './notes.js'

export interface Tuning {
  /** Stable identifier, e.g. "guitar-standard". */
  id: string
  /** Human-readable name. */
  name: string
  /**
   * Note of each open string, in string order: the string a player calls
   * "6" on a guitar comes first and "1" comes last. This is also the order
   * of a chord diagram, from left to right.
   */
  notes: readonly string[]
}

/** Six-string guitar in standard tuning: E2 A2 D3 G3 B3 E4. */
export const GUITAR_STANDARD = defineTuning('guitar-standard', 'Guitar, standard tuning', [
  'E2',
  'A2',
  'D3',
  'G3',
  'B3',
  'E4',
])

/**
 * Four-string ukulele in standard tuning: G4 C4 E4 A4. It is "re-entrant":
 * the first string listed (G4) is tuned higher than the next one (C4).
 */
export const UKULELE_STANDARD = defineTuning(
  'ukulele-standard',
  'Ukulele, standard tuning (high G)',
  ['G4', 'C4', 'E4', 'A4'],
)

/** MIDI number of an open string. Throws for anything that is not a note name. */
function midiOf(note: string, tuningId: string): number {
  const midi = noteToMidi(note)
  if (midi === null) {
    throw new RangeError(
      `Unknown note "${note}" in tuning "${tuningId}". Expected a name such as "E2" or "C#4".`,
    )
  }
  return midi
}

/** Creates a tuning. Throws a RangeError when a note name is not understood. */
export function defineTuning(id: string, name: string, notes: readonly string[]): Tuning {
  if (notes.length === 0) throw new RangeError(`Tuning "${id}" needs at least one string.`)
  for (const note of notes) midiOf(note, id)
  return { id, name, notes: [...notes] }
}

/** Target frequency of every string of a tuning. `a4` is the frequency of A4 (440 Hz by default). */
export function stringFrequencies(tuning: Tuning, a4 = 440): number[] {
  return tuning.notes.map((note) => midiToFrequency(midiOf(note, tuning.id), a4))
}

export interface StringMatch {
  /** Index of the string in tuning.notes. */
  index: number
  /** How far the frequency is from the pitch of that string, in cents. Negative means flat. */
  cents: number
}

/**
 * The string of a tuning whose pitch is closest to a frequency. When two
 * strings are equally close, the one listed first wins.
 */
export function closestString(tuning: Tuning, frequency: number, a4 = 440): StringMatch {
  const targets = stringFrequencies(tuning, a4)
  let best: StringMatch = { index: 0, cents: centsBetween(frequency, targets[0]) }
  for (let i = 1; i < targets.length; i++) {
    const cents = centsBetween(frequency, targets[i])
    if (Math.abs(cents) < Math.abs(best.cents)) best = { index: i, cents }
  }
  return best
}
