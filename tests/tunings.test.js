import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GUITAR_STANDARD,
  UKULELE_STANDARD,
  closestString,
  defineTuning,
  stringFrequencies,
} from '../dist/index.js'
import { centsOff } from './audio.js'

test('the built-in tunings', () => {
  assert.deepEqual(GUITAR_STANDARD.notes, ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'])
  assert.deepEqual(UKULELE_STANDARD.notes, ['G4', 'C4', 'E4', 'A4'])

  const [lowE, a, d, g, b, highE] = stringFrequencies(GUITAR_STANDARD)
  assert.ok(Math.abs(lowE - 82.41) < 0.01)
  assert.ok(
    Math.abs(a - 110) < 1e-9,
    'only the A strings are round numbers: A is the reference note',
  )
  assert.ok(Math.abs(d - 146.83) < 0.01)
  assert.ok(Math.abs(g - 195.998) < 0.001)
  assert.ok(Math.abs(b - 246.94) < 0.01)
  assert.ok(Math.abs(highE - 329.63) < 0.01)
  assert.deepEqual(
    stringFrequencies(UKULELE_STANDARD).map((f) => Math.round(f)),
    [392, 262, 330, 440],
  )
})

test('the A4 calibration moves every target', () => {
  const concert = stringFrequencies(GUITAR_STANDARD, 440)
  const raised = stringFrequencies(GUITAR_STANDARD, 442)
  for (let i = 0; i < concert.length; i++) {
    assert.ok(Math.abs(centsOff(raised[i], concert[i]) - 7.85) < 0.01, `string ${i}`)
  }
})

test('closestString finds the string a pitch belongs to', () => {
  assert.deepEqual(closestString(GUITAR_STANDARD, 110), { index: 1, cents: 0 })

  // A2 tuned flat by about 31 cents is still the A string.
  const flat = closestString(GUITAR_STANDARD, 108)
  assert.equal(flat.index, 1)
  assert.ok(-32 < flat.cents && flat.cents < -30)

  // 150 Hz lies between A2 (110) and D3 (146.8); in cents it is nearer to D3.
  assert.equal(closestString(GUITAR_STANDARD, 150).index, 2)
  assert.equal(closestString(GUITAR_STANDARD, 82.41).index, 0)
  assert.equal(closestString(GUITAR_STANDARD, 329.63).index, 5)

  // The ukulele lists its highest string first.
  assert.equal(closestString(UKULELE_STANDARD, 392).index, 0)
  assert.equal(closestString(UKULELE_STANDARD, 261.63).index, 1)
  assert.equal(closestString(UKULELE_STANDARD, 440).index, 3)
})

test('defineTuning builds a custom tuning and checks its notes', () => {
  const lowG = defineTuning('ukulele-low-g', 'Ukulele, low G', ['G3', 'C4', 'E4', 'A4'])
  assert.equal(lowG.id, 'ukulele-low-g')
  assert.equal(lowG.name, 'Ukulele, low G')
  assert.deepEqual(lowG.notes, ['G3', 'C4', 'E4', 'A4'])
  assert.equal(closestString(lowG, 196).index, 0)

  assert.throws(() => defineTuning('bad', 'Bad', ['E2', 'X9']), /Unknown note "X9"/)
  assert.throws(() => defineTuning('empty', 'Empty', []), /at least one string/)
})
