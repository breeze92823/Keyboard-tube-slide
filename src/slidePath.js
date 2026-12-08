import { HUB, LANE, WORLDS } from './config.js'

// A world's slide: its centreline and cross-section, shared by the geometry and the ride.
// s = metres down the slide from its mouth; a = arc length across the cross-section (0 = centre,
// + = rider's right). The path is sampled once every metre: position P, tangent T, right R
// (level, unless a loop-the-loop tips it), up U, and the heading's curvature K (+ = turning
// right). Pure maths, no three.js. createPath(world) builds one; the module-level exports are
// World 1's (the hub and older code use them).
//   shape 'wiggle': a lazy winding run downhill, curvier and steeper the further it goes
//   shape 'spiral': a steep corkscrew of radius `radius` round a centre point
//   shape 'loops':  rolling dunes with vertical loop-the-loops at `loops` [[s, radius]]

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Each section boundary gets a kicker (a hump up to its lip) and a drop after it, so the tube
// flies off the lip, through the arch, and lands lower down.
export const KICK_UP = 1.1
export const KICK_DROP = 3.2

const FLOOR_HALF = LANE.floorHalf
const RW_ = LANE.wallRadius
const PHI_ = LANE.wallAngle
const AMAX_ = FLOOR_HALF + RW_ * PHI_

export function createPath(world) {
  const LENGTH = world.length
  const sections = world.sections
  const N = Math.ceil(LENGTH) + 2
  const P = new Float32Array(N * 3)
  const T = new Float32Array(N * 3)
  const R = new Float32Array(N * 3)
  const U = new Float32Array(N * 3)
  const K = new Float32Array(N)
  const H = new Float32Array(N) // heading
  const START = { ...world.origin }
  const flat = world.flat ?? 40
  const len = LENGTH
  const loops = (world.loops ?? []).map(([s, r]) => ({ s, r, L: 2 * Math.PI * r, w: 2 * AMAX_ + 7 }))
  // Distance not counting the loops ridden so far: heading and grade hold still through a loop.
  const flatS = (s) => {
    let x = s
    for (const l of loops) x -= Math.max(0, Math.min(l.L, s - l.s))
    return x
  }

  // Heading (rad, 0 = -Z) and downhill grade per metre.
  let heading
  let grade
  if (world.shape === 'spiral') {
    const r = world.radius ?? 70
    heading = (s) => {
      // Straight out of the lobby, then easing into a constant right-hand turn.
      const x = Math.max(0, s - flat)
      const ramp = 60
      return x < ramp ? (x * x) / (2 * ramp * r) : (x - ramp / 2) / r
    }
    grade = (s) => smooth(flat - 10, flat + 40, s) * (0.13 + 0.025 * Math.sin(s / 90) + 0.03 * smooth(len * 0.4, len, s))
  } else if (world.shape === 'loops') {
    heading = (s) => {
      const amp = smooth(flat + 8, flat + 140, s) * (0.7 + 0.5 * smooth(0, len, s))
      return amp * (0.5 * Math.sin(s / 170 + 0.8) + 0.3 * Math.sin(s / 71 + 2.1))
    }
    grade = (s) => smooth(flat - 10, flat + 40, s) * (0.08 + 0.05 * Math.sin(s / 60) + 0.02 * Math.sin(s / 23) + 0.03 * smooth(0, len, s))
  } else {
    // World 1: gentle and nearly straight at the top, curvier and steeper toward the bottom.
    heading = (s) => {
      const amp = smooth(flat + 8, flat + 110, s) * (0.55 + 0.75 * smooth(400, len, s))
      return amp * (0.55 * Math.sin(s / 190 + 0.3) + 0.36 * Math.sin(s / 83 + 1.3) + 0.14 * Math.sin(s / 41 + 0.4))
    }
    grade = (s) => smooth(flat - 20, flat + 50, s) * (0.07 + 0.04 * Math.sin(s / 140 + 0.5) + 0.025 * Math.sin(s / 53) + 0.035 * smooth(600, len, s))
  }
  // The loop (if any) at s: progress 0..1, else -1.
  const loopAt = (s) => {
    for (const l of loops) if (s >= l.s && s < l.s + l.L) return { l, u: (s - l.s) / l.L }
    return null
  }
  // Grade fades out round a loop so it enters and leaves level.
  const loopCalm = (s) => {
    let k = 1
    for (const l of loops) k *= 1 - smooth(l.s - 50, l.s - 10, s) * (1 - smooth(l.s + l.L + 10, l.s + l.L + 50, s))
    return k
  }
  function kickers(s) {
    let y = 0
    for (let i = 1; i < sections.length; i++) {
      const b = sections[i].start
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
    let lat = 0 // sideways drift through loops, so the way out passes beside the way in
    for (let i = 0; i < N; i++) {
      const h = heading(flatS(i))
      H[i] = h
      P[i * 3] = x
      P[i * 3 + 1] = y + kickers(i)
      P[i * 3 + 2] = z
      const fx = Math.sin(h)
      const fz = -Math.cos(h)
      const lp = loopAt(i + 0.5)
      if (lp) {
        // Round a vertical circle: forward x cos, up x sin, drifting sideways as it goes.
        const a = lp.u * Math.PI * 2
        const dl = (lp.l.w / lp.l.L) * (0.5 - 0.5 * Math.cos(a)) * 2
        x += fx * Math.cos(a) + Math.cos(h) * dl
        z += fz * Math.cos(a) + Math.sin(h) * dl
        y += Math.sin(a)
        lat += dl
      } else {
        x += fx
        z += fz
        y -= grade(flatS(i + 0.5)) * loopCalm(i + 0.5)
      }
    }
    void lat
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
      // R: level, square to the heading (so it stays defined going up a loop), then squared to T.
      let rx = Math.cos(H[i])
      let rz = Math.sin(H[i])
      let ry = 0
      const d = rx * tx + rz * tz
      rx -= tx * d
      ry -= ty * d
      rz -= tz * d
      const rl = Math.hypot(rx, ry, rz) || 1
      rx /= rl
      ry /= rl
      rz /= rl
      T.set([tx, ty, tz], i * 3)
      R.set([rx, ry, rz], i * 3)
      // U = R x T.
      U.set([ry * tz - rz * ty, rz * tx - rx * tz, rx * ty - ry * tx], i * 3)
      K[i] = (H[b] - H[a]) / Math.max(1, b - a)
    }
  }

  // Frame at any s (linear between samples). out: { p, t, r, u, k } of {x, y, z}.
  function frameAt(s, out) {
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

  // World point on the surface at (s, a), lifted `lift` m along the surface normal.
  const _f = makeFrame()
  const _q = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
  function surfacePoint(s, a, lift, out, frame = frameAt(s, _f)) {
    const q = profile(a, _q)
    const lx = q.x + q.nx * lift
    const ly = q.y + q.ny * lift
    out.x = frame.p.x + frame.r.x * lx + frame.u.x * ly
    out.y = frame.p.y + frame.r.y * lx + frame.u.y * ly
    out.z = frame.p.z + frame.r.z * lx + frame.u.z * ly
    return out
  }

  function sectionAt(s) {
    let i = 0
    while (i + 1 < sections.length && s >= sections[i + 1].start) i++
    return i
  }
  const sectionEnd = (i) => (i + 1 < sections.length ? sections[i + 1].start : LENGTH)
  // The loop round s (or null): { s, r, L }.
  const inLoop = (s, pad = 0) => loops.find((l) => s > l.s - pad && s < l.s + l.L + pad) ?? null
  // Where the end portal stands, and the furthest a run may stop short of it.
  const portalS = LENGTH - 34

  return {
    world,
    LENGTH,
    START,
    sections,
    loops,
    portalS,
    maxRun: LENGTH - 40,
    frameAt,
    makeFrame,
    heightAt: (s) => P[Math.max(0, Math.min(N - 1, Math.round(s))) * 3 + 1],
    sampleCount: N,
    samplePos(i, out) {
      out.x = P[i * 3]
      out.y = P[i * 3 + 1]
      out.z = P[i * 3 + 2]
      return out
    },
    FLOOR: FLOOR_HALF,
    RW: RW_,
    PHI: PHI_,
    AMAX: AMAX_,
    profile,
    surfacePoint,
    sectionAt,
    sectionEnd,
    inLoop,
    // Run distance (m) for a Slide amount: straight lines between the world's knots in log10.
    distanceFor(slide) {
      const k = world.knots
      const x = Math.log10(1 + Math.max(0, slide))
      let d = k[0][1]
      if (x > k[0][0]) {
        d = k.at(-1)[1]
        for (let i = 1; i < k.length; i++) {
          if (x <= k[i][0]) {
            d = k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (x - k[i - 1][0])) / (k[i][0] - k[i - 1][0])
            break
          }
        }
      }
      return Math.min(LENGTH - 40, d)
    },
    // Slide needed for a distance (the inverse, for the "next goal" HUD).
    slideFor(d) {
      const k = world.knots
      if (d <= k[0][1]) return 0
      for (let i = 1; i < k.length; i++) {
        if (d <= k[i][1]) return Math.pow(10, k[i - 1][0] + ((k[i][0] - k[i - 1][0]) * (d - k[i - 1][1])) / (k[i][1] - k[i - 1][1])) - 1
      }
      return Math.pow(10, k.at(-1)[0]) - 1
    },
  }
}

export const makeFrame = () => ({ p: { x: 0, y: 0, z: 0 }, t: { x: 0, y: 0, z: -1 }, r: { x: 1, y: 0, z: 0 }, u: { x: 0, y: 1, z: 0 }, k: 0 })

// --- Cross-section -------------------------------------------------------------------------
export const FLOOR = FLOOR_HALF
export const RW = RW_
export const PHI = PHI_
export const AMAX = AMAX_ // arc length from the centre to the top of a wall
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

// --- Every world's path (built once, on first use) ------------------------------------------
const paths = []
export const pathFor = (i) => (paths[i] ||= createPath(WORLDS[i]))

// World 1, for the code that only knows the one slide.
const W1 = pathFor(0)
export const LENGTH = W1.LENGTH
export const START = W1.START
export const frameAt = W1.frameAt
export const heightAt = W1.heightAt
export const sampleCount = W1.sampleCount
export const samplePos = W1.samplePos
export const surfacePoint = W1.surfacePoint
export const sectionAt = W1.sectionAt
export const sectionEnd = W1.sectionEnd
void HUB
