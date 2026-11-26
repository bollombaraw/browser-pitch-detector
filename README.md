# browser-pitch-detector

[![CI](https://github.com/bollombaraw/browser-pitch-detector/actions/workflows/ci.yml/badge.svg)](https://github.com/bollombaraw/browser-pitch-detector/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0a6b5c.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/live%20demo-guitar%20%26%20ukulele%20tuner-1858ff.svg)](https://bollombaraw.github.io/browser-pitch-detector/demo/)

**Find the pitch of a sound and the musical note it belongs to – in the browser, with zero dependencies.**

`PitchDetector` turns a window of audio samples into a frequency. `Tuner` connects it to the microphone and tells you which string of a guitar or ukulele is sounding and how far it is from its target. It is the pitch engine of [GuitarTuner.online](https://guitartuner.online), published as a small, readable library.

- **Stays on the right octave.** It uses the McLeod Pitch Method, which does not mistake a note for the one an octave below when the overtones are louder than the fundamental.
- **Steady on plucked strings.** The reading holds while the note decays, and single glitch frames are filtered out.
- **Small and fast.** About 9 KB gzipped, no dependencies, about 1 ms per reading on a desktop CPU.
- **Private.** The sound is analysed on the device and never leaves it.

## Table of contents

- [Try it](#try-it)
- [Installation](#installation)
- [Quick start](#quick-start)
- [API](#api)
  - [`Tuner`](#tuner)
  - [`PitchDetector`](#pitchdetector)
  - [Notes](#notes)
  - [Tunings](#tunings)
- [How it works](#how-it-works)
- [Limitations](#limitations)
- [Related](#related)
- [Contributing](#contributing)
- [License](#license)

## Try it

- **Live demo:** [bollombaraw.github.io/browser-pitch-detector/demo](https://bollombaraw.github.io/browser-pitch-detector/demo) – tune a real guitar or ukulele with your microphone. The source is in [`demo/`](demo).
- **On your machine:** run `npm install && npm run build`, serve the repository root with any static file server (for example `npx serve .`) and open `/demo/`.

## Installation

```sh
npm install browser-pitch-detector
```

Until the first release is on npm, install it straight from GitHub:

```sh
npm install github:bollombaraw/browser-pitch-detector
```

The package is ESM only and ships its own TypeScript declarations.

## Quick start

A tuner needs three things: a `Tuner`, a callback that draws the readings, and a click that starts it. Browsers only open the microphone after a user gesture.

```html
<button id="start">Start tuner</button>
<p id="readout">Play a string</p>

<script type="module">
  import { GUITAR_STANDARD, Tuner } from 'browser-pitch-detector'

  const tuner = new Tuner() // guitar in standard tuning
  const readout = document.querySelector('#readout')

  tuner.onReading((reading) => {
    if (reading.frequency === null) {
      readout.textContent = 'Play a string'
      return
    }
    const string = GUITAR_STANDARD.notes[reading.string]
    readout.textContent = `${string}: ${reading.stringCents.toFixed(1)} cents`
  })

  document.querySelector('#start').addEventListener('click', () => tuner.start())
</script>
```

For a ukulele, pass its tuning. For any other instrument, describe the strings yourself:

```js
import { Tuner, UKULELE_STANDARD, defineTuning } from 'browser-pitch-detector'

const ukulele = new Tuner({ tuning: UKULELE_STANDARD })

const bass = new Tuner({
  tuning: defineTuning('bass-standard', 'Bass, standard tuning', ['E1', 'A1', 'D2', 'G2']),
  minFrequency: 40, // the lowest string is at 41 Hz
})
```

If you already have audio samples, for example from an `AudioWorklet`, use `PitchDetector` on its own:

```js
import { PitchDetector, closestNote } from 'browser-pitch-detector'

const detector = new PitchDetector({ sampleRate: 48000 })

// `samples` is a Float32Array with 4096 values between −1 and 1.
const { frequency, clarity } = detector.detect(samples)

if (frequency !== null) {
  console.log(frequency.toFixed(2)) // 110.02
  console.log(closestNote(frequency)) // { note: 'A2', midi: 45, targetFrequency: 110, cents: 0.3 }
}
```

## API

Everything is a named export of the package root.

```ts
import {
  GUITAR_STANDARD,
  NOTE_NAMES,
  PitchDetector,
  Tuner,
  UKULELE_STANDARD,
  centsBetween,
  closestNote,
  closestString,
  defineTuning,
  frequencyToMidi,
  midiToFrequency,
  midiToNote,
  noteToMidi,
  stringFrequencies,
} from 'browser-pitch-detector'
```

### `Tuner`

Analyses the microphone up to 40 times a second and reports what it hears.

```ts
const tuner = new Tuner(options?: TunerOptions)

await tuner.start() // opens the microphone; rejects when access is denied
tuner.stop() // releases the microphone

const off = tuner.onReading((reading: TunerReading) => { /* draw it */ })
off() // removes the callback

tuner.running // true between start() and stop()
```

`TunerOptions`

| Option         | Default           | Meaning                                                      |
| -------------- | ----------------- | ------------------------------------------------------------ |
| `tuning`       | `GUITAR_STANDARD` | The instrument to tune.                                      |
| `a4`           | `440`             | Frequency of A4 in Hz, for non-concert pitch.                |
| `inTuneCents`  | `5`               | A string is in tune when it is at most this many cents off.  |
| `minFrequency` | `50`              | Lowest frequency listened for, in Hz. A bass needs about 40. |
| `maxFrequency` | `2000`            | Highest frequency listened for, in Hz.                       |

`TunerReading`

| Field         | Type             | Meaning                                                            |
| ------------- | ---------------- | ------------------------------------------------------------------ |
| `frequency`   | `number \| null` | Detected pitch in Hz, or `null` when nothing is sounding.          |
| `clarity`     | `number`         | 0 to 1, how periodic the sound was. Low values usually mean noise. |
| `rms`         | `number`         | Loudness of the analysed audio, for a level meter.                 |
| `note`        | `string \| null` | Nearest note, such as `"A2"`.                                      |
| `cents`       | `number \| null` | Distance above that note, from −50 to +50.                         |
| `string`      | `number \| null` | Index of the closest string in `tuning.notes`.                     |
| `stringCents` | `number \| null` | Distance from that string's pitch. Negative means: tighten.        |
| `inTune`      | `boolean`        | `stringCents` is within `inTuneCents`.                             |

Call `start()` from a click or tap handler. The microphone needs a secure context: HTTPS, or `localhost` while developing. The analysis pauses when the tab is hidden.

### `PitchDetector`

Finds the pitch of one window of samples. It is pure arithmetic: it works in the browser, in Node and in a worker.

```ts
const detector = new PitchDetector({ sampleRate: 48000 })

const reading = detector.detect(samples) // samples: Float32Array, 4096 values
detector.reset() // forgets the recent readings and the learned noise level
```

`PitchReading` has three fields: `frequency` (`number | null`), `clarity` (`number`) and `rms` (`number`).

`PitchDetectorOptions`

| Option             | Default  | Meaning                                                                       |
| ------------------ | -------- | ----------------------------------------------------------------------------- |
| `sampleRate`       | required | Sample rate of the audio in Hz.                                               |
| `bufferSize`       | `4096`   | Samples per window. Must be a power of two. 4096 is about 85 ms at 48 kHz.    |
| `minFrequency`     | `50`     | Lowest frequency that can be detected, in Hz.                                 |
| `maxFrequency`     | `2000`   | Highest frequency that can be detected, in Hz.                                |
| `clarityThreshold` | `0.9`    | A candidate period counts as strong from this fraction of the best candidate. |
| `minClarity`       | `0.5`    | Readings below this clarity are reported as no pitch.                         |
| `minRms`           | `0.0012` | Quietest signal that is analysed. The gate rises by itself in noisy rooms.    |

### Notes

| Function                          | Example                               |
| --------------------------------- | ------------------------------------- |
| `noteToMidi(note)`                | `"A4"` → `69`                         |
| `midiToNote(midi)`                | `69` → `"A4"`                         |
| `midiToFrequency(midi, a4?)`      | `69` → `440`                          |
| `frequencyToMidi(frequency, a4?)` | `440` → `69` (not rounded)            |
| `centsBetween(frequency, target)` | `centsBetween(880, 440)` → `1200`     |
| `closestNote(frequency, a4?)`     | `443` → `{ note: "A4", cents: 11.7 }` |
| `NOTE_NAMES`                      | The twelve notes, spelled with sharps |

`noteToMidi` accepts flats and lowercase, so `"Bb2"` and `" e2 "` work. It returns `null` for anything that is not a note name.

### Tunings

A tuning is a list of open-string notes in string order: the string a player calls "6" on a guitar comes first and "1" comes last.

```ts
import { closestString, defineTuning, stringFrequencies } from 'browser-pitch-detector'

defineTuning(id, name, notes) // creates a Tuning; throws on an unknown note
stringFrequencies(tuning, a4?) // target frequency of every string
closestString(tuning, frequency, a4?) // { index, cents } of the nearest string
```

`GUITAR_STANDARD` is `E2 A2 D3 G3 B3 E4`. `UKULELE_STANDARD` is `G4 C4 E4 A4`, the common tuning with a high G.

## How it works

The detector implements the [McLeod Pitch Method](https://doi.org/10.1109/CGIV.2005.33). Each reading takes four steps:

1. **Level gate.** A window quieter than the learned background level is skipped. Only silent frames teach the gate, so a long note never fades out of the readings.
2. **Self-similarity.** The signal is compared with shifted copies of itself. The result, normalised to the range from −1 to 1, is the NSDF curve; a value of 1 means the sound repeats perfectly after that delay.
3. **Choosing the period.** The peaks of the curve are candidate periods. The detector takes the _first_ peak that is at least 90 % as high as the tallest one. A note with strong overtones has its tallest peak at twice the true period, so taking the tallest one would report the wrong octave.
4. **Smoothing.** The reported frequency is the median of the last three, which removes single stray frames.

The self-similarity is computed with two FFTs, which costs about 1 ms per reading instead of about 10 ms for the direct sum.

## Limitations

- **One note at a time.** Chords are not separated into their notes.
- **Strong background noise** lowers the clarity. Readings below `minClarity` are reported as no pitch.
- **Guitar and ukulele are built in.** Other instruments need a tuning of their own and, for low ones, a lower `minFrequency`.

## Related

- [guitar-chord-generator](https://github.com/bollombaraw/guitar-chord-generator) – the sibling library that finds every playable shape of a chord in standard tuning.

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up the project and what a pull request should contain.

## License

[MIT](LICENSE) © 2026 bollombaraw
