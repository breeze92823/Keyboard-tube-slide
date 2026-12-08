// Ambience and loops: songbirds in the trees, gulls overhead, the water jets by the
// lane (louder as you get near, panned to where they are), the portal's hum, and
// the rushing water under the tube during a slide run. Built once the context exists.
import { AUDIO, COARSE_POINTER } from '../config.js'
import { A, now, voice } from './core.js'
import { burst, rnd, tone } from './synth.js'

let jets = null
let portal = null
let slide = null
let birdIn = 2
let gullIn = 8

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
  const pan = ctx.createStereoPanner()
  src.connect(bf).connect(g).connect(pan).connect(bus)
  src.start()
  return { src, bf, g, pan }
}

export function buildAmbience() {
  const ctx = A.ctx
  jets = loop(A.noise.pinkStereo, 'bandpass', 1400, 0.5, A.amb)
  portal = loop(A.noise.brownStereo, 'lowpass', 260, 2, A.amb)
  // The portal also has a slow detuned drone.
  const drone = ctx.createGain()
  drone.gain.value = 0
  drone.connect(portal.pan)
  for (const f of [110, 110.7, 165]) {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = f
    o.connect(drone)
    o.start()
  }
  portal.drone = drone
  // Slide run: a hiss of spray over a low churn.
  slide = { hiss: loop(A.noise.pinkStereo, 'highpass', 1800, 0.4, A.engine), churn: loop(A.noise.brownStereo, 'lowpass', 500, 0.8, A.engine) }
}

// Water under the tube: level 0..1, speed 0..1 (brightness).
export function setSlideLoop(level, speed) {
  if (!slide) return
  const t = A.ctx.currentTime
  slide.hiss.g.gain.setTargetAtTime(level * 0.35, t, 0.08)
  slide.churn.g.gain.setTargetAtTime(level * 0.6, t, 0.08)
  slide.hiss.bf.frequency.setTargetAtTime(1200 + speed * 2600, t, 0.1)
  slide.churn.bf.frequency.setTargetAtTime(250 + speed * 600, t, 0.1)
}

// A songbird: a few fast chirps sweeping down or up.
function bird(t) {
  const pan = rnd(-0.9, 0.9)
  const n = 2 + Math.floor(Math.random() * 4)
  const f0 = rnd(2600, 4200)
  const up = Math.random() < 0.5
  for (let i = 0; i < n; i++) {
    const at = t + i * rnd(0.07, 0.13)
    tone({ t: at, f: f0 * (up ? 0.8 : 1.15), f2: f0 * (up ? 1.2 : 0.75), glide: 0.06, a: 0.005, d: 0.06, gain: 0.025, pan, bus: A.amb, verb: 0.3 })
  }
}
// A gull: a nasal falling "kyow", twice.
function gull(t) {
  const pan = rnd(-0.8, 0.8)
  for (let i = 0; i < 2; i++) {
    const at = t + i * 0.32
    tone({ t: at, type: 'sawtooth', f: 1500, f2: 900, glide: 0.22, a: 0.02, d: 0.24, gain: 0.018, pan, lp: 2600, bus: A.amb, verb: 0.4 })
    burst({ t: at, f: 1700, q: 4, a: 0.02, d: 0.2, gain: 0.01, pan, bus: A.amb })
  }
}

// st: { listener: {x, z, rightX, rightZ}, jets: [{x, z}], portal: {x, z}, running }
export function updateAmbience(dt, st) {
  if (!jets) return
  const t = A.ctx.currentTime
  const L = st.listener
  const near = (p, r) => {
    const d = Math.hypot(p.x - L.x, p.z - L.z)
    const pan = Math.max(-1, Math.min(1, ((p.x - L.x) * L.rightX + (p.z - L.z) * L.rightZ) / Math.max(4, d)))
    return { k: 1 / (1 + (d / r) * (d / r)), pan }
  }
  let best = { k: 0, pan: 0 }
  for (const j of st.jets) {
    const n = near(j, AUDIO.ambience.jetsNear)
    if (n.k > best.k) best = n
  }
  jets.g.gain.setTargetAtTime(best.k * 0.4, t, 0.2)
  jets.pan.pan.setTargetAtTime(best.pan * 0.7, t, 0.2)
  const p = near(st.portal, AUDIO.ambience.portalNear)
  portal.g.gain.setTargetAtTime(p.k * 0.5, t, 0.2)
  portal.drone.gain.setTargetAtTime(p.k * 0.03, t, 0.2)
  portal.pan.pan.setTargetAtTime(p.pan * 0.7, t, 0.2)

  birdIn -= dt
  if (birdIn <= 0 && !st.running) {
    const [a, b] = AUDIO.ambience.birdsEvery
    birdIn = rnd(a, b) * (COARSE_POINTER ? 1.5 : 1)
    if (voice(0.8, 1)) bird(now())
  }
  gullIn -= dt
  if (gullIn <= 0) {
    const [a, b] = AUDIO.ambience.gullEvery
    gullIn = rnd(a, b)
    if (voice(1, 1)) gull(now())
  }
}
