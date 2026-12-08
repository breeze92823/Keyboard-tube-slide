// Sounds of the slide run (lane.js), synthesised like the rest (synth.js):
//  - keyClick: every keyboard key the tube rolls over clacks (plastic cap + spring
//    tick), panned to where it is; at speed they blur into a rattle
//  - wind: a rushing-air bed that rises and brightens with speed
//  - ring: Slide ring pickups ring up a pentatonic ladder while the combo lasts
//  - launch / land / bump: kicker take-off, splash-down, bouncing off a lip
//  - section: through a section arch, a trophy fanfare and coins
//  - best: passing your best distance
import { COARSE_POINTER } from '../config.js'
import { A, now, onStart, voice } from './core.js'
import { bubbles, burst, modal, rnd, tone, vary } from './synth.js'
import { applause, splash } from './sfx.js'

const PLASTIC = [[1, 1, 0.03], [2.31, 0.55, 0.018], [3.93, 0.3, 0.011]]
const THOCK = [[1, 1, 0.07], [1.68, 0.4, 0.04], [2.9, 0.2, 0.02]]
const GLASS = [[1, 1, 0.5], [2.32, 0.5, 0.3], [4.25, 0.28, 0.17], [6.63, 0.14, 0.1]]
const GLOCK = [[1, 1, 1.2], [2.756, 0.32, 0.4], [5.404, 0.1, 0.16]]
const TROPHY = [[1, 1, 0.8], [2.05, 0.5, 0.55], [3.1, 0.34, 0.35], [4.33, 0.2, 0.22], [5.6, 0.1, 0.12]]
const COIN = [[1, 1, 0.45], [1.504, 0.6, 0.32], [2.24, 0.45, 0.24], [2.71, 0.3, 0.16]]
const PENTA = [0, 2, 4, 7, 9]
const semi = (n) => Math.pow(2, n / 12)
const C6 = 1046.5

const lastAt = new Map()
function limit(name, ms) {
  const t = performance.now()
  if (t - (lastAt.get(name) ?? -1e9) < ms) return false
  lastAt.set(name, t)
  return true
}
const ok = () => A.ctx && A.ctx.state === 'running'

// --- Loops -------------------------------------------------------------------------------
let wind = null
let rattle = null
function loop(buffer, type, f, q, bus) {
  const ctx = A.ctx
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  const bf = ctx.createBiquadFilter()
  bf.type = type
  bf.frequency.value = f
  bf.Q.value = q
  const g = ctx.createGain()
  g.gain.value = 0
  src.connect(bf).connect(g).connect(bus)
  src.start()
  return { bf, g }
}
onStart(() => {
  wind = loop(A.noise.pinkStereo, 'bandpass', 500, 0.6, A.engine)
  // The blur of hundreds of keys a second: bright noise chopped by a fast tremolo.
  rattle = loop(A.noise.pinkStereo, 'bandpass', 3200, 1.4, A.engine)
  const lfo = A.ctx.createOscillator()
  lfo.frequency.value = 38
  const depth = A.ctx.createGain()
  depth.gain.value = 0
  lfo.connect(depth).connect(rattle.g.gain)
  lfo.start()
  rattle.depth = depth
})

// Speed 0..1 of top speed; keys: true while the tube is on the keys (not in the air).
export function setRide(speed, onKeys) {
  if (!wind || !ok()) return
  const t = A.ctx.currentTime
  wind.g.gain.setTargetAtTime(0.04 + speed * speed * 0.32, t, 0.12)
  wind.bf.frequency.setTargetAtTime(420 + speed * 2400, t, 0.15)
  const r = onKeys ? Math.max(0, speed - 0.25) * 0.12 : 0
  rattle.g.gain.setTargetAtTime(r, t, 0.06)
  rattle.depth.gain.setTargetAtTime(r * 0.9, t, 0.06)
}
export function stopRide() {
  if (!wind || !ok()) return
  const t = A.ctx.currentTime
  wind.g.gain.setTargetAtTime(0, t, 0.4)
  rattle.g.gain.setTargetAtTime(0, t, 0.1)
  rattle.depth.gain.setTargetAtTime(0, t, 0.1)
}

// --- One-shots ------------------------------------------------------------------------------
// One key clacking under the tube. k 0..1 loudness, pan -1..1.
export function keyClick(k = 0.5, pan = 0) {
  if (!ok() || !limit('key', COARSE_POINTER ? 45 : 30) || !voice(0.08, 0)) return
  const t = now()
  modal({ t, f: vary(1900, 0.18), modes: PLASTIC, gain: 0.05 + k * 0.05, pan, strike: 0.04 })
  burst({ t, f: vary(5200, 0.1), q: 1.5, d: 0.012, gain: 0.04 + k * 0.03, pan })
}
// A row of keys slammed at once (landing).
export function keySlam(k = 1) {
  if (!ok() || !voice(0.3, 2)) return
  const t = now()
  for (let i = 0; i < 6; i++) modal({ t: t + i * 0.012, f: vary(1100, 0.2), modes: THOCK, gain: 0.07 * k, pan: rnd(-0.6, 0.6) })
  burst({ t, noise: 'pink', type: 'lowpass', f: 900, d: 0.09, gain: 0.25 * k })
}

// A Slide ring: glassy ding up a pentatonic ladder (combo), a sparkle on top.
export function ring(combo = 0) {
  if (!ok() || !limit('ring', 40) || !voice(0.6, 2)) return
  const t = now()
  const step = PENTA[combo % 5] + 12 * Math.min(2, Math.floor(combo / 5))
  const f = C6 * 0.75 * semi(step)
  modal({ t, f, modes: GLASS, gain: 0.11, strike: 0.04, verb: 0.2, pan: rnd(-0.2, 0.2) })
  modal({ t: t + 0.05, f: f * 2, modes: GLOCK, gain: 0.05, verb: 0.3 })
  tone({ t, f: f * 4, f2: f * 5, glide: 0.12, d: 0.14, gain: 0.015 })
}

// Off a kicker: a rising "wheee" of air and a spray of water off the lip.
export function launch(k = 1) {
  if (!ok() || !voice(1.2, 3)) return
  const t = now()
  burst({ t, noise: 'pink', f: 380, f2: 2800, q: 0.9, a: 0.18, d: 0.55, gain: 0.3 * k })
  tone({ t, type: 'triangle', f: 330, f2: 990, glide: 0.45, a: 0.05, d: 0.5, gain: 0.05 * k, verb: 0.3 })
  burst({ t, type: 'highpass', f: 2600, q: 0.6, a: 0.01, d: 0.35, gain: 0.12 * k })
}
// Splash-down: water slap, a body thump and the keys clacking flat.
export function land(k = 1) {
  if (!ok()) return
  splash(0.8 + k * 0.6)
  if (voice(0.4, 2)) tone({ t: now(), f: 85, f2: 42, d: 0.22, gain: 0.3 * k })
  keySlam(Math.min(1, 0.5 + k * 0.5))
}
// Banging the lip of a wall.
export function bump(k = 0.5, pan = 0) {
  if (!ok() || !limit('bump', 120) || !voice(0.5, 2)) return
  const t = now()
  modal({ t, f: vary(240, 0.1), modes: THOCK, gain: 0.25 * k, pan })
  burst({ t, noise: 'pink', type: 'lowpass', f: 700, d: 0.12, gain: 0.3 * k, pan })
  bubbles({ t, n: 8, dur: 0.2, f0: 600, f1: 2600, gain: 0.04, width: 0.4 })
}

// Through a section arch: rush of air, a trophy chord, a glock run and a shower of coins.
export function section(i = 1) {
  if (!ok() || !voice(3, 4)) return
  const t = now()
  const root = semi((i * 2) % 7)
  burst({ t, noise: 'pink', f: 260, f2: 4200, q: 0.7, a: 0.12, d: 0.6, gain: 0.25 })
  for (const n of [0, 4, 7]) modal({ t: t + 0.05, f: 523 * root * semi(n), modes: TROPHY, gain: 0.08, beat: 3, verb: 0.35 })
  ;[0, 4, 7, 12, 16, 19].forEach((n, k) => modal({ t: t + 0.12 + k * 0.06, f: C6 * root * semi(n), modes: GLOCK, gain: 0.09, strike: 0.08, verb: 0.3, pan: (k / 5 - 0.5) * 0.6 }))
  const n = COARSE_POINTER ? 7 : 12
  for (let k = 0; k < n; k++) modal({ t: t + 0.3 + k * rnd(0.035, 0.06), f: vary(2600, 0.12), modes: COIN, gain: 0.05, beat: 4, pan: rnd(-0.7, 0.7), verb: 0.15 })
  applause(1.4, 0.45, t + 0.2)
}

// Rolling past your best distance.
export function best() {
  if (!ok() || !voice(2, 4)) return
  const t = now()
  ;[0, 7, 12, 16, 19, 24].forEach((n, k) => modal({ t: t + k * 0.055, f: C6 * semi(n), modes: GLOCK, gain: 0.1, strike: 0.1, verb: 0.35 }))
  tone({ t, type: 'sawtooth', f: 523, f2: 1046, glide: 0.3, d: 0.4, gain: 0.03, lp: 3000 })
}

// Into the slide: big splash, rush of water, a bright "go" chime.
export function start() {
  if (!ok()) return
  splash(1.5)
  if (!voice(1.5, 3)) return
  const t = now()
  burst({ t, noise: 'pink', f: 300, f2: 3400, q: 0.8, a: 0.2, d: 0.6, gain: 0.32 })
  ;[0, 7, 12].forEach((n, k) => modal({ t: t + 0.08 + k * 0.07, f: C6 * semi(n), modes: GLOCK, gain: 0.08, strike: 0.08, verb: 0.3 }))
}
