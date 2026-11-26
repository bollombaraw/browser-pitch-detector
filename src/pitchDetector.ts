/**
 * Pitch detector: finds the fundamental frequency of a short piece of audio.
 *
 * The algorithm is the McLeod Pitch Method (MPM). It compares the signal with
 * shifted copies of itself (autocorrelation), normalised so that a value of 1
 * means "repeats perfectly after this delay". These values form the NSDF
 * curve, whose peaks are the candidate periods. Instead of taking the tallest
 * peak, MPM takes the *first* peak that is nearly as tall as the tallest one.
 *
 * That choice is what makes the method robust. For a note rich in overtones
 * the tallest peak often sits at twice the period (the "octave below" error),
 * while the first strong peak is the true period. It also keeps the reading
 * steady while a plucked string decays.
 *
 * Reference: P. McLeod and G. Wyvill, "A Smarter Way to Find Pitch" (ICGIP 2005),
 * https://doi.org/10.1109/CGIV.2005.33
 */

import { Fft } from './fft.js'

export interface PitchReading {
  /** Fundamental frequency in Hz, or null when no pitched sound was found. */
  frequency: number | null
  /**
   * 0 to 1: how periodic the sound is at the detected period. Notes usually
   * score above 0.8; a value around 0.5 is more likely noise.
   */
  clarity: number
  /** Root-mean-square amplitude of the analysed samples, for a level meter. */
  rms: number
}

export interface PitchDetectorOptions {
  /** Sample rate of the audio that will be analysed, in Hz. */
  sampleRate: number
  /**
   * Number of samples in one analysis window. Must be a power of two.
   * 4096 samples are about 85 ms at 48 kHz: long enough to hold several
   * periods of a low guitar string. Default: 4096.
   */
  bufferSize?: number
  /** Lowest frequency that can be detected, in Hz. Default: 50. */
  minFrequency?: number
  /** Highest frequency that can be detected, in Hz. Default: 2000. */
  maxFrequency?: number
  /**
   * A candidate period is accepted when its NSDF value is at least this
   * fraction of the strongest candidate's value. Default: 0.9.
   */
  clarityThreshold?: number
  /** Readings whose clarity is below this are reported as "no pitch". Default: 0.5. */
  minClarity?: number
  /**
   * Smallest RMS amplitude that is analysed at all. The gate rises by itself
   * in noisy surroundings, see noPitch(). Default: 0.0012.
   */
  minRms?: number
}

/** One candidate period: a delay in samples and how periodic the signal is at that delay. */
interface Peak {
  lag: number
  value: number
}

export class PitchDetector {
  readonly sampleRate: number
  readonly bufferSize: number
  private readonly minFrequency: number
  private readonly maxFrequency: number
  private readonly clarityThreshold: number
  private readonly minClarity: number
  private readonly minRms: number

  /** Work buffers for the FFT and its result curve. */
  private readonly fft: Fft
  private readonly real: Float64Array
  private readonly imag: Float64Array
  private readonly nsdf: Float32Array

  /** The last few frequencies, used to drop single glitch frames. */
  private history: number[] = []
  /** Learned level of the background noise. */
  private noiseFloor = 0

  constructor(options: PitchDetectorOptions) {
    const bufferSize = options.bufferSize ?? 4096
    const minFrequency = options.minFrequency ?? 50
    const maxFrequency = options.maxFrequency ?? 2000

    if (!(options.sampleRate > 0)) throw new RangeError('sampleRate must be a positive number')
    if (bufferSize < 16 || (bufferSize & (bufferSize - 1)) !== 0) {
      throw new RangeError(`bufferSize must be a power of two, got ${bufferSize}`)
    }
    if (!(0 < minFrequency && minFrequency < maxFrequency)) {
      throw new RangeError(
        `expected 0 < minFrequency < maxFrequency, got ${minFrequency} and ${maxFrequency}`,
      )
    }

    this.sampleRate = options.sampleRate
    this.bufferSize = bufferSize
    this.minFrequency = minFrequency
    this.maxFrequency = maxFrequency
    this.clarityThreshold = options.clarityThreshold ?? 0.9
    this.minClarity = options.minClarity ?? 0.5
    this.minRms = options.minRms ?? 0.0012

    // The FFT works on a buffer twice as long, the second half stays empty (see computeNsdf).
    this.fft = new Fft(2 * bufferSize)
    this.real = new Float64Array(2 * bufferSize)
    this.imag = new Float64Array(2 * bufferSize)
    this.nsdf = new Float32Array(bufferSize)
  }

  /**
   * Analyses one window of samples and returns the pitch found in it.
   * Call it repeatedly with consecutive windows of microphone audio.
   */
  detect(samples: Float32Array): PitchReading {
    const n = this.bufferSize
    if (samples.length < n) {
      throw new RangeError(`detect() needs ${n} samples, got ${samples.length}`)
    }

    // 1. Level gate: ignore what is quieter than the background noise.
    let sum = 0
    for (let i = 0; i < n; i++) sum += samples[i] * samples[i]
    const rms = Math.sqrt(sum / n)
    if (rms < Math.max(this.minRms, this.noiseFloor * 2.5)) return this.noPitch(rms)

    // A lag is a delay in samples; lag and frequency are linked by
    // frequency = sampleRate / lag, so the frequency range gives a lag range.
    const minLag = Math.max(1, Math.floor(this.sampleRate / this.maxFrequency))
    const maxLag = Math.min(n - 1, Math.floor(this.sampleRate / this.minFrequency))

    // 2. Measure the self-similarity of the signal at every lag.
    this.computeNsdf(samples, n, maxLag)

    // 3. Take the candidate periods and choose the first strong one.
    const peaks = this.findPeaks(minLag, maxLag)
    if (peaks.length === 0) return this.noPitch(rms)

    let strongest = 0
    for (const peak of peaks) strongest = Math.max(strongest, peak.value)
    const chosen = peaks.find((peak) => peak.value >= this.clarityThreshold * strongest) ?? peaks[0]
    if (chosen.value < this.minClarity) return this.noPitch(rms)

    const frequency = this.sampleRate / chosen.lag
    if (frequency < this.minFrequency || frequency > this.maxFrequency) return this.noPitch(rms)

    return {
      frequency: this.medianOfLast(frequency),
      clarity: Math.min(1, chosen.value),
      rms,
    }
  }

  /** Forgets the recent frequencies and the learned noise level, e.g. when the instrument changes. */
  reset(): void {
    this.history = []
    this.noiseFloor = 0
  }

  /**
   * Fills this.nsdf with the Normalised Square Difference Function for lags 0 … maxLag:
   *
   *   nsdf[lag] = 2 · Σ x[i] · x[i + lag] / Σ (x[i]² + x[i + lag]²)
   *
   * The numerator is the autocorrelation of the signal. Dividing by the energy
   * of the two overlapping parts makes the result independent of loudness and
   * keeps it between −1 and 1.
   */
  private computeNsdf(samples: Float32Array, n: number, maxLag: number): void {
    const { real, imag, fft } = this

    // Autocorrelation through the FFT (the Wiener–Khinchin theorem):
    //   autocorrelation = inverse FFT of |FFT(x)|²
    // The samples sit in the first half of a buffer twice their length, the
    // rest stays zero. That way the FFT's inherent wrap-around (end of the
    // signal meets its beginning) can only hit zeros.
    real.fill(0)
    imag.fill(0)
    for (let i = 0; i < n; i++) real[i] = samples[i]
    fft.forward(real, imag)
    for (let i = 0; i < fft.size; i++) {
      real[i] = real[i] * real[i] + imag[i] * imag[i]
      imag[i] = 0
    }
    fft.inverse(real, imag)

    // The denominator is the energy Σ (x[i]² + x[i + lag]²). For lag 0 it is
    // twice the signal energy. With every step, one sample leaves the overlap
    // at each end, so the value is updated rather than recomputed.
    let energy = 0
    for (let i = 0; i < n; i++) energy += 2 * samples[i] * samples[i]
    for (let lag = 0; lag <= maxLag; lag++) {
      if (lag > 0) {
        energy -= samples[lag - 1] * samples[lag - 1] + samples[n - lag] * samples[n - lag]
      }
      this.nsdf[lag] = energy > 1e-12 ? (2 * real[lag]) / energy : 0
    }
  }

  /**
   * Finds the key maxima of the NSDF: the highest point of every hump between
   * two upward zero crossings. Each hump is one candidate period.
   */
  private findPeaks(minLag: number, maxLag: number): Peak[] {
    const nsdf = this.nsdf
    const peaks: Peak[] = []

    // Skip the main lobe around lag 0: a signal always matches itself, so
    // this lobe says nothing about the pitch. It ends at the first zero crossing.
    let pos = 1
    while (pos < maxLag && nsdf[pos] > 0) pos++
    while (pos < maxLag && nsdf[pos] <= 0) pos++

    // Walk over the remaining humps and remember the highest local maximum of each.
    let bestPos = 0
    while (pos < maxLag) {
      if (nsdf[pos] > nsdf[pos - 1] && nsdf[pos] >= nsdf[pos + 1]) {
        if (bestPos === 0 || nsdf[pos] > nsdf[bestPos]) bestPos = pos
      }
      pos++
      if (pos < maxLag && nsdf[pos] <= 0) {
        // The hump ended at a zero crossing.
        if (bestPos > 0) {
          this.pushPeak(peaks, bestPos, minLag)
          bestPos = 0
        }
        while (pos < maxLag && nsdf[pos] <= 0) pos++
      }
    }
    if (bestPos > 0) this.pushPeak(peaks, bestPos, minLag)
    return peaks
  }

  /**
   * Adds the peak at nsdf[pos] to the list. Its position is refined by
   * fitting a parabola through the peak and its two neighbours, which gives a
   * resolution far below one sample.
   */
  private pushPeak(peaks: Peak[], pos: number, minLag: number): void {
    const a = this.nsdf[pos - 1]
    const b = this.nsdf[pos]
    const c = this.nsdf[pos + 1]
    // With x = 0 at the peak, the parabola is b + ½(a − c)·x + ½(a − 2b + c)·x²
    // and has its vertex at x = ½(a − c) / (a − 2b + c).
    const curvature = a - 2 * b + c
    const shift = Math.abs(curvature) > 1e-9 ? (0.5 * (a - c)) / curvature : 0
    const lag = pos + shift
    if (lag < minLag) return
    peaks.push({ lag, value: Math.min(1, b - 0.25 * (a - c) * shift) })
  }

  /**
   * Reports "no pitch" and lets the level gate learn from the frame.
   *
   * Only silent frames teach the gate. A sustained note is not noise, and a
   * gate that learned from it would rise until it swallowed the note. The
   * rates are deliberately slow for the same reason: the fading tail of a
   * plucked note is quiet, but it is not noise either.
   */
  private noPitch(rms: number): PitchReading {
    this.noiseFloor =
      rms < this.noiseFloor
        ? this.noiseFloor * 0.995 + rms * 0.005
        : Math.min(this.noiseFloor * 1.0005 + 1e-7, rms)
    this.history = []
    return { frequency: null, clarity: 0, rms }
  }

  /**
   * Returns the median of the current and the two previous frequencies, so a
   * single frame with a stray value never reaches the output.
   */
  private medianOfLast(frequency: number): number {
    this.history.push(frequency)
    if (this.history.length > 3) this.history.shift()
    if (this.history.length < 3) return frequency
    const [a, b, c] = this.history
    return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))
  }
}
