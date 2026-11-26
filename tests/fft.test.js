import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Fft } from '../dist/fft.js'

function roundtrip(size) {
  const fft = new Fft(size)
  const re = Float64Array.from({ length: size }, (_, i) => Math.sin(i) + 0.3 * i)
  const im = Float64Array.from({ length: size }, (_, i) => Math.cos(2 * i) - 0.1 * i)
  const originalRe = re.slice()
  const originalIm = im.slice()
  fft.forward(re, im)
  fft.inverse(re, im)
  for (let i = 0; i < size; i++) {
    assert.ok(Math.abs(re[i] - originalRe[i]) < 1e-9, `real part at ${i}`)
    assert.ok(Math.abs(im[i] - originalIm[i]) < 1e-9, `imaginary part at ${i}`)
  }
}

test('inverse(forward(x)) gives x back', () => {
  for (const size of [2, 8, 64, 1024]) roundtrip(size)
})

test('the transform has the expected values for simple signals', () => {
  const size = 16
  const fft = new Fft(size)

  // A constant signal is pure DC: everything lands in bin 0, scaled by the length.
  const re = new Float64Array(size).fill(1)
  const im = new Float64Array(size)
  fft.forward(re, im)
  assert.ok(Math.abs(re[0] - size) < 1e-9)
  for (let k = 1; k < size; k++) assert.ok(Math.abs(re[k]) < 1e-9 && Math.abs(im[k]) < 1e-9)

  // A signal alternating between +1 and −1 is the fastest possible oscillation: bin size / 2.
  const alt = Float64Array.from({ length: size }, (_, i) => (i % 2 === 0 ? 1 : -1))
  const altIm = new Float64Array(size)
  fft.forward(alt, altIm)
  assert.ok(Math.abs(alt[size / 2] - size) < 1e-9)
  for (let k = 0; k < size; k++) {
    if (k !== size / 2) assert.ok(Math.abs(alt[k]) < 1e-9, `bin ${k}`)
  }
})

test('only power-of-two sizes are allowed', () => {
  assert.throws(() => new Fft(12), RangeError)
  assert.throws(() => new Fft(1), RangeError)
})
