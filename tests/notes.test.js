import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  NOTE_NAMES,
  centsBetween,
  closestNote,
  frequencyToMidi,
  midiToFrequency,
  midiToNote,
  noteToMidi,
} from '../dist/index.js'

test('note names and MIDI numbers convert both ways', () => {
  assert.equal(NOTE_NAMES.length, 12)
  assert.equal(noteToMidi('C4'), 60)
  assert.equal(noteToMidi('A4'), 69)
  assert.equal(noteToMidi('C#3'), 49)
  assert.equal(noteToMidi('Bb2'), 46)
  assert.equal(noteToMidi(' e2 '), 40)
  assert.equal(noteToMidi('bb2'), 46, 'lowercase names are accepted')
  assert.equal(midiToNote(69), 'A4')
  assert.equal(midiToNote(40), 'E2')
  for (let midi = 21; midi <= 108; midi++) {
    assert.equal(noteToMidi(midiToNote(midi)), midi, `roundtrip of MIDI ${midi}`)
  }
  assert.equal(noteToMidi('H4'), null)
  assert.equal(noteToMidi('C#'), null)
  assert.equal(noteToMidi(''), null)
})

test('frequencies follow the equal-tempered scale', () => {
  assert.equal(midiToFrequency(69), 440)
  assert.ok(Math.abs(midiToFrequency(60) - 261.6256) < 0.001)
  assert.ok(Math.abs(midiToFrequency(81) - 880) < 1e-9, 'one octave up is twice the frequency')
  assert.equal(frequencyToMidi(440), 69)
  assert.ok(Math.abs(frequencyToMidi(466.1638) - 70) < 1e-5, '466.16 Hz is A♯4')
  assert.ok(Math.abs(centsBetween(880, 440) - 1200) < 1e-9, 'an octave is 1200 cents')
  assert.ok(Math.abs(centsBetween(440 * 2 ** (5 / 1200), 440) - 5) < 1e-9, 'five cents sharp')
  assert.ok(centsBetween(100, 110) < 0, 'negative when flat')
})

test('closestNote names the nearest note and the distance to it', () => {
  const inTune = closestNote(110)
  assert.equal(inTune.note, 'A2')
  assert.equal(inTune.midi, 45)
  assert.ok(Math.abs(inTune.cents) < 1e-9)
  assert.ok(Math.abs(inTune.targetFrequency - 110) < 1e-9)

  // 443 Hz is A4 tuned about 11.7 cents sharp.
  const sharp = closestNote(443)
  assert.equal(sharp.note, 'A4')
  assert.ok(Math.abs(sharp.cents - 11.72) < 0.05)

  // The same 442 Hz is an exact A4 when A4 is calibrated to 442 Hz.
  const calibrated = closestNote(442, 442)
  assert.equal(calibrated.note, 'A4')
  assert.ok(Math.abs(calibrated.cents) < 1e-9)
})

test('a value that is not a positive frequency is rejected', () => {
  for (const value of [0, -20, NaN, Infinity]) {
    assert.throws(() => frequencyToMidi(value), RangeError)
  }
})
