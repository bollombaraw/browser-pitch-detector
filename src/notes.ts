/**
 * Note names, MIDI numbers and frequencies.
 *
 * MIDI numbers give every note a unique integer: C4 is 60 and A4 is 69. Going
 * 12 semitones up (one octave) doubles the frequency, so converting between
 * the two is a matter of powers of two.
 */

/** The twelve notes of one octave, spelled with sharps. */
export const NOTE_NAMES: readonly string[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
]

const FLAT_NAMES: Readonly<Record<string, number>> = { Db: 1, Eb: 3, Gb: 6, Ab: 8, Bb: 10 }

/** Position of a note within the octave: "C" → 0, "A" → 9, "Bb" → 10. Returns null for anything else. */
function pitchClassOf(note: string): number | null {
  const sharp = NOTE_NAMES.indexOf(note)
  if (sharp >= 0) return sharp
  return FLAT_NAMES[note] ?? null
}

/** "A4" → 69, "C#3" → 49. Returns null for anything that is not a note name. */
export function noteToMidi(note: string): number | null {
  const match = /^([A-Ga-g])(#|b)?(-?\d+)$/.exec(note.trim())
  if (!match) return null
  // Only the letter may be lowercase: "b" after it is a flat, not part of the name.
  const pitchClass = pitchClassOf(match[1].toUpperCase() + (match[2] ?? ''))
  if (pitchClass === null) return null
  // MIDI counts from C, so octave n starts at Cn = 12 · (n + 1).
  return 12 * (Number(match[3]) + 1) + pitchClass
}

/** 69 → "A4". */
export function midiToNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1
  return NOTE_NAMES[((midi % 12) + 12) % 12] + octave
}

/** Frequency in Hz of a MIDI note. `a4` is the frequency of A4 (440 Hz by default). */
export function midiToFrequency(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12)
}

/** MIDI number of a frequency, not rounded: 440 → 69, 466.16 → 70. */
export function frequencyToMidi(frequency: number, a4 = 440): number {
  if (!Number.isFinite(frequency) || frequency <= 0) {
    throw new RangeError(`frequency must be a positive, finite number, got ${frequency}`)
  }
  return 69 + 12 * Math.log2(frequency / a4)
}

/**
 * Distance in cents between two frequencies. A cent is one hundredth of a
 * semitone. The result is negative when `frequency` is lower than `target`.
 */
export function centsBetween(frequency: number, target: number): number {
  return 1200 * Math.log2(frequency / target)
}

export interface NoteReading {
  /** Name of the nearest note, e.g. "A2". */
  note: string
  /** MIDI number of the nearest note. */
  midi: number
  /** Exact frequency of the nearest note. */
  targetFrequency: number
  /** How far the measured frequency is above the note, in cents (−50 to +50). Negative means flat. */
  cents: number
}

/** The equal-tempered note closest to a frequency, and the distance to it. */
export function closestNote(frequency: number, a4 = 440): NoteReading {
  const midi = Math.round(frequencyToMidi(frequency, a4))
  const targetFrequency = midiToFrequency(midi, a4)
  return {
    note: midiToNote(midi),
    midi,
    targetFrequency,
    cents: centsBetween(frequency, targetFrequency),
  }
}
