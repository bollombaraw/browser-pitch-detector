import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PitchDetector } from '../dist/index.js'
import { SAMPLE_RATE, WINDOW_SIZE, centsOff, noise, random, tone } from './audio.js'

/** The detector as the Tuner creates it, with a frequency band if given. */
function newDetector(minFrequency, maxFrequency) {
  return new PitchDetector({
    sampleRate: SAMPLE_RATE,
    bufferSize: WINDOW_SIZE,
    minFrequency,
    maxFrequency,
  })
}

/** Feeds the same window until the median filter has seen enough frames. */
function settled(detector, samples, frames = 3) {
  let reading
  for (let frame = 0; frame < frames; frame++) reading = detector.detect(samples)
  return reading
}

test('finds the six open guitar strings', () => {
  const detector = newDetector(60, 1200)
  for (const frequency of [82.41, 110, 146.83, 196, 246.94, 329.63]) {
    const reading = settled(detector, tone(frequency))
    assert.ok(reading.frequency, `no pitch found at ${frequency} Hz`)
    const cents = centsOff(reading.frequency, frequency)
    assert.ok(
      Math.abs(cents) < 3,
      `${frequency} Hz reported as ${reading.frequency.toFixed(2)} Hz (${cents.toFixed(1)} cents off)`,
    )
    assert.ok(reading.clarity > 0.8, `clarity ${reading.clarity} at ${frequency} Hz`)
    detector.reset()
  }
})

test('finds the four ukulele strings', () => {
  const detector = newDetector(200, 600)
  for (const frequency of [392, 261.63, 329.63, 440]) {
    const reading = settled(detector, tone(frequency))
    assert.ok(reading.frequency, `no pitch found at ${frequency} Hz`)
    assert.ok(Math.abs(centsOff(reading.frequency, frequency)) < 3, `${frequency} Hz`)
    detector.reset()
  }
})

test('a strong overtone does not pull the result to a lower octave', () => {
  // The third harmonic is five times louder than the fundamental. All three
  // waves line up again after three periods, so the plain autocorrelation has
  // its tallest peak there. Taking the first strong peak avoids the error.
  const detector = newDetector()
  const reading = settled(detector, tone(220, [0.2, 0.2, 1]))
  assert.ok(
    Math.abs(centsOff(reading.frequency, 220)) < 3,
    `${reading.frequency.toFixed(2)} Hz instead of 220 Hz`,
  )
})

test('silence and noise give no pitch', () => {
  const detector = newDetector()
  const silence = detector.detect(new Float32Array(WINDOW_SIZE))
  assert.equal(silence.frequency, null)
  assert.equal(silence.clarity, 0)

  for (const seed of [1, 2, 3, 4, 5]) {
    const reading = detector.detect(noise(0.02, seed))
    assert.ok(
      reading.frequency === null || reading.clarity < 0.6,
      `noise seed ${seed} reported as a pitch`,
    )
  }
})

test('the median filter drops a single stray frame', () => {
  const detector = newDetector()
  settled(detector, tone(440))
  // One frame at the octave below is outvoted by the two frames before it.
  assert.ok(Math.abs(centsOff(detector.detect(tone(220)).frequency, 440)) < 3)
  // A second one turns the majority.
  assert.ok(Math.abs(centsOff(detector.detect(tone(220)).frequency, 220)) < 3)
})

test('reset() empties the median filter', () => {
  const detector = newDetector()
  settled(detector, tone(440))
  detector.reset()
  assert.ok(Math.abs(centsOff(detector.detect(tone(220)).frequency, 220)) < 3)
})

test('a sustained quiet note is not lost over time', () => {
  // Regression: a level gate that also learned from notes crept up until a
  // long bowed note faded out of the readings.
  const detector = newDetector(120, 3500)
  const samples = tone(440, [0.02])
  for (let frame = 0; frame < 3000; frame++) {
    assert.ok(detector.detect(samples).frequency, `lost the note at frame ${frame}`)
  }
})

test('plucked notes keep their full length in a noisy session', () => {
  // Regression: a gate that rose too fast learned each fading tail as noise
  // and then missed the start of the next note.
  const detector = newDetector(40, 1200)
  const seconds = 45
  const hop = 800
  const total = SAMPLE_RATE * seconds
  const notes = [82.41, 110, 146.83, 196, 246.94, 329.63, 82.41, 110]
  // A soft noise floor under everything, then one decaying pluck every five seconds.
  const next = random(7)
  const session = Float32Array.from({ length: total }, () => (next() * 2 - 1) * 0.004)
  notes.forEach((frequency, k) => {
    const start = SAMPLE_RATE * (2 + k * 5)
    for (let i = 0; i < SAMPLE_RATE * 5 && start + i < total; i++) {
      const time = i / SAMPLE_RATE
      const envelope = 0.4 * Math.exp(-time / 1.2)
      const pluck =
        Math.sin(2 * Math.PI * frequency * time) +
        0.5 * Math.sin(4 * Math.PI * frequency * time) +
        0.3 * Math.sin(6 * Math.PI * frequency * time)
      session[start + i] += envelope * pluck
    }
  })
  // Count how long each pluck stays readable.
  const readableSeconds = notes.map(() => 0)
  for (let start = 0; start + WINDOW_SIZE < total; start += hop) {
    const reading = detector.detect(session.subarray(start, start + WINDOW_SIZE))
    const k = Math.floor((start / SAMPLE_RATE - 2) / 5)
    if (
      reading.frequency &&
      k >= 0 &&
      k < notes.length &&
      Math.abs(centsOff(reading.frequency, notes[k])) < 50
    ) {
      readableSeconds[k] += hop / SAMPLE_RATE
    }
  }
  notes.forEach((frequency, k) => {
    assert.ok(
      readableSeconds[k] > 4.5,
      `plucked note ${frequency} Hz was readable for only ${readableSeconds[k].toFixed(1)} s`,
    )
  })
})

test('invalid options and too-short input are rejected', () => {
  assert.throws(() => new PitchDetector({ sampleRate: 0 }), RangeError)
  assert.throws(() => new PitchDetector({ sampleRate: 48000, bufferSize: 1000 }), /power of two/)
  assert.throws(
    () => new PitchDetector({ sampleRate: 48000, minFrequency: 2000, maxFrequency: 50 }),
    RangeError,
  )
  assert.throws(
    () => new PitchDetector({ sampleRate: 48000 }).detect(new Float32Array(100)),
    /got 100/,
  )
})

test('a sample rate other than 48 kHz gives the same frequency', () => {
  // 44.1 kHz is what many microphones deliver.
  const sampleRate = 44100
  const detector = new PitchDetector({ sampleRate })
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i++) samples[i] = Math.sin((2 * Math.PI * 196 * i) / sampleRate)
  assert.ok(Math.abs(centsOff(settled(detector, samples).frequency, 196)) < 3)
})

test('Tuner.start() explains when there is no microphone API', async () => {
  const { Tuner } = await import('../dist/index.js')
  await assert.rejects(new Tuner().start(), /microphone/)
})
