/**
 * A small radix-2 Fast Fourier Transform (FFT).
 *
 * The FFT computes a Discrete Fourier Transform in O(n log n) instead of
 * O(n²). The pitch detector uses it to turn the autocorrelation of the sound
 * (an O(n²) sum) into two FFTs.
 *
 * This is the standard Cooley–Tukey algorithm. It is included here so that the
 * package has no dependencies.
 */

/** An FFT for one fixed size, which must be a power of two. */
export class Fft {
  readonly size: number

  /** cos and sin tables for the "twiddle factors", indexed by frequency. */
  private readonly cos: Float64Array
  private readonly sin: Float64Array

  /** Bit-reversal permutation of the indices 0 … size − 1 (see transform()). */
  private readonly reversed: Uint32Array

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) {
      throw new RangeError(`FFT size must be a power of two, got ${size}`)
    }
    this.size = size

    this.cos = new Float64Array(size / 2)
    this.sin = new Float64Array(size / 2)
    for (let i = 0; i < size / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size)
      this.sin[i] = Math.sin((2 * Math.PI * i) / size)
    }

    this.reversed = new Uint32Array(size)
    const bits = Math.log2(size)
    for (let i = 0; i < size; i++) {
      // reversed[i] is the index i with its binary digits in reverse order:
      // for size 8, 1 (001) becomes 4 (100).
      let r = 0
      for (let bit = 0; bit < bits; bit++) r |= ((i >> bit) & 1) << (bits - 1 - bit)
      this.reversed[i] = r
    }
  }

  /**
   * Replaces (re, im) with their Fourier transform:
   * X[k] = Σ x[j] · e^(−2πi·j·k/n).
   */
  forward(re: Float64Array, im: Float64Array): void {
    this.transform(re, im, -1)
  }

  /**
   * Replaces (re, im) with their inverse Fourier transform, scaled by 1/n so
   * that inverse(forward(x)) === x.
   */
  inverse(re: Float64Array, im: Float64Array): void {
    this.transform(re, im, 1)
    for (let i = 0; i < this.size; i++) {
      re[i] /= this.size
      im[i] /= this.size
    }
  }

  /** In-place transform. `sign` is −1 for the forward direction, +1 for the inverse. */
  private transform(re: Float64Array, im: Float64Array, sign: number): void {
    const n = this.size

    // Step 1: reorder the input by bit-reversing the indices.
    for (let i = 0; i < n; i++) {
      const j = this.reversed[i]
      if (j > i) {
        let t = re[i]
        re[i] = re[j]
        re[j] = t
        t = im[i]
        im[i] = im[j]
        im[j] = t
      }
    }

    // Step 2: butterflies. Combine pairs of samples, then groups of 4, 8, …
    // until the whole signal is merged.
    for (let length = 2; length <= n; length *= 2) {
      const half = length / 2
      const step = n / length
      for (let start = 0; start < n; start += length) {
        for (let k = 0; k < half; k++) {
          // The twiddle factor e^(sign·2πi·k/length), read from the tables.
          const wr = this.cos[k * step]
          const wi = sign * this.sin[k * step]

          const a = start + k
          const b = a + half
          const tr = re[b] * wr - im[b] * wi
          const ti = re[b] * wi + im[b] * wr
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
      }
    }
  }
}
