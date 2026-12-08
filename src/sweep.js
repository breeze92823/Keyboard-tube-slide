import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

// Sweeps a 2D cross-section along a path that lies in the local YZ plane (water
// slides). Each sample has a position, the path tangent and an "up out of the
// surface" normal N = (0, -t.z, t.y) (the tangent turned 90 degrees). Every edge
// of the profile gets its own vertex strip, so the shell is smooth along the path
// and crisp across its corners.
export function sampleFrames(curve, n) {
  const frames = []
  let len = 0
  let prev = null
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const p = curve.getPointAt(t)
    const tan = curve.getTangentAt(t).normalize()
    const nrm = new Vector3(0, -tan.z, tan.y).normalize()
    if (prev) len += p.distanceTo(prev)
    frames.push({ p, n: nrm, s: len })
    prev = p
  }
  return { frames, length: len }
}

// profile: [[x, n], ...] closed polygon (or open with closed = false).
export function sweepProfile(frames, profile, closed = true) {
  const pos = []
  const uv = []
  const idx = []
  const edges = closed ? profile.length : profile.length - 1
  let base = 0
  for (let e = 0; e < edges; e++) {
    const a = profile[e]
    const b = profile[(e + 1) % profile.length]
    const elen = Math.hypot(b[0] - a[0], b[1] - a[1])
    for (const f of frames) {
      for (const [x, n] of [a, b]) {
        pos.push(x, f.p.y + f.n.y * n, f.p.z + f.n.z * n)
      }
      uv.push(0, f.s, elen, f.s)
    }
    for (let i = 0; i < frames.length - 1; i++) {
      const v = base + i * 2
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3)
    }
    base += frames.length * 2
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// A flat ribbon across x0..x1 lifted `lift` along the normal (the water surface).
// uv.x 0..1 across, uv.y in metres along the path.
export function sweepRibbon(frames, x0, x1, lift = 0.05) {
  const pos = []
  const uv = []
  const idx = []
  frames.forEach((f, i) => {
    pos.push(x0, f.p.y + f.n.y * lift, f.p.z + f.n.z * lift, x1, f.p.y + f.n.y * lift, f.p.z + f.n.z * lift)
    uv.push(0, f.s, 1, f.s)
    if (i < frames.length - 1) {
      const v = i * 2
      idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2)
    }
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
