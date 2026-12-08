// Background music: an endless, sunny island-pop loop synthesised live (no files).
// A look-ahead scheduler (setInterval + AudioContext time) places every note a
// little ahead of the clock, so timing stays tight even when frames hitch.
// Parts: kick, clap, shaker hats, a bouncy bass, steel-drum chord skanks on the
// off-beats, a marimba melody made from a motif per section, and a soft pad.
// setMusicIntensity(0..1) layers in more drive (double hats, brighter filter) for
// the slide run.
import { AUDIO } from '../config.js'
import { A } from './core.js'

const semi = (n) => Math.pow(2, n / 12)
const MIDI = (m) => 440 * semi(m - 69)
// Chords as MIDI roots + triad (major/minor), 4 bars per section.
const SECTIONS = {
  A: [[60, 'M'], [67, 'M'], [69, 'm'], [65, 'M']], // C G Am F
  B: [[65, 'M'], [67, 'M'], [64, 'm'], [69, 'm']], // F G Em Am
  C: [[62, 'm'], [65, 'M'], [60, 'M'], [67, 'M']], // Dm F C G
}
const FORM = ['A', 'A', 'B', 'A', 'C', 'B', 'A', 'A']
const triad = ([root, q]) => [root, root + (q === 'M' ? 4 : 3), root + 7]
// Melody motifs: [step16, scale degree offset from chord root (semitones), length in 16ths]
const MOTIFS = {
  A: [[0, 12, 2], [3, 16, 1], [4, 19, 2], [6, 16, 2], [8, 14, 2], [10, 12, 2], [12, 7, 3]],
  B: [[0, 7, 3], [4, 12, 2], [6, 14, 2], [8, 16, 4], [13, 14, 1], [14, 12, 2]],
  C: [[2, 12, 2], [4, 14, 1], [5, 16, 1], [6, 19, 4], [11, 16, 1], [12, 14, 2], [14, 12, 2]],
}

let timer = 0
let step = 0 // 16th notes since start
let nextTime = 0
let intensity = 0
let targetIntensity = 0
let running = false
let mixBus = null
let filter = null

export function setMusicIntensity(v) {
  targetIntensity = v
}

// Each world gives the song its own key, tempo and colour: World 2 brighter and quicker with
// icy bells on top, World 3 lower with hand drums. Changes land on the next bar.
const FLAVOURS = [
  { transpose: 0, tempo: 1, bells: false, drums: false },
  { transpose: 2, tempo: 1.07, bells: true, drums: false },
  { transpose: -3, tempo: 1.1, bells: false, drums: true },
]
let flavour = FLAVOURS[0]
let wantFlavour = FLAVOURS[0]
export function setMusicWorld(i) {
  wantFlavour = FLAVOURS[i] ?? FLAVOURS[0]
}

function out() {
  if (mixBus) return mixBus
  const ctx = A.ctx
  filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 5200
  filter.Q.value = 0.5
  mixBus = ctx.createGain()
  mixBus.gain.value = 0
  mixBus.gain.setTargetAtTime(1, ctx.currentTime + 0.3, 1.2) // fade in at start
  mixBus.connect(filter).connect(A.music)
  const send = ctx.createGain()
  send.gain.value = 0.12
  mixBus.connect(send).connect(A.verb)
  return mixBus
}

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(peak, t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
}

function osc(type, f, t, dur, peak, a = 0.004, dest = out(), detune = 0) {
  const ctx = A.ctx
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  o.detune.value = detune
  const g = ctx.createGain()
  env(g, t, a, peak, dur)
  o.connect(g).connect(dest)
  o.start(t)
  o.stop(t + a + dur + 0.05)
  return o
}

function noise(t, dur, peak, type, f, q = 1) {
  const ctx = A.ctx
  const src = ctx.createBufferSource()
  src.buffer = A.noise.white
  const bf = ctx.createBiquadFilter()
  bf.type = type
  bf.frequency.value = f
  bf.Q.value = q
  const g = ctx.createGain()
  env(g, t, 0.001, peak, dur)
  src.connect(bf).connect(g).connect(out())
  src.start(t, Math.random() * 1.5)
  src.stop(t + dur + 0.05)
}

// --- Instruments ---------------------------------------------------------------------------
function kick(t) {
  const ctx = A.ctx
  const o = ctx.createOscillator()
  o.frequency.setValueAtTime(155, t)
  o.frequency.exponentialRampToValueAtTime(42, t + 0.16)
  const g = ctx.createGain()
  env(g, t, 0.002, 0.55, 0.26)
  o.connect(g).connect(out())
  o.start(t)
  o.stop(t + 0.32)
  noise(t, 0.012, 0.08, 'highpass', 3000)
}
function clap(t) {
  for (let i = 0; i < 3; i++) noise(t + i * 0.011, i === 2 ? 0.14 : 0.02, 0.16, 'bandpass', 1500, 0.9)
  osc('triangle', 190, t, 0.06, 0.07)
}
function hat(t, open = false, k = 1) {
  noise(t, open ? 0.12 : 0.03, (open ? 0.07 : 0.05) * k, 'highpass', 7600, 0.7)
}
function shaker(t, k) {
  noise(t, 0.05, 0.03 * k, 'bandpass', 5200, 1.4)
}
function bass(t, m, dur) {
  const f = MIDI(m)
  const ctx = A.ctx
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(900, t)
  lp.frequency.exponentialRampToValueAtTime(260, t + dur)
  lp.Q.value = 3
  lp.connect(out())
  osc('square', f, t, dur, 0.09, 0.005, lp)
  osc('triangle', f, t, dur, 0.22, 0.005, lp)
}
// Steel drum: a sine with a ring of inharmonic partials, fast decay.
function steel(t, m, gain = 0.06, dur = 0.45) {
  const f = MIDI(m)
  osc('sine', f, t, dur, gain, 0.003)
  osc('sine', f * 2, t, dur * 0.6, gain * 0.45, 0.003)
  osc('sine', f * 2.98, t, dur * 0.3, gain * 0.18, 0.002)
  osc('triangle', f * 0.5, t, dur * 0.4, gain * 0.25, 0.003)
}
// Marimba: woody, the bar overtone at ~3.9x.
function marimba(t, m, gain = 0.1, dur = 0.5) {
  const f = MIDI(m)
  osc('sine', f, t, dur, gain, 0.002)
  osc('sine', f * 3.93, t, 0.07, gain * 0.35, 0.001)
  osc('sine', f * 9.2, t, 0.02, gain * 0.15, 0.001)
}
function pad(t, notes, dur) {
  const ctx = A.ctx
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 1300
  lp.connect(out())
  for (const m of notes) {
    for (const d of [-7, 7]) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = MIDI(m - 12)
      o.detune.value = d
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.012, t + 0.4)
      g.gain.setValueAtTime(0.012, t + dur - 0.3)
      g.gain.linearRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(lp)
      o.start(t)
      o.stop(t + dur + 0.05)
    }
  }
}

// One 16th note of the song.
function play(s, t, sixteenth) {
  const bar = Math.floor(s / 16)
  const pos = s % 16
  if (pos === 0) flavour = wantFlavour
  const section = FORM[Math.floor(bar / 4) % FORM.length]
  const raw = SECTIONS[section][bar % 4]
  const chord = [raw[0] + flavour.transpose, raw[1]]
  const notes = triad(chord)
  const k = intensity
  const first = bar % 32 === 0 && pos === 0

  // Drums.
  if (pos % 4 === 0) kick(t)
  if (pos === 10 && bar % 2 === 1) kick(t)
  if (pos === 4 || pos === 12) clap(t)
  if (pos % 2 === 0) hat(t, pos % 4 === 2, 1)
  else if (k > 0.3) hat(t, false, k)
  shaker(t + sixteenth * 0.08, 0.6 + k * 0.8)

  // Bass: root on 1, a push before 3, fifth and octave walks.
  const root = chord[0] - 24
  if (pos === 0) bass(t, root, sixteenth * 3)
  if (pos === 3) bass(t, root, sixteenth * 1.5)
  if (pos === 6) bass(t, root + 7, sixteenth * 2)
  if (pos === 8) bass(t, root + 12, sixteenth * 2)
  if (pos === 11) bass(t, root + 7, sixteenth * 1.5)
  if (pos === 14) bass(t, root + (bar % 2 ? 10 : 5), sixteenth * 2)

  // Steel drum skank on the off-beats.
  if (pos % 4 === 2) for (const n of notes) steel(t, n, 0.035)
  if (pos === 0) pad(t, notes, sixteenth * 16)

  // Marimba melody: the section's motif, an octave lift every other pass.
  const lift = Math.floor(bar / 4) % 2 ? 0 : 0
  for (const [at, off, len] of MOTIFS[section]) {
    if (at !== pos) continue
    if ((bar % 4 === 3) && at > 8) continue // breathe at the end of the phrase
    marimba(t, chord[0] + off - 12 + lift, 0.085, len * sixteenth * 1.6)
  }
  // World colours: icy bells answering the melody, hand drums under the groove.
  if (flavour.bells && (pos === 6 || pos === 14) && bar % 2 === 0) for (const n of notes) osc('sine', MIDI(n + 24), t, 0.9, 0.018, 0.002)
  if (flavour.drums) {
    if (pos === 7 || pos === 15) osc('sine', 180, t, 0.12, 0.12, 0.002)
    if (pos === 3 || pos === 11) noise(t, 0.05, 0.08, 'bandpass', 900, 2)
  }
  // Sparkle on the downbeat of every eighth bar.
  if (first || (bar % 8 === 0 && pos === 0)) for (let i = 0; i < 4; i++) steel(t + i * sixteenth * 0.5, notes[i % 3] + 24, 0.025, 0.3)
}

function schedule() {
  if (!A.ctx || A.ctx.state !== 'running') return
  const sixteenth = 60 / (AUDIO.music.bpm * flavour.tempo) / 4
  const ctx = A.ctx
  if (nextTime < ctx.currentTime) {
    // The page stalled past the queue: skip the notes that are already late (playing them now
    // would bunch them into a smear) and stay on the beat grid.
    const missed = Math.ceil((ctx.currentTime + 0.05 - nextTime) / sixteenth)
    step += missed
    nextTime += missed * sixteenth
  }
  intensity += (targetIntensity - intensity) * 0.05
  if (filter) filter.frequency.setTargetAtTime(3200 + intensity * 6000, ctx.currentTime, 0.3)
  while (nextTime < ctx.currentTime + AUDIO.music.lookahead) {
    // Swing the off 16ths a touch for a laid-back island groove.
    const swing = step % 2 ? sixteenth * 0.12 : 0
    play(step, nextTime + swing, sixteenth)
    nextTime += sixteenth
    step++
  }
}

export function startMusic() {
  if (running || !A.ctx) return
  running = true
  nextTime = A.ctx.currentTime + 0.2
  timer = setInterval(schedule, AUDIO.music.tick * 1000)
}

export function stopMusic() {
  running = false
  clearInterval(timer)
}
