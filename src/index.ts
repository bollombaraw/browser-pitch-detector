/**
 * browser-pitch-detector
 *
 * Finds the pitch of a sound and the musical note it is closest to. The
 * PitchDetector works anywhere (it is pure arithmetic); the Tuner adds the
 * microphone on top of it in the browser.
 */

export {
  NOTE_NAMES,
  centsBetween,
  closestNote,
  frequencyToMidi,
  midiToFrequency,
  midiToNote,
  noteToMidi,
} from './notes.js'
export type { NoteReading } from './notes.js'
export { PitchDetector } from './pitchDetector.js'
export type { PitchDetectorOptions, PitchReading } from './pitchDetector.js'
export {
  closestString,
  defineTuning,
  GUITAR_STANDARD,
  stringFrequencies,
  UKULELE_STANDARD,
} from './tunings.js'
export type { StringMatch, Tuning } from './tunings.js'
export { Tuner } from './tuner.js'
export type { TunerOptions, TunerReading } from './tuner.js'
