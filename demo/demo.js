/**
 * Demo page: a tuner for guitar and ukulele, built on the library.
 *
 * The page only draws what the Tuner reports. Everything that finds the pitch
 * lives in ../dist/index.js.
 */

import { GUITAR_STANDARD, Tuner, UKULELE_STANDARD } from '../dist/index.js'

const TUNINGS = { guitar: GUITAR_STANDARD, ukulele: UKULELE_STANDARD }
const IN_TUNE_CENTS = 5
/** The needle shows −50 to +50 cents; anything further out sits at the edge. */
const METER_RANGE_CENTS = 50

/** What the readout shows while nothing is sounding. */
const SILENCE = { frequency: null, note: null, string: null, stringCents: null, inTune: false }

const elements = {
  power: document.querySelector('#power'),
  status: document.querySelector('#status'),
  note: document.querySelector('#note'),
  needle: document.querySelector('#needle'),
  cents: document.querySelector('#cents'),
  strings: document.querySelector('#strings'),
  switches: [...document.querySelectorAll('.switch-button')],
}

let tuner = null
let instrument = 'guitar'
/** Whether the user wants the tuner to run, as opposed to whether it runs right now. */
let wanted = false

/** The instrument is fixed when a Tuner is created, so switching means creating a new one. */
function createTuner() {
  tuner?.stop()
  tuner = new Tuner({ tuning: TUNINGS[instrument], inTuneCents: IN_TUNE_CENTS })
  tuner.onReading(renderReading)
}

/** One row per string. Recreated whenever the instrument changes. */
function renderStrings() {
  const notes = TUNINGS[instrument].notes
  elements.strings.replaceChildren(
    ...notes.map((note, index) => {
      // Players count strings from the highest one: the "6th" on a guitar is the low E.
      const number = notes.length - index
      const row = document.createElement('li')
      row.className = 'string'
      row.dataset.index = index
      row.innerHTML = `<span><span class="muted">${number}</span> <strong>${note}</strong></span>
        <span class="string-state"></span>`
      return row
    }),
  )
}

function renderReading(reading) {
  const sounding = reading.frequency !== null
  const offset = sounding ? reading.stringCents : 0

  elements.note.textContent = sounding ? reading.note : '–'
  elements.cents.textContent = sounding
    ? `${offset > 0 ? '+' : ''}${offset.toFixed(1)} cents`
    : 'Play a string'

  // −50 cents is the left edge of the meter and +50 the right one.
  const clamped = Math.max(-METER_RANGE_CENTS, Math.min(METER_RANGE_CENTS, offset))
  elements.needle.style.left = `${50 + (clamped / METER_RANGE_CENTS) * 50}%`
  elements.needle.classList.toggle('is-in-tune', sounding && reading.inTune)

  for (const row of elements.strings.children) {
    const isCurrent = sounding && reading.string === Number(row.dataset.index)
    const state = row.querySelector('.string-state')
    row.classList.toggle('is-current', isCurrent)
    row.classList.toggle('is-in-tune', isCurrent && reading.inTune)
    if (!isCurrent) {
      state.textContent = ''
    } else if (reading.inTune) {
      state.textContent = 'in tune'
    } else {
      const direction = offset < 0 ? 'tighten' : 'loosen'
      state.textContent = `${direction} ${Math.abs(offset).toFixed(0)} cents`
    }
  }
}

async function start() {
  elements.power.disabled = true
  try {
    await tuner.start()
    // The user may have pressed Stop while the permission prompt was open.
    if (!wanted) return
    elements.power.textContent = 'Stop tuner'
    elements.power.classList.add('is-running')
    elements.status.textContent = `Listening. Tune one string of your ${instrument} at a time.`
  } catch (error) {
    wanted = false
    const denied = error.name === 'NotAllowedError' || error.name === 'SecurityError'
    elements.status.textContent = denied
      ? 'Microphone access was denied. Allow it in the address bar and try again.'
      : `Could not start the microphone: ${error.message}`
  } finally {
    elements.power.disabled = false
  }
}

function stop() {
  tuner.stop()
  elements.power.textContent = 'Start tuner'
  elements.power.classList.remove('is-running')
  elements.status.textContent = 'Tuner stopped.'
  renderReading(SILENCE)
}

elements.power.addEventListener('click', () => {
  wanted = !wanted
  if (wanted) start()
  else stop()
})

for (const button of elements.switches) {
  button.addEventListener('click', () => {
    for (const other of elements.switches) {
      other.classList.toggle('is-selected', other === button)
      other.setAttribute('aria-pressed', String(other === button))
    }
    instrument = button.dataset.tuning
    createTuner()
    renderStrings()
    renderReading(SILENCE)
    if (wanted) start()
  })
}

createTuner()
renderStrings()
renderReading(SILENCE)
