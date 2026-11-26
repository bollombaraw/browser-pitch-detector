/**
 * Synthetic audio for the tests: short pieces of sound with a known pitch.
 */

/** Samples per analysis window, the default of PitchDetector. */
export const SAMPLE_RATE = 48000
export const WINDOW_SIZE = 4096

/**
 * A steady tone with overtones, roughly what a plucked string sounds like.
 * `harmonics[n]` is the gain of the (n + 1)-th harmonic; the first entry is
 * the fundamental.
 */
export function tone(frequency, harmonics = [1, 0.5, 0.3]) {
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i++) {
    const time = i / SAMPLE_RATE
    samples[i] = harmonics.reduce(
      (sum, gain, n) => sum + gain * Math.sin(2 * Math.PI * (n + 1) * frequency * time + n),
      0,
    )
  }
  return samples
}

/** A tiny repeatable random number generator: the same seed gives the same sequence. */
export function random(seed) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

/** White noise between −amplitude and +amplitude. */
export function noise(amplitude, seed = 42) {
  const next = random(seed)
  const samples = new Float32Array(WINDOW_SIZE)
  for (let i = 0; i < WINDOW_SIZE; i++) samples[i] = (next() * 2 - 1) * amplitude
  return samples
}

/** Distance in cents between two frequencies. */
export function centsOff(measured, expected) {
  return 1200 * Math.log2(measured / expected)
}
