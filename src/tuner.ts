/**
 * Tuner: connects the pitch detector to the microphone.
 *
 * Audio flows from the microphone through an AnalyserNode, which keeps the
 * most recent audio samples. About forty times a second the tuner takes those
 * samples, runs the pitch detector on them and passes the result to your
 * callback. Nothing is sent anywhere: the sound never leaves the device.
 */

import { closestNote } from './notes.js'
import { PitchDetector, type PitchReading } from './pitchDetector.js'
import { closestString, GUITAR_STANDARD, type Tuning } from './tunings.js'

export interface TunerReading {
  /** Fundamental frequency in Hz, or null when no pitched sound was heard. */
  frequency: number | null
  /** 0 to 1: how periodic the sound was. Low values usually mean noise. */
  clarity: number
  /** Root-mean-square amplitude of the analysed audio, for a level meter. */
  rms: number
  /** Nearest musical note, e.g. "A2", or null. */
  note: string | null
  /** Distance in cents above that note (−50 to +50). Negative means flat. */
  cents: number | null
  /** Index of the string in tuning.notes that is closest to the pitch, or null. */
  string: number | null
  /**
   * Distance in cents from the pitch that string should have. Negative means
   * the string is too low and needs tightening.
   */
  stringCents: number | null
  /** True while the closest string is within `inTuneCents` of its pitch. */
  inTune: boolean
}

export interface TunerOptions {
  /** The instrument to tune. Default: GUITAR_STANDARD. */
  tuning?: Tuning
  /** Frequency of A4 in Hz, for instruments tuned above or below concert pitch. Default: 440. */
  a4?: number
  /** A string counts as in tune when it is at most this many cents off. Default: 5. */
  inTuneCents?: number
  /**
   * Lowest and highest frequency the tuner listens for, in Hz. The defaults
   * (50 and 2000) suit guitar and ukulele; a bass needs about 40 Hz.
   */
  minFrequency?: number
  maxFrequency?: number
}

/** How many samples of audio are analysed at once. 4096 is about 85 ms at 48 kHz. */
const BUFFER_SIZE = 4096

/**
 * Minimum time between two analyses, in milliseconds. The window is much
 * longer than that, so analysing on every animation frame would mostly repeat
 * work for a result that can barely change.
 */
const ANALYSIS_INTERVAL_MS = 25

export class Tuner {
  private readonly options: Required<TunerOptions>
  private readonly listeners = new Set<(reading: TunerReading) => void>()

  private context: AudioContext | null = null
  private stream: MediaStream | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private analyser: AnalyserNode | null = null
  private detector: PitchDetector | null = null
  // Float32Array<ArrayBuffer>, not any Float32Array: that is what the Web Audio API writes into.
  private samples: Float32Array<ArrayBuffer> | null = null
  private frameRequest: number | null = null
  private lastAnalysis = 0

  /** True while start() is waiting for the user to allow microphone access. */
  private starting = false

  constructor(options: TunerOptions = {}) {
    this.options = {
      tuning: options.tuning ?? GUITAR_STANDARD,
      a4: options.a4 ?? 440,
      inTuneCents: options.inTuneCents ?? 5,
      minFrequency: options.minFrequency ?? 50,
      maxFrequency: options.maxFrequency ?? 2000,
    }
  }

  /** True while the microphone is being analysed. */
  get running(): boolean {
    return this.stream !== null
  }

  /**
   * Opens the microphone and starts analysing it.
   *
   * Browsers only allow microphone access after a user gesture, so call this
   * from a click or tap handler. The returned promise rejects when access is
   * denied or unavailable.
   */
  async start(): Promise<void> {
    if (this.stream) return
    if (!globalThis.navigator?.mediaDevices) {
      throw new Error(
        'Tuner needs a browser with microphone access: navigator.mediaDevices is not available.',
      )
    }

    this.starting = true
    try {
      // One context is created per tuner and reused, because browsers limit
      // how many may exist at the same time.
      this.context ??= new AudioContext()
      // A context created outside a user gesture starts suspended.
      if (this.context.state === 'suspended') await this.context.resume()

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Speech processing distorts a musical signal and slows the response down.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })
      // stop() may have been called while the permission prompt was open.
      if (!this.starting) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      this.attach(stream)
    } finally {
      this.starting = false
    }
  }

  /** Stops the analysis and releases the microphone, which turns off the recording indicator. */
  stop(): void {
    this.starting = false
    if (this.frameRequest !== null) cancelAnimationFrame(this.frameRequest)
    this.frameRequest = null
    this.source?.disconnect()
    this.source = null
    this.analyser = null
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
  }

  /**
   * Registers a callback for the readings. Call it before start().
   * Returns a function that removes the callback again.
   */
  onReading(listener: (reading: TunerReading) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Connects an open microphone stream to the analysis loop. */
  private attach(stream: MediaStream): void {
    const context = this.context!
    const analyser = context.createAnalyser()
    analyser.fftSize = BUFFER_SIZE
    analyser.smoothingTimeConstant = 0 // raw samples, not a smoothed spectrum

    this.source = context.createMediaStreamSource(stream)
    // An AnalyserNode does not need to be connected to the speakers: the
    // microphone must not be played back.
    this.source.connect(analyser)
    this.analyser = analyser
    this.stream = stream
    const { minFrequency, maxFrequency } = this.options
    this.detector = new PitchDetector({
      sampleRate: context.sampleRate,
      bufferSize: BUFFER_SIZE,
      minFrequency,
      maxFrequency,
    })
    this.samples = new Float32Array(BUFFER_SIZE)
    this.lastAnalysis = 0
    this.frameRequest = requestAnimationFrame(this.analyse)
  }

  /** Runs on every animation frame; the actual work is limited to ANALYSIS_INTERVAL_MS. */
  private analyse = (now: number): void => {
    const { analyser, detector, samples } = this
    if (!analyser || !detector || !samples) return // stopped

    if (now - this.lastAnalysis >= ANALYSIS_INTERVAL_MS) {
      this.lastAnalysis = now
      analyser.getFloatTimeDomainData(samples)
      const reading = this.toReading(detector.detect(samples))
      for (const listener of this.listeners) listener(reading)
    }
    this.frameRequest = requestAnimationFrame(this.analyse)
  }

  private toReading(pitch: PitchReading): TunerReading {
    const { tuning, a4, inTuneCents } = this.options
    if (pitch.frequency === null) {
      return {
        frequency: null,
        clarity: 0,
        rms: pitch.rms,
        note: null,
        cents: null,
        string: null,
        stringCents: null,
        inTune: false,
      }
    }
    const note = closestNote(pitch.frequency, a4)
    const string = closestString(tuning, pitch.frequency, a4)
    return {
      frequency: pitch.frequency,
      clarity: pitch.clarity,
      rms: pitch.rms,
      note: note.note,
      cents: note.cents,
      string: string.index,
      stringCents: string.cents,
      inTune: Math.abs(string.cents) <= inTuneCents,
    }
  }
}
