import { HUB, LANE, SLIDE_SECTIONS } from './config.js'

// The Slide Zone's centreline and cross-section, shared by the geometry and the ride.
// s = metres down the slide from its mouth in the hub's north wall; a = arc length
// across the cross-section (0 = centre, + = rider's right). The path is sampled once
// every metre: position P, tangent T, right R (level), up U, and the heading's
// curvature K (+ = turning right). Everything here is pure maths, no three.js.
export const LENGTH = LANE.length
const N = Math.ceil(LENGTH) + 2
const P = new Float32Array(N * 3)
const T = new Float32Array(N * 3)
const R = new Float32Array(N * 3)
const U = new Float32Array(N * 3)
const K = new Float32Array(N)
const H = new Float32Array(N) // heading
export const START = { x: 0, y: 0, z: HUB.minZ - 0.5 }

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Straight through the hub's cut, then a lazy, endless wiggle.
function heading(s) {
  const amp = smooth(HUB.cut + 8, HUB.cut + 110, s)
  return amp * (0.55 * Math.sin(s / 190 + 0.3) + 0.36 * Math.sin(s / 83 + 1.3) + 0.14 * Math.sin(s / 41 + 0.4))
}
// Downhill grade (always > 0 past the cut).
function grade(s) {
  return smooth(HUB.cut - 20, HUB.cut + 50, s) * (0.075 + 0.04 * Math.sin(s / 140 + 0.5) + 0.025 * Math.sin(s / 53))
}
// Each section boundary gets a kicker (a hump up to its lip) and a drop after it, so
// the tube flies off the lip, through the arch, and lands lower down.
export const KICK_UP = 1.1
export const KICK_DROP = 3.2
function kickers(s) {
  let y = 0
  for (let i = 1; i < SLIDE_SECTIONS.length; i++) {
    const b = SLIDE_SECTIONS[i].start
    if (s < b - 18) break
    y += KICK_UP * smooth(b - 16, b, s) - (KICK_UP + KICK_DROP) * smooth(b, b + 30, s)
  }
  return y
}

// --- Build ---------------------------------------------------------------------------------
{
  let x = START.x
  let z = START.z
  let y = START.y
  for (let i = 0; i < N; i++) {
    const h = heading(i)
    H[i] = h
    P[i * 3] = x
    P[i * 3 + 1] = y + kickers(i)
    P[i * 3 + 2] = z
    x += Math.sin(h)
    z -= Math.cos(h)
    y -= grade(i + 0.5)
  }
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1)
    const b = Math.min(N - 1, i + 1)
    let tx = P[b * 3] - P[a * 3]
    let ty = P[b * 3 + 1] - P[a * 3 + 1]
    let tz = P[b * 3 + 2] - P[a * 3 + 2]
    const tl = Math.hypot(tx, ty, tz) || 1
    tx /= tl
    ty /= tl
    tz /= tl
    // R = T x up, level; U = R x T.
    let rx = -tz
    let rz = tx
    const rl = Math.hypot(rx, rz) || 1
    rx /= rl
    rz /= rl
    T.set([tx, ty, tz], i * 3)
    R.set([rx, 0, rz], i * 3)
    U.set([-rz * ty, rz * tx - rx * tz, rx * ty], i * 3)
    K[i] = (H[b] - H[a]) / Math.max(1, b - a)
  }
}

// Frame at any s (linear between samples). out: { p, t, r, u, k } of {x, y, z}.
export function frameAt(s, out) {
  const c = Math.max(0, Math.min(N - 1.001, s))
  const i = Math.floor(c)
  const f = c - i
  const j = i * 3
  const lerp = (arr, o, v) => {
    v.x = arr[j] + (arr[j + 3] - arr[j]) * f
    v.y = arr[j + 1] + (arr[j + 4] - arr[j + 1]) * f
    v.z = arr[j + 2] + (arr[j + 5] - arr[j + 2]) * f
    if (o) {
      const l = Math.hypot(v.x, v.y, v.z) || 1
      v.x /= l
      v.y /= l
      v.z /= l
    }
  }
  lerp(P, false, out.p)
  lerp(T, true, out.t)
  lerp(R, true, out.r)
  lerp(U, true, out.u)
  out.k = K[i] + (K[i + 1] - K[i]) * f
  // Past either end of the samples, keep going straight.
  if (s < 0 || s > N - 1) {
    const d = s < 0 ? s : s - (N - 1)
    out.p.x += out.t.x * d
    out.p.y += out.t.y * d
    out.p.z += out.t.z * d
  }
  return out
}
export const makeFrame = () => ({ p: { x: 0, y: 0, z: 0 }, t: { x: 0, y: 0, z: -1 }, r: { x: 1, y: 0, z: 0 }, u: { x: 0, y: 1, z: 0 }, k: 0 })
export const heightAt = (s) => P[Math.max(0, Math.min(N - 1, Math.round(s))) * 3 + 1]
export const sampleCount = N
export const samplePos = (i, out) => {
  out.x = P[i * 3]
  out.y = P[i * 3 + 1]
  out.z = P[i * 3 + 2]
  return out
}

// --- Cross-section -------------------------------------------------------------------------
export const FLOOR = LANE.floorHalf
export const RW = LANE.wallRadius
export const PHI = LANE.wallAngle
export const AMAX = FLOOR + RW * PHI // arc length from the centre to the top of a wall
// Point of the cross-section at arc length a: local x (along R), y (along U), its
// outward normal (nx, ny) and slope angle phi (0 on the floor).
export function profile(a, out) {
  const s = a < 0 ? -1 : 1
  const m = Math.min(Math.abs(a), AMAX + 1)
  if (m <= FLOOR) {
    out.x = a
    out.y = 0
    out.nx = 0
    out.ny = 1
    out.phi = 0
  } else {
    const phi = (m - FLOOR) / RW
    out.x = s * (FLOOR + RW * Math.sin(phi))
    out.y = RW * (1 - Math.cos(phi))
    out.nx = -s * Math.sin(phi)
    out.ny = Math.cos(phi)
    out.phi = phi
  }
  return out
}

// World point on the surface at (s, a), lifted `lift` m along the surface normal.
const _f = makeFrame()
const _q = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
export function surfacePoint(s, a, lift, out, frame = frameAt(s, _f)) {
  const q = profile(a, _q)
  const lx = q.x + q.nx * lift
  const ly = q.y + q.ny * lift
  out.x = frame.p.x + frame.r.x * lx + frame.u.x * ly
  out.y = frame.p.y + frame.r.y * lx + frame.u.y * ly
  out.z = frame.p.z + frame.r.z * lx + frame.u.z * ly
  return out
}

// --- Sections ------------------------------------------------------------------------------
export function sectionAt(s) {
  let i = 0
  while (i + 1 < SLIDE_SECTIONS.length && s >= SLIDE_SECTIONS[i + 1].start) i++
  return i
}
export const sectionEnd = (i) => (i + 1 < SLIDE_SECTIONS.length ? SLIDE_SECTIONS[i + 1].start : LENGTH)
