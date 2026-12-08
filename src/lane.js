import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  CatmullRomCurve3,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import './slide.css'
import { BOOST, COARSE_POINTER, HUB, LANE, MILESTONES, WORLDS } from './config.js'
import { legoBox, legoMat } from './lego.js'
import { put } from './propkit.js'
import { createEmitter } from './particles.js'
import { player, resetPlayer } from './player.js'
import { syncYawToPlayer } from './camera.js'
import { inputState } from './input.js'
import { S, addSlide, addWins, bestIn, finishRun, gainPerTick, grant, markReached, reachedIn, setting, unlockWorld, winsMultiplier } from './state.js'
import { vibrate } from './feedback.js'
import { burst3d, RAINBOW } from './fx3d.js'
import { sfx, setSlideLoop } from './audio/index.js'
import * as ride from './audio/slideSfx.js'
import { short, commas } from './format.js'
import { floatText } from './interact.js'
import { tubeThumb } from './thumbs.js'
import { flash } from './juice.js'
import { AMAX, FLOOR, PHI, makeFrame, pathFor, profile } from './slidePath.js'
import { buildSlideWorld } from './slideWorld.js'

// One world's slide (buildLane(scene, worldIndex, hooks); World 1 is the Slide Zone out of the
// hub's north wall). Walk into the slide's mouth (or switch on Autoslide) and the tube launches
// down a winding keyboard slide. How far it goes is decided by Slide (training, the world's
// `knots`); with enough Slide it reaches the end and flies through the portal into the next
// world (hooks.onPortal). The ride in between is the fun part:
//  - steer left/right (A/D, arrows, joystick); curves throw the tube up the outside
//    wall, gravity pulls it back, lips bounce it off
//  - every key under the tube sinks and springs back up with a clack
//  - Slide rings to grab (worth more, and harder to line up, further down), boost pads
//    that surge the tube and raise the run's Wins, kicker jumps through each section's
//    arch (a beat of slow-mo), Wins paid at each arch, a reward the first time into each
//    section and at every 250 m milestone, "NEW BEST" past your record, loop-the-loops
//  - a chase camera that leans into curves, widens with speed and shakes on impacts,
//    speed lines and spray, then a slow orbit while the result shows.
const PITCH = LANE.keyPitch
const COLS = Math.floor((2 * (AMAX - 0.55)) / PITCH) | 1 // odd: one column on the centre line
const CHUNK_ROWS = 40
const KEY_DRAW = COARSE_POINTER ? LANE.keyDrawTouch : LANE.keyDraw
const LIMIT = AMAX - 0.95 // furthest the tube's centre gets up a wall
const SIT = LANE.keyHeight + 0.02 // feet above the surface, riding on the key tops
const tmpC = new Color()
const WHITE = new Color('#ffffff')

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const hash = (a, b) => {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// --- Keycap atlas: 8 x 8 cells of letters on keycap tops (sides use a cell's grey rim) ----
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789;,./?!@#&*+=<>'
function paintKeyAtlas() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')
  const draw = () => {
    for (let i = 0; i < 64; i++) {
      const x = (i % 8) * 64
      const y = Math.floor(i / 8) * 64
      g.fillStyle = '#aeb4cc'
      g.fillRect(x, y, 64, 64)
      const grad = g.createRadialGradient(x + 30, y + 26, 4, x + 32, y + 32, 40)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(0.75, '#f1f3fb')
      grad.addColorStop(1, '#d6dbec')
      g.fillStyle = grad
      g.beginPath()
      g.roundRect(x + 6, y + 6, 52, 52, 9)
      g.fill()
      if (i < GLYPHS.length) {
        g.fillStyle = '#141826'
        g.font = '700 34px Fredoka, "Arial Black", sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(GLYPHS[i], x + 32, y + 34)
      }
    }
  }
  draw()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  document.fonts?.load?.('700 34px Fredoka').then(() => {
    draw()
    t.needsUpdate = true
  })
  return t
}
// A keycap: a box with a tapered top. The top face shows its atlas cell; the sides
// all sample the cell's grey border.
function keycapGeometry() {
  const g = new BoxGeometry(1, 1, 1)
  const p = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.84, p.getY(i), p.getZ(i) * 0.84)
    const face = Math.floor(i / 4)
    if (face !== 2) uv.setXY(i, 0.5, 0.04)
  }
  g.computeVertexNormals()
  return g
}
function keyMaterial() {
  const m = new MeshStandardMaterial({ map: paintKeyAtlas(), roughness: 0.38, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(aCell, 8.0), 7.0 - floor(aCell / 8.0)) + vMapUv) / 8.0;')
  }
  return m
}

// --- Slide ring (the Slide currency icon): a blue/white swirl donut ---------------------------
function ringMaterial() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 32
  const g = c.getContext('2d')
  g.fillStyle = '#1f8cff'
  g.fillRect(0, 0, 128, 32)
  g.fillStyle = '#ffffff'
  for (let i = -2; i < 10; i++) {
    g.beginPath()
    g.moveTo(i * 16, 0)
    g.lineTo(i * 16 + 7, 0)
    g.lineTo(i * 16 + 7 + 14, 32)
    g.lineTo(i * 16 + 14, 32)
    g.fill()
  }
  g.fillStyle = '#0b4fc4'
  g.fillRect(0, 26, 128, 6)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return new MeshStandardMaterial({ map: t, roughness: 0.25, metalness: 0.05, emissive: '#2a7bff', emissiveIntensity: 0.45 })
}

// --- Trophy (section Wins) --------------------------------------------------------------------
function trophyMesh(mat) {
  const pts = [[0, 0], [0.42, 0], [0.42, 0.1], [0.14, 0.18], [0.1, 0.5], [0.22, 0.6], [0.5, 0.75], [0.55, 1.25], [0.5, 1.3], [0, 1.0]].map(([x, y]) => new Vector2(x, y))
  const g = new Group()
  const cup = new Mesh(new LatheGeometry(pts, 14), mat)
  g.add(cup)
  for (const s of [-1, 1]) {
    const h = new Mesh(new TorusGeometry(0.22, 0.06, 6, 12, Math.PI * 1.2), mat)
    h.position.set(s * 0.55, 1.0, 0)
    h.rotation.z = s > 0 ? -Math.PI * 0.6 : Math.PI * 1.6
    g.add(h)
  }
  return g
}

// --- Water jets on the terrace beside the mouth (kept from the first lane) --------------------
function waterJet(root, x, z, side) {
  const y = HUB.wallHeight
  const curve = new CatmullRomCurve3([new Vector3(x + side * 3, y - 0.2, z), new Vector3(x + side * 2.6, y + 2.2, z), new Vector3(x + side * 0.8, y + 3.4, z), new Vector3(x - side * 0.4, y + 2.8, z)])
  const pipe = new Mesh(new TubeGeometry(curve, 24, 0.7, 14), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }))
  pipe.castShadow = true
  root.add(pipe)
  const nozzle = new Mesh(new CylinderGeometry(0.85, 0.75, 0.7, 16), new MeshStandardMaterial({ color: '#1fc8ff', roughness: 0.25, emissive: '#0a6aa0', emissiveIntensity: 0.3 }))
  nozzle.position.set(x - side * 0.5, y + 2.7, z)
  nozzle.rotation.z = side * 1.2
  root.add(nozzle)
  put(root, legoBox(2.6, 1.2, 2.6), legoMat('#ffffff'), x + side * 3, y + 0.6, z)
  createEmitter(root, {
    boxes: [{ x: x - side * 0.9, y: y + 2.6, z, sx: 0.25, sy: 0.25, sz: 0.25 }],
    count: 110,
    life: 1.25,
    velocity: [-side * 7.2, 6.5, 0],
    spread: [1.0, 1.0, 0.7],
    gravity: 15,
    size: 0.55,
    grow: 1.6,
    color: '#dff7ff',
    intensity: 1.5,
    opacity: 0.85,
    seed: Math.round(z * 3 + side * 11),
  })
  return { x: x - side * 4, y: 1, z }
}

// hooks: { home() -> { x, y, z, facing } where a finished run puts the player back,
//          onPortal(worldIndex, { first }) after flying through the end portal }
// The pop-ups, result card, speed lines and vignette: one set shared by every world's lane.
let ui = null
function sharedUi() {
  if (ui) return ui
  const pop = document.createElement('div')
  pop.className = 'sb-pop'
  document.body.append(pop)
  const result = document.createElement('div')
  result.className = 'run-result'
  result.hidden = true
  document.body.append(result)
  const lines = document.createElement('canvas')
  lines.className = 'speedlines'
  document.body.append(lines)
  const vignette = document.createElement('div')
  vignette.className = 'speed-vignette'
  document.body.append(vignette)
  ui = { pop, result, lines, lctx: lines.getContext('2d'), vignette }
  return ui
}

export function buildLane(scene, wi = 0, hooks = {}) {
  const W = WORLDS[wi]
  const P = pathFor(wi)
  const { LENGTH, START, frameAt, surfacePoint, sectionAt, sectionEnd } = P
  const SLIDE_SECTIONS = P.sections
  const ROWS = Math.floor(LENGTH / PITCH)
  const world = buildSlideWorld(scene, P)
  const root = new Group()
  scene.add(root)
  const jets = wi === 0 ? [-1, 1].flatMap((side) => [waterJet(root, side * (HUB.laneHalf + 2.6), START.z - 12, side), waterJet(root, side * (HUB.laneHalf + 2.6), START.z - 40, side)]) : []
  // The mouth's frame: a rider launches from where they walked in across it.
  const f0 = frameAt(0, makeFrame())

  // --- Keys (built in chunks as they come into range) ------------------------------------
  const keyGeo = keycapGeometry()
  const keyMat = keyMaterial()
  const chunks = new Array(Math.ceil(ROWS / CHUNK_ROWS)).fill(null)
  const f = makeFrame()
  const q = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
  const m4 = new Matrix4()
  const colA = (c) => (c - (COLS - 1) / 2) * PITCH
  function keyMatrix(row, c, press, out) {
    const s = (row + 0.5) * PITCH
    frameAt(s, f)
    profile(colA(c), q)
    const side = colA(c) < 0 ? -1 : 1
    // Axes: across the surface, out of it, along it.
    const txl = q.phi === 0 ? 1 : Math.cos(q.phi)
    const tyl = q.phi === 0 ? 0 : side * Math.sin(q.phi)
    const xx = f.r.x * txl + f.u.x * tyl
    const xy = f.r.y * txl + f.u.y * tyl
    const xz = f.r.z * txl + f.u.z * tyl
    const yx = f.r.x * q.nx + f.u.x * q.ny
    const yy = f.r.y * q.nx + f.u.y * q.ny
    const yz = f.r.z * q.nx + f.u.z * q.ny
    const zx = xy * yz - xz * yy
    const zy = xz * yx - xx * yz
    const zz = xx * yy - xy * yx
    const rise = smooth(0, 6, s) // keys grow out of the floor at the mouth
    const h = Math.max(0.04, LANE.keyHeight * rise - press * LANE.keyPress)
    const k = LANE.keySize
    const px = f.p.x + f.r.x * q.x + f.u.x * q.y + yx * (h / 2)
    const py = f.p.y + f.r.y * q.x + f.u.y * q.y + yy * (h / 2)
    const pz = f.p.z + f.r.z * q.x + f.u.z * q.y + yz * (h / 2)
    out.set(xx * k, yx * h, zx * k, px, xy * k, yy * h, zy * k, py, xz * k, yz * h, zz * k, pz, 0, 0, 0, 1)
    return out
  }
  function buildChunk(ci) {
    const r0 = ci * CHUNK_ROWS
    const r1 = Math.min(ROWS, r0 + CHUNK_ROWS)
    const n = (r1 - r0) * COLS
    // Per-instance letter: the geometry is tiny, so each chunk gets its own copy to carry it.
    const geo = keyGeo.clone()
    const cells = new Float32Array(n)
    geo.setAttribute('aCell', new InstancedBufferAttribute(cells, 1))
    const mesh = new InstancedMesh(geo, keyMat, n)
    let i = 0
    for (let r = r0; r < r1; r++) {
      const s = (r + 0.5) * PITCH
      const sec = SLIDE_SECTIONS[sectionAt(s)]
      for (let c = 0; c < COLS; c++) {
        mesh.setMatrixAt(i, keyMatrix(r, c, 0, m4))
        // Waves of section-coloured keys across white ones, a few random strays.
        const wave = Math.sin(r * 0.21 + Math.sin(r * 0.045) * 4 + c * 0.55)
        const coloured = wave > 0.45 || hash(r, c) < 0.07
        tmpC.copy(coloured ? tmpC.set(sec.key) : WHITE)
        if (coloured && sec.glow && sec.id === 'lava') tmpC.multiplyScalar(1.25)
        mesh.setColorAt(i, tmpC)
        cells[i] = Math.floor(hash(c + 7, r * 3) * GLYPHS.length)
        i++
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    root.add(mesh)
    chunks[ci] = { mesh, r0 }
    return chunks[ci]
  }
  function showKeys(focus) {
    const lo = Math.floor(Math.max(0, focus - 30) / (CHUNK_ROWS * PITCH))
    const hi = Math.floor(Math.min(LENGTH, focus + KEY_DRAW) / (CHUNK_ROWS * PITCH))
    // At most two new chunks a frame (nearest first), so top speed never stalls a frame.
    let builds = 2
    for (let ci = lo; ci <= hi && builds > 0; ci++) {
      if (!chunks[ci]) {
        buildChunk(ci)
        builds--
      }
    }
    for (let ci = 0; ci < chunks.length; ci++) if (chunks[ci]) chunks[ci].mesh.visible = ci >= lo && ci <= hi
  }
  // Pressed keys: a spring per key toward 1 (under the tube) or 0, so they bounce back up.
  const pressed = new Map() // id -> { r, c, p, v, under }
  let frameId = 0
  function pressAt(s, a, radS, radA, hard = 1) {
    const r0 = Math.max(0, Math.floor((s - radS) / PITCH))
    const r1 = Math.min(ROWS - 1, Math.floor((s + radS) / PITCH))
    const c0 = Math.max(0, Math.round((a - radA) / PITCH + (COLS - 1) / 2))
    const c1 = Math.min(COLS - 1, Math.round((a + radA) / PITCH + (COLS - 1) / 2))
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const id = r * COLS + c
        let k = pressed.get(id)
        if (!k) pressed.set(id, (k = { r, c, p: 0, v: 0, under: 0 }))
        k.under = frameId
        if (hard > 1) k.v += 9 * hard
      }
    }
  }
  const dirty = new Set()
  function updateKeys(dt) {
    for (const [id, k] of pressed) {
      const target = k.under === frameId ? 1 : 0
      // Stiff, slightly under-damped: down fast, pop back up with a wobble.
      k.v += ((target - k.p) * 900 - k.v * 26) * dt
      k.p += k.v * dt
      const ch = chunks[Math.floor(k.r / CHUNK_ROWS)]
      if (ch) {
        ch.mesh.setMatrixAt((k.r - ch.r0) * COLS + k.c, keyMatrix(k.r, k.c, clamp(k.p, -0.25, 1.15), m4))
        dirty.add(ch)
      }
      if (target === 0 && Math.abs(k.p) < 0.004 && Math.abs(k.v) < 0.05) {
        if (ch) ch.mesh.setMatrixAt((k.r - ch.r0) * COLS + k.c, keyMatrix(k.r, k.c, 0, m4))
        pressed.delete(id)
      }
    }
    for (const ch of dirty) ch.mesh.instanceMatrix.needsUpdate = true
    dirty.clear()
  }

  // --- Slide rings ----------------------------------------------------------------------------
  // Patterns get harder down the slide: straight lines near the top, zig-zags and wall rides
  // (up the outside of curves) further down. Through a loop they run down its middle.
  const rings = []
  {
    let seed = 1 + wi * 1000
    const rnd = () => hash(seed++, 77)
    const flat = W.flat ?? 40
    for (let s = Math.min(44, flat); s < P.portalS - 30; s += LANE.ringEvery * (0.8 + rnd() * 0.4)) {
      if (SLIDE_SECTIONS.some((sec, i) => i > 0 && s > sec.start - 30 && s < sec.start + 50)) continue
      frameAt(s, f)
      const hard = s / LENGTH
      const loop = P.inLoop(s + 8, 4)
      let kind
      if (loop) kind = 4
      else if (Math.abs(f.k) > 0.005 && rnd() < 0.35 + hard * 0.6) kind = 3
      else {
        const x = rnd() * (1.8 + hard)
        kind = x < 1 - hard * 0.6 ? 0 : x < 1.6 ? 1 : 2
      }
      const a0 = (rnd() - 0.5) * (4 + hard * 5)
      for (let k = 0; k < 5; k++) {
        let a = a0
        if (kind === 1) a = (rnd() < 0.5 ? -1 : 1) * (-3.5 + k * 1.75)
        else if (kind === 2) a = Math.sin(k * (1.1 + hard) + a0) * (3 + hard * 2.5)
        else if (kind === 3) a = -Math.sign(f.k) * (FLOOR + 1.2 + k * 0.45) // up the outside wall
        else if (kind === 4) a = 0
        rings.push({ s: s + k * (kind === 4 ? 6 : 3.2), a, taken: false, p: new Vector3(), n: new Vector3() })
      }
    }
    rings.sort((a, b) => a.s - b.s)
  }
  const ringMesh = new InstancedMesh(new TorusGeometry(0.62, 0.24, 8, 18), ringMaterial(), rings.length)
  ringMesh.frustumCulled = false // spans the whole slide; rings out of range are scaled to nothing
  root.add(ringMesh)
  const quat = new Quaternion()
  const yAxis = new Vector3()
  const zAxis = new Vector3()
  const xAxis = new Vector3()
  const scl = new Vector3()
  for (const r of rings) {
    frameAt(r.s, f)
    profile(r.a, q)
    surfacePoint(r.s, r.a, LANE.keyHeight + 1.05, r.p, f)
    r.n.set(f.r.x * q.nx + f.u.x * q.ny, f.r.y * q.nx + f.u.y * q.ny, f.r.z * q.nx + f.u.z * q.ny)
    r.t = new Vector3(f.t.x, f.t.y, f.t.z)
  }
  const spinQ0 = new Quaternion()
  const ringPos = new Vector3()
  function ringMatrix(i, t, show = true) {
    const r = rings[i]
    if (r.taken || !show) return m4.makeScale(0, 0, 0).setPosition(r.p)
    // Stands on edge across the slide (ride through it), spinning about the surface normal.
    yAxis.copy(r.n)
    zAxis.copy(r.t)
    xAxis.crossVectors(yAxis, zAxis).normalize()
    zAxis.crossVectors(xAxis, yAxis)
    m4.makeBasis(xAxis, yAxis, zAxis)
    quat.setFromRotationMatrix(m4)
    quat.premultiply(spinQ0.setFromAxisAngle(r.n, t * 3 + i * 0.7))
    scl.setScalar(1)
    ringPos.copy(r.p).addScaledVector(r.n, Math.sin(t * 3 + i) * 0.15)
    return m4.compose(ringPos, quat, scl)
  }
  const RING_RANGE = 260
  const resetRings = () => {
    for (let i = 0; i < rings.length; i++) {
      rings[i].taken = false
      ringMesh.setMatrixAt(i, ringMatrix(i, i * 0.37, rings[i].s < RING_RANGE))
    }
    ringMesh.instanceMatrix.needsUpdate = true
  }
  resetRings()
  let ringLo = 0 // first ring not yet behind the rider

  // --- Boost pads: glowing chevrons lying on the keys ------------------------------------------
  // Near the top they sit in the middle; further down they move out, up the walls and round
  // the outside of curves, so hitting them takes steering.
  const pads = []
  {
    let seed = 7 + wi * 31
    const rnd = () => hash(seed++, 313)
    for (let s = (W.flat ?? 40) + 40; s < P.portalS - 40; s += BOOST.every * (0.75 + rnd() * 0.5)) {
      if (SLIDE_SECTIONS.some((sec, i) => i > 0 && s > sec.start - 40 && s < sec.start + 40)) continue
      if (P.inLoop(s, 15)) continue
      frameAt(s, f)
      const hard = s / LENGTH
      let a = (rnd() - 0.5) * (2 + hard * 7)
      if (Math.abs(f.k) > 0.005 && rnd() < hard) a = -Math.sign(f.k) * (FLOOR + 0.8 + rnd() * 1.6)
      pads.push({ s, a: clamp(a, -LIMIT + 0.4, LIMIT - 0.4), used: false })
    }
  }
  const padTex = (() => {
    const c = document.createElement('canvas')
    c.width = 64
    c.height = 128
    const g = c.getContext('2d')
    g.clearRect(0, 0, 64, 128)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (let k = 0; k < 2; k++) {
      const y = 22 + k * 64
      g.strokeStyle = 'rgba(255,255,255,1)'
      g.lineWidth = 16
      g.beginPath()
      g.moveTo(10, y + 30)
      g.lineTo(32, y)
      g.lineTo(54, y + 30)
      g.stroke()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.wrapT = 1000 // RepeatWrapping
    return t
  })()
  const padGeo = new BoxGeometry(1, 1, 1)
  // Only the top face draws the chevrons; the rest is the glow colour.
  const padMat = new MeshStandardMaterial({ color: '#ffd21c', map: padTex, emissive: '#ffb000', emissiveMap: padTex, emissiveIntensity: 1.6, transparent: true, roughness: 0.3 })
  const padMesh = new InstancedMesh(padGeo, padMat, Math.max(1, pads.length))
  padMesh.count = pads.length
  {
    const xx = new Vector3()
    const yy = new Vector3()
    const zz = new Vector3()
    pads.forEach((pd, i) => {
      frameAt(pd.s, f)
      profile(pd.a, q)
      const side = pd.a < 0 ? -1 : 1
      const txl = q.phi === 0 ? 1 : Math.cos(q.phi)
      const tyl = q.phi === 0 ? 0 : side * Math.sin(q.phi)
      xx.set(f.r.x * txl + f.u.x * tyl, f.r.y * txl + f.u.y * tyl, f.r.z * txl + f.u.z * tyl)
      yy.set(f.r.x * q.nx + f.u.x * q.ny, f.r.y * q.nx + f.u.y * q.ny, f.r.z * q.nx + f.u.z * q.ny)
      zz.crossVectors(xx, yy).negate() // points down the slide
      const pos = surfacePoint(pd.s, pd.a, LANE.keyHeight + 0.06, new Vector3(), f)
      m4.set(xx.x * 2.4, yy.x * 0.1, zz.x * 3.4, pos.x, xx.y * 2.4, yy.y * 0.1, zz.y * 3.4, pos.y, xx.z * 2.4, yy.z * 0.1, zz.z * 3.4, pos.z, 0, 0, 0, 1)
      padMesh.setMatrixAt(i, m4)
    })
  }
  padMesh.instanceMatrix.needsUpdate = true
  padMesh.computeBoundingSphere()
  padMesh.frustumCulled = false
  root.add(padMesh)
  let padLo = 0

  // --- Trophies that burst out at a section arch ----------------------------------------------
  const goldMat = new MeshStandardMaterial({ color: '#ffc21c', metalness: 0.8, roughness: 0.25, emissive: '#7a4a00', emissiveIntensity: 0.4 })
  const trophies = Array.from({ length: 10 }, () => {
    const m = trophyMesh(goldMat)
    m.visible = false
    root.add(m)
    return { m, life: 0, v: new Vector3() }
  })
  function trophyBurst(p, fr) {
    trophies.forEach((t, i) => {
      const ang = (i / trophies.length) * Math.PI * 2
      t.m.visible = true
      t.m.position.set(p.x + fr.t.x * 5, p.y + 1.5, p.z + fr.t.z * 5) // ahead of the tube, away from the camera
      t.v.set(Math.cos(ang) * 6 + fr.t.x * (12 + run.v * 0.9), 7 + Math.random() * 5, Math.sin(ang) * 6 + fr.t.z * (12 + run.v * 0.9))
      t.life = 1.4 + Math.random() * 0.4
      t.m.scale.setScalar(0.01)
      t.spin = (Math.random() - 0.5) * 12
    })
  }
  function updateTrophies(dt) {
    for (const t of trophies) {
      if (t.life <= 0) continue
      t.life -= dt
      t.v.y -= 14 * dt
      t.m.position.addScaledVector(t.v, dt)
      t.m.rotation.y += t.spin * dt
      const k = t.life > 1.2 ? 1 - (t.life - 1.2) / 0.4 : Math.min(1, t.life * 2)
      t.m.scale.setScalar(Math.max(0.01, k * 0.9))
      if (t.life <= 0) t.m.visible = false
    }
  }

  // --- Best-distance gate -----------------------------------------------------------------------
  const bestGate = new Group()
  {
    const pole = new CylinderGeometry(0.3, 0.3, 9, 10)
    const mat = new MeshStandardMaterial({ color: '#ffe14a', emissive: '#ffb000', emissiveIntensity: 0.6 })
    for (const s of [-1, 1]) {
      const p = new Mesh(pole, mat)
      p.position.set(s * (AMAX + 0.6), 4.5, 0)
      bestGate.add(p)
    }
    const banner = new Mesh(new BoxGeometry(2 * AMAX + 1.2, 1.6, 0.25), new MeshStandardMaterial({ color: '#ff3b8a', emissive: '#ff3b8a', emissiveIntensity: 0.35 }))
    banner.position.y = 8.6
    bestGate.add(banner)
  }
  const bestText = document.createElement('canvas')
  bestText.width = 512
  bestText.height = 64
  const bestTex = new CanvasTexture(bestText)
  bestTex.colorSpace = SRGBColorSpace
  const bestFace = new Mesh(new BoxGeometry(2 * AMAX, 1.3, 0.05), new MeshStandardMaterial({ map: bestTex, transparent: true, emissive: '#ffffff', emissiveMap: bestTex, emissiveIntensity: 0.5 }))
  bestFace.position.set(0, 8.6, 0.16)
  bestGate.add(bestFace)
  root.add(bestGate)
  let gateAt = -1
  function placeBest() {
    const d = Math.round(Math.min(bestIn(wi), P.maxRun - 1))
    if (d === gateAt) return
    gateAt = d
    bestGate.visible = d > 40
    if (!bestGate.visible) return
    const g = bestText.getContext('2d')
    g.clearRect(0, 0, 512, 64)
    g.font = '700 44px Fredoka, "Arial Black", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 8
    g.strokeStyle = '#3a0020'
    g.strokeText(`BEST ${commas(d)}m`, 256, 34)
    g.fillStyle = '#ffffff'
    g.fillText(`BEST ${commas(d)}m`, 256, 34)
    bestTex.needsUpdate = true
    if (P.inLoop(d, 12)) {
      bestGate.visible = false
      return
    }
    const fr = frameAt(d, makeFrame())
    bestGate.position.set(fr.p.x, fr.p.y, fr.p.z)
    const tl = Math.hypot(fr.t.x, fr.t.z) || 1
    m4.makeBasis(new Vector3(fr.r.x, 0, fr.r.z), new Vector3(0, 1, 0), new Vector3(-fr.t.x / tl, 0, -fr.t.z / tl))
    bestGate.quaternion.setFromRotationMatrix(m4)
  }
  placeBest()

  // --- HUD ------------------------------------------------------------------------------------
  const hud = document.createElement('div')
  hud.className = 'slide-hud'
  hud.hidden = true
  hud.innerHTML = `<div class="sb-bar">${SLIDE_SECTIONS.map((s) => `<div class="sb-cell" style="--a:${s.bar[0]};--b:${s.bar[1]}"><span class="ot">${s.name}</span></div>`).join('')}<div class="sb-best" title="Best"></div><div class="sb-rivals"></div><div class="sb-me"><img alt=""></div></div><div class="sb-dist ot">0m</div><div class="sb-wins ot">+0 Wins</div><div class="sb-bonus ot" hidden></div>`
  document.body.append(hud)
  const barEl = hud.querySelector('.sb-bar')
  const cells = [...hud.querySelectorAll('.sb-cell')]
  const meEl = hud.querySelector('.sb-me')
  const meImg = meEl.querySelector('img')
  const bestEl = hud.querySelector('.sb-best')
  const distEl = hud.querySelector('.sb-dist')
  const winsEl = hud.querySelector('.sb-wins')
  const bonusEl = hud.querySelector('.sb-bonus')
  const { pop, result, lines, lctx, vignette } = sharedUi()
  const barPos = (s) => {
    const i = sectionAt(s)
    const a = SLIDE_SECTIONS[i].start
    return ((i + clamp((s - a) / (sectionEnd(i) - a), 0, 1)) / SLIDE_SECTIONS.length) * 100
  }
  // The other riders in the room, as named dots on the section bar (they may be far ahead).
  const rivalsEl = hud.querySelector('.sb-rivals')
  const dots = new Map() // sessionId -> element
  function showRivals(list) {
    const seen = new Set()
    for (const { id, s, name } of list) {
      seen.add(id)
      let dot = dots.get(id)
      if (!dot) {
        dot = document.createElement('div')
        dot.className = 'sb-rival'
        rivalsEl.append(dot)
        dots.set(id, dot)
      }
      dot.textContent = (name || 'P').slice(0, 1).toUpperCase()
      dot.title = name
      dot.style.left = `${barPos(s)}%`
    }
    for (const [id, dot] of dots) {
      if (seen.has(id)) continue
      dot.remove()
      dots.delete(id)
    }
  }
  function popText(html, cls) {
    pop.innerHTML = html
    pop.className = `sb-pop ${cls}`
    void pop.offsetWidth
    pop.classList.add('show')
  }
  function showSection(i) {
    cells.forEach((c, k) => c.classList.toggle('on', k === i))
    cells[i].classList.remove('hit')
    void cells[i].offsetWidth
    cells[i].classList.add('hit')
  }
  let linesOn = false
  function drawLines(k) {
    const w = window.innerWidth
    const h = window.innerHeight
    if (lines.width !== w || lines.height !== h) {
      lines.width = w
      lines.height = h
    }
    if (linesOn) lctx.clearRect(0, 0, w, h)
    linesOn = k >= 0.02
    if (!linesOn) return
    const cx = w / 2
    const cy = h * 0.46
    const diag = Math.hypot(w, h) / 2
    const n = COARSE_POINTER ? 26 : 44
    lctx.lineCap = 'round'
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const r0 = diag * (0.42 + Math.random() * 0.35)
      const len = diag * (0.12 + Math.random() * 0.3) * k
      lctx.strokeStyle = `rgba(255,255,255,${0.18 + 0.4 * k * Math.random()})`
      lctx.lineWidth = 1.5 + Math.random() * 3 * k
      lctx.beginPath()
      lctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
      lctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len))
      lctx.stroke()
    }
  }

  // --- The run ----------------------------------------------------------------------------------
  const run = { active: false, phase: 'ride', t: 0, T: 1, D: 0, s: 0, v: 0, vMax: 1, a: 0, va: 0, air: null, endT: 0, paid: 0, combo: 0, comboT: 0, row: -1, sprayT: 0, scale: 1, best: 0, passedBest: false, lastSec: 0, demo: false, portal: false, bonus: 0, boostT: 0, mile: 0, portalT: 0 }
  const speedTable = new Float32Array(257)
  const distTable = new Float32Array(257)
  let sinceRun = 99
  const winsFor = (d) => Math.max(1, Math.round(d * W.winsPerM * winsMultiplier() * (1 + run.bonus)))
  // Rings are worth more in later worlds and further down each slide.
  const ringValue = () => Math.max(1, Math.round(gainPerTick(1) * LANE.ringValue * (W.rings ?? 1) * (1 + 0.15 * sectionAt(run.s))))
  // Rewards in { type: 'runs', n } become n x the Wins of a run to `at` m (state.grant shape).
  const resolve = (r, at) => (r.type === 'runs' ? { type: 'wins', n: Math.round(r.n * winsFor(at)) } : r.type === 'bundle' ? { ...r, items: r.items.map((x) => resolve(x, at)) } : r)
  const milestoneWins = (d) => Math.round(MILESTONES.runs * winsFor(d))

  // Speed over the run: a quick launch, a long cruise, a gentle stop exactly at D.
  function plan() {
    const n = 256
    let acc = 0
    for (let k = 0; k <= n; k++) {
      const u = k / n
      const launch = 1 - Math.exp((-u * run.T) / LANE.launch)
      // A run that reaches the end keeps its speed into the portal; others glide to a stop.
      speedTable[k] = launch * (run.portal ? 1 - 0.3 * u * u : 1 - Math.pow(u, 1.8))
      if (k > 0) acc += ((speedTable[k] + speedTable[k - 1]) / 2) * (run.T / n)
      distTable[k] = acc
    }
    const scale = run.D / acc
    let vMax = 0
    for (let k = 0; k <= n; k++) {
      speedTable[k] *= scale
      distTable[k] *= scale
      vMax = Math.max(vMax, speedTable[k])
    }
    run.vMax = vMax
  }
  const lookup = (table, u) => {
    const x = clamp(u, 0, 1) * 256
    const i = Math.min(255, Math.floor(x))
    return table[i] + (table[i + 1] - table[i]) * (x - i)
  }

  let playerGroup = null
  const riderQ = new Quaternion()
  const spinQ = new Quaternion()
  const rp = new Vector3()
  const fr = makeFrame()

  // opts: { demo (the intro: pays nothing, no HUD), T (s), a (lane), onPortal(wi) }
  function start(opts = {}) {
    if (run.active) return
    run.active = true
    run.phase = 'ride'
    run.t = 0
    run.demo = !!opts.demo
    run.onPortal = opts.onPortal ?? null
    run.bonus = 0
    run.boostT = 0
    run.portalT = 0
    const want = P.distanceFor(S.slide)
    run.portal = run.demo || want >= P.maxRun - 0.5
    run.D = run.portal ? P.portalS + 6 : want
    // Never stop inside a loop-the-loop: carry on out of it.
    const loop = !run.portal && P.inLoop(run.D, 8)
    if (loop) run.D = Math.min(P.maxRun, loop.s + loop.L + 24)
    run.T = opts.T ?? clamp(LANE.minTime + run.D * LANE.timePerM, LANE.minTime, LANE.maxTime)
    plan()
    run.s = 0
    run.v = 0
    run.a = opts.a ?? clamp((player.position.x - START.x) * f0.r.x + (player.position.z - START.z) * f0.r.z, -FLOOR, FLOOR)
    run.va = 0
    run.air = null
    run.lift = 0
    run.paid = 0
    run.combo = 0
    run.row = -1
    run.scale = 1
    run.best = bestIn(wi)
    run.mile = Math.floor(run.best / MILESTONES.every)
    run.passedBest = false
    run.lastSec = 0
    run.frameS = 0
    run.wobble = 0
    resetRings()
    ringLo = 0
    padLo = 0
    for (const pd of pads) pd.used = false
    bonusEl.hidden = true
    resetPlayer({ x: START.x + run.a, y: SIT, z: START.z }, Math.PI)
    syncYawToPlayer()
    player.driven = drive
    hud.hidden = run.demo
    result.hidden = true
    const thumb = tubeThumb(S.tube)
    if (thumb) meImg.src = thumb
    bestEl.style.left = `${barPos(run.best)}%`
    bestEl.hidden = run.best < 30
    cells.forEach((c, k) => c.classList.toggle('on', k === 0))
    document.body.classList.add('running')
    ride.start()
    sfx.whoosh()
    cam.kick = 10
    cam.trauma = 0.35
    burst3d(START.x + run.a, 0.8, START.z - 1, { n: 50, colors: ['#ffffff', '#bfefff', '#7fd8ff'], speed: [3, 9], up: 5, life: [0.5, 1], size: [0.4, 0.9], kind: 'glow' })
  }

  // Physics tick (60 Hz, from player.js) while riding.
  function drive(dt) {
    if (run.phase === 'portal') {
      // Through the portal: straight on at speed while the warp plays.
      run.s += Math.max(run.v, 30) * dt
      run.lift = 0
      frameAt(run.s, fr)
      surfacePoint(run.s, run.a, SIT, rp, fr)
      player.position.x = rp.x
      player.position.y = rp.y
      player.position.z = rp.z
      return
    }
    if (run.phase !== 'ride') return
    // A boost pad surges the tube: its clock runs faster for a moment.
    if (run.boostT > 0) run.boostT -= dt
    const surge = 1 + (BOOST.surge - 1) * clamp(run.boostT / BOOST.time, 0, 1)
    const dtr = dt * run.scale * surge
    run.t += dtr
    const u = run.t / run.T
    const prevS = run.s
    run.s = lookup(distTable, u)
    run.v = lookup(speedTable, u)
    frameAt(run.s, fr)
    profile(run.a, q)

    // Lateral: steering, gravity down the walls, centrifugal push in curves, damping.
    let steer = inputState.move.x
    if (S.autoslide && Math.abs(steer) < 0.1) steer = autopilot()
    let acc = steer * LANE.steer - run.va * LANE.damping
    if (!run.air) {
      acc -= Math.sign(run.a) * LANE.gravity * Math.sin(q.phi)
      acc += clamp(-fr.k * run.v * run.v * LANE.centrifugal, -LANE.centrifugalMax, LANE.centrifugalMax)
    } else acc *= 0.6
    // Round a loop the tube is pinned to the middle of the track.
    if (P.inLoop(run.s)) acc += -run.a * 5 - run.va * 2
    run.va += acc * dtr
    run.a += run.va * dtr
    if (Math.abs(run.a) > LIMIT) {
      const side = Math.sign(run.a)
      run.a = side * LIMIT
      if (run.va * side > 0) {
        const hit = Math.abs(run.va)
        run.va = -run.va * LANE.bounce
        if (hit > 3) events.push(['bump', Math.min(1, hit / 14), side])
      }
    }

    // Kickers: off the lip of every section boundary, through its arch.
    for (let i = 1; i < SLIDE_SECTIONS.length; i++) {
      const b = SLIDE_SECTIONS[i].start
      if (prevS < b && run.s >= b) {
        events.push(['section', i])
        if (!run.air && run.v > LANE.jumpMinSpeed) {
          const [h0, h1] = LANE.jumpHeight
          run.air = { t: 0, T: LANE.jumpTime, H: clamp(h0 + run.v * 0.03, h0, h1), spin: run.v > 40 }
          events.push(['launch', run.air.H / h1])
        }
      }
    }
    if (!run.passedBest && !run.demo && run.best > 30 && run.s >= run.best && run.D > run.best + 1) {
      run.passedBest = true
      events.push(['best'])
    }
    // Into a loop-the-loop.
    for (const l of P.loops) if (prevS < l.s && run.s >= l.s) events.push(['loop'])
    // First time past a milestone (not right on a section start: that has its own reward).
    const mile = Math.floor(run.s / MILESTONES.every)
    if (mile > run.mile) {
      run.mile = mile
      const d = mile * MILESTONES.every
      if (!run.demo && d > run.best && !SLIDE_SECTIONS.some((sec) => Math.abs(sec.start - d) < 60)) events.push(['milestone', d])
    }
    let lift = 0
    if (run.air) {
      run.air.t += dtr
      const x = run.air.t / run.air.T
      lift = run.air.H * 4 * x * (1 - x)
      // Slow-mo at the top of the jump.
      run.scale = 1 - (1 - LANE.slowMo) * Math.sin(Math.PI * clamp(x, 0, 1))
      if (x >= 1) {
        events.push(['land', run.air.H / LANE.jumpHeight[1]])
        run.air = null
        run.scale = 1
        lift = 0
      }
    }

    run.lift = lift
    surfacePoint(run.s, run.a, SIT + lift, rp, fr)
    player.position.x = rp.x
    player.position.y = rp.y
    player.position.z = rp.z
    player.velocity.x = fr.t.x * run.v
    player.velocity.y = 0
    player.velocity.z = fr.t.z * run.v
    player.grounded = !run.air
    player.facing = Math.atan2(fr.t.x, fr.t.z)

    if (run.portal && prevS < P.portalS && run.s >= P.portalS) {
      run.phase = 'portal'
      events.push(['portal'])
    } else if (u >= 1) {
      run.s = run.D
      run.v = 0
      run.phase = 'end' // one finish, however many ticks run before the next frame
      events.push(['finish'])
    }
  }

  function collect(r) {
    r.taken = true
    const n = ringValue()
    if (!run.demo) addSlide(n)
    run.combo = run.comboT > 0 ? run.combo + 1 : 0
    run.comboT = 1.6
    ride.ring(run.combo)
    floatText(r.p.x, r.p.y + 0.8, r.p.z, `+${short(n)}`, 'ring')
    burst3d(r.p.x, r.p.y, r.p.z, { n: 16, colors: ['#5fc8ff', '#ffffff', '#2a7bff'], speed: [2, 6], up: 2, life: [0.35, 0.7], size: [0.3, 0.55], dir: [fr.t.x * run.v * 0.5, 0, fr.t.z * run.v * 0.5], drag: 3 })
  }

  // Autoslide steers toward the next ring.
  function autopilot() {
    for (let i = ringLo; i < rings.length && rings[i].s < run.s + 70; i++) {
      const r = rings[i]
      if (r.taken || r.s < run.s + 4) continue
      return clamp((r.a - run.a) * 0.9 - run.va * 0.3, -1, 1)
    }
    return clamp(-run.a * 0.3 - run.va * 0.3, -1, 1)
  }

  // Things the 60 Hz tick decided; played out on the next frame.
  const events = []
  function handle(e) {
    const p = player.renderPosition
    const sec = SLIDE_SECTIONS[sectionAt(run.s)]
    switch (e[0]) {
      case 'section': {
        const i = e[1]
        const sx = SLIDE_SECTIONS[i]
        const due = run.demo ? 0 : winsFor(sx.start) - run.paid
        // The first time into a section: its reward and a fanfare.
        const first = !run.demo && i > reachedIn(wi)
        let extra = ''
        if (first) {
          markReached(wi, i)
          if (sx.reward) {
            const got = grant(resolve(sx.reward, sx.start))
            extra = `<div class="pp-new">NEW AREA! ${got.text.join(' + ')}</div>`
          } else extra = '<div class="pp-new">NEW AREA!</div>'
          ride.newArea()
          flash('gold')
          burst3d(p.x, p.y + 3, p.z, { n: 140, colors: RAINBOW, speed: [6, 14], up: 9, life: [1, 1.8], size: [0.35, 0.7], kind: 'confetti', gravity: 7, drag: 1.1, dir: [fr.t.x * 16, 0, fr.t.z * 16] })
        }
        if (due > 0) {
          run.paid += due
          addWins(due)
          popText(`<div class="pp-sec" style="--a:${sx.bar[0]};--b:${sx.bar[1]}">${sx.sign}</div><div class="pp-main"><span class="pt-cup"></span>+${short(due)} Wins!</div>${extra}`, first ? 'wins new' : 'wins')
          floatText(p.x, p.y + 3, p.z, `+${short(due)}`, 'wins')
        } else popText(`<div class="pp-sec" style="--a:${sx.bar[0]};--b:${sx.bar[1]}">${sx.sign}</div>${extra}`, 'wins')
        trophyBurst(p, fr)
        showSection(i)
        ride.section(i)
        const s2 = SLIDE_SECTIONS[i]
        burst3d(p.x, p.y + 2, p.z, { n: 70, colors: [s2.bar[0], s2.bar[1], '#ffffff', '#ffe14a'], speed: [5, 12], up: 6, life: [0.8, 1.5], size: [0.3, 0.6], kind: 'confetti', gravity: 8, drag: 1.1, dir: [fr.t.x * 12, 0, fr.t.z * 12] })
        cam.trauma = Math.max(cam.trauma, 0.3)
        break
      }
      case 'launch':
        ride.launch(0.6 + e[1] * 0.4)
        cam.kick = 12
        cam.trauma = Math.max(cam.trauma, 0.25)
        burst3d(p.x, p.y + 0.3, p.z, { n: 30, colors: [sec.liquid, '#ffffff'], speed: [3, 8], up: 4, life: [0.4, 0.9], size: [0.35, 0.7], dir: [fr.t.x * 6, 0, fr.t.z * 6] })
        break
      case 'land':
        ride.land(0.6 + e[1] * 0.6)
        cam.trauma = Math.max(cam.trauma, 0.45 + e[1] * 0.35)
        cam.kick = -6
        vibrate(40 + Math.round(e[1] * 40))
        pressAt(run.s, run.a, 2.2, 2.6, 2)
        burst3d(p.x, p.y + 0.4, p.z, { n: 60, colors: [sec.liquid, '#ffffff', sec.liquid], speed: [4, 11], up: 6, life: [0.5, 1.1], size: [0.4, 0.9], kind: 'glow' })
        flash('white')
        break
      case 'bump':
        ride.bump(e[1], e[2])
        cam.trauma = Math.max(cam.trauma, 0.12 + e[1] * 0.25)
        burst3d(p.x, p.y + 0.5, p.z, { n: 14, colors: [sec.liquid, '#ffffff'], speed: [2, 6], up: 3, life: [0.3, 0.7], size: [0.3, 0.6] })
        break
      case 'boost':
        ride.boost(1)
        cam.kick = Math.max(cam.kick, 16)
        cam.trauma = Math.max(cam.trauma, 0.3)
        vibrate(25)
        if (!run.demo) {
          bonusEl.hidden = false
          bonusEl.textContent = `x${(1 + run.bonus).toFixed(1)} Wins`
          bonusEl.classList.remove('hit')
          void bonusEl.offsetWidth
          bonusEl.classList.add('hit')
        }
        floatText(p.x, p.y + 2.2, p.z, 'BOOST!', 'boost')
        burst3d(p.x, p.y + 0.5, p.z, { n: 36, colors: ['#ffe14a', '#5fe8ff', '#ffffff'], speed: [4, 10], up: 3, life: [0.3, 0.7], size: [0.3, 0.6], kind: 'glow', dir: [-fr.t.x * 14, 0, -fr.t.z * 14] })
        break
      case 'loop':
        ride.loopTheLoop()
        cam.trauma = Math.max(cam.trauma, 0.2)
        break
      case 'milestone': {
        const d = e[1]
        const n = milestoneWins(d)
        addWins(n)
        const nth = d / MILESTONES.every
        let egg = ''
        if (nth % MILESTONES.eggEvery === 0) {
          const kind = wi > 0 || d >= 3000 ? 'rainbow' : d >= 2000 ? 'rare' : d >= 1000 ? 'uncommon' : 'common'
          const got = grant({ type: 'egg', egg: kind })
          egg = ` + ${got.text[0]}`
        }
        ride.milestone()
        popText(`<div class="pp-main pp-mile">${commas(d)}m! +${short(n)} Wins${egg}</div>`, 'mile')
        floatText(p.x, p.y + 3, p.z, `${commas(d)}m`, 'wins')
        burst3d(p.x, p.y + 2, p.z, { n: 40, colors: ['#ffe14a', '#ffffff', '#ffb21a'], speed: [4, 9], up: 5, life: [0.6, 1.1], size: [0.3, 0.55], kind: 'confetti', gravity: 7, dir: [fr.t.x * 12, 0, fr.t.z * 12] })
        break
      }
      case 'portal':
        throughPortal()
        break
      case 'best':
        ride.best()
        popText('NEW BEST!', 'best')
        flash('gold')
        burst3d(p.x, p.y + 2, p.z, { n: 90, colors: RAINBOW, speed: [5, 12], up: 7, life: [0.9, 1.6], size: [0.3, 0.6], kind: 'confetti', gravity: 7, drag: 1.2, dir: [fr.t.x * 14, 0, fr.t.z * 14] })
        break
      case 'finish':
        finish()
        break
    }
  }

  function finish() {
    run.phase = 'done'
    run.endT = 0
    ride.stopRide()
    setSlideLoop(0, 0)
    const total = run.demo ? 0 : winsFor(run.D)
    const rest = Math.max(0, total - run.paid)
    const best = !run.demo && run.D > bestIn(wi)
    if (!run.demo) finishRun(Math.round(run.D), rest, wi)
    sfx.finishRun(best)
    const p = player.position
    burst3d(p.x, p.y + 2, p.z, { n: 110, colors: RAINBOW, speed: [4, 11], up: 7, life: [0.9, 1.7], size: [0.3, 0.6], kind: 'confetti', gravity: 7, drag: 1.2 })
    // What's next: the next section and how far off it is (motivation for the next run).
    const ns = SLIDE_SECTIONS[sectionAt(run.D) + 1]
    const next = ns ? `<div class="rr-next">Next: <b>${ns.name}</b> in ${commas(Math.max(1, Math.round(ns.start - run.D)))}m</div>` : `<div class="rr-next">Next: <b>the ${WORLDS[wi + 1] ? WORLDS[wi + 1].title : 'HOME'} portal</b> in ${commas(Math.max(1, Math.round(P.portalS - run.D)))}m</div>`
    result.innerHTML = `<div class="rr-title">${best ? 'NEW BEST!' : 'NICE SLIDE!'}</div><div class="rr-dist">${commas(run.D)}m</div><div class="rr-wins">+${short(total)} Wins${run.bonus > 0 ? ` <span class="rr-bonus">x${(1 + run.bonus).toFixed(1)}</span>` : ''}</div><div class="rr-sec">${SLIDE_SECTIONS[sectionAt(run.D)].name}</div>${next}`
    pop.classList.remove('show') // the result card takes the centre
    result.hidden = false
    result.classList.remove('pop')
    void result.offsetWidth
    result.classList.add('pop')
    placeBest()
  }

  // Through the end portal: pay the run, open the next world (and its reward the first time),
  // a white-out, then hooks.onPortal moves the player on.
  function throughPortal() {
    ride.stopRide()
    setSlideLoop(0, 0)
    ride.portalWarp()
    flash('white')
    cam.trauma = 0.6
    cam.kick = 22
    let first = false
    if (!run.demo) {
      const total = winsFor(P.maxRun)
      finishRun(Math.round(P.maxRun), Math.max(0, total - run.paid), wi)
      first = unlockWorld(wi + 2)
      if (first && W.endReward) grant(resolve(W.endReward, P.maxRun))
      popText(`<div class="pp-main">+${short(total)} Wins!</div>${first ? `<div class="pp-new">${WORLDS[wi + 1] ? `${WORLDS[wi + 1].title} UNLOCKED!` : 'ALL WORLDS DONE!'}</div>` : ''}`, 'wins new')
    }
    const p = player.position
    burst3d(p.x, p.y + 2, p.z, { n: 160, colors: RAINBOW, speed: [6, 16], up: 8, life: [1, 1.8], size: [0.35, 0.75], kind: 'confetti', gravity: 6, drag: 1.1, dir: [fr.t.x * 20, 0, fr.t.z * 20] })
    run.portalFirst = first
    run.portalT = 0
  }

  function end(goHome = true) {
    run.active = false
    player.driven = null
    hud.hidden = true
    result.hidden = true
    if (goHome) {
      const h = hooks.home ? hooks.home() : { x: 0, y: 0.2, z: HUB.minZ + 10, facing: Math.PI }
      resetPlayer({ x: h.x, y: h.y, z: h.z }, h.facing)
      syncYawToPlayer()
      sfx.respawnFx()
    }
    sinceRun = 0
    document.body.classList.remove('running')
    drawLines(0)
    vignette.style.opacity = 0
    if (playerGroup) playerGroup.quaternion.identity()
    if (cam.camera) cam.camera.up.set(0, 1, 0)
  }

  // --- Camera ---------------------------------------------------------------------------------
  const cam = { camera: null, init: false, pos: new Vector3(), look: new Vector3(), trauma: 0, kick: 0, roll: 0, fov: 70, orbit: 0 }
  const cf = makeFrame()
  const want = new Vector3()
  const wantLook = new Vector3()
  const upV = new Vector3()
  function driveCamera(camera, dt) {
    cam.camera = camera
    const p = player.renderPosition
    const vk = clamp(run.v / 150, 0, 1)
    if (!cam.init) {
      cam.pos.copy(camera.position)
      cam.look.set(p.x, p.y + 1, p.z)
      cam.rel = null
      cam.lookRel = null
      cam.init = true
    }
    if (run.phase === 'ride' || run.phase === 'portal') {
      // The camera rides with the tube: its offset from the rider (behind, above, toward
      // the centre line so wall rides stay framed) is smoothed, never its position, so
      // it can't fall behind at 300 m/s.
      const back = 6.4 + vk * 2.6
      const up = 2.9 + vk * 0.9 - (run.air ? run.air.H * 0.25 : 0)
      const lat = -clamp(run.a, -AMAX, AMAX) * 0.35
      frameAt(run.s, cf)
      want.set(-cf.t.x * back + cf.r.x * lat + cf.u.x * up, -cf.t.y * back + cf.r.y * lat + cf.u.y * up, -cf.t.z * back + cf.r.z * lat + cf.u.z * up)
      if (!cam.rel) cam.rel = new Vector3().copy(cam.pos).sub(p)
      cam.rel.lerp(want, 1 - Math.exp(-dt * 5))
      cam.pos.set(p.x + cam.rel.x, p.y + cam.rel.y, p.z + cam.rel.z)
      // Look a little ahead down the slide.
      const ahead = 5 + vk * 9
      frameAt(run.s + ahead, cf)
      wantLook.set(cf.p.x - p.x + (cf.u.x * 1.2), cf.p.y - p.y + 1.4 + cf.u.y * 0.2, cf.p.z - p.z + (cf.u.z * 1.2))
      wantLook.multiplyScalar(0.5)
      wantLook.y += 0.7
      if (!cam.lookRel) cam.lookRel = new Vector3().copy(wantLook)
      cam.lookRel.lerp(wantLook, 1 - Math.exp(-dt * 8))
      cam.look.set(p.x + cam.lookRel.x, p.y + cam.lookRel.y, p.z + cam.lookRel.z)
      // Lean into the wall the tube is riding.
      profile(run.a, q)
      const rollWant = clamp(-q.nx * 0.42 + inputState.move.x * -0.05, -0.45, 0.45)
      cam.roll += (rollWant - cam.roll) * (1 - Math.exp(-dt * 6))
    } else {
      // Result: a slow orbit round the tube.
      cam.orbit += dt * 0.45
      frameAt(run.s, cf)
      const yaw = Math.atan2(cf.t.x, cf.t.z) + Math.PI + Math.sin(cam.orbit) * 1.1
      want.set(p.x + Math.sin(yaw) * 8, p.y + 3.4, p.z + Math.cos(yaw) * 8)
      cam.pos.lerp(want, 1 - Math.exp(-dt * 3))
      cam.look.lerp(wantLook.set(p.x, p.y + 1.2, p.z), 1 - Math.exp(-dt * 6))
      cam.roll *= Math.exp(-dt * 4)
    }
    cam.trauma = Math.max(0, cam.trauma - dt * 1.6)
    cam.kick *= Math.exp(-dt * 3.5)
    // Settings > FOV Shake off: no shake, no speed FOV.
    const shakeOn = setting('fovShake')
    const sh = shakeOn ? cam.trauma * cam.trauma * 0.7 : 0
    camera.position.set(cam.pos.x + (Math.random() - 0.5) * sh, cam.pos.y + (Math.random() - 0.5) * sh, cam.pos.z + (Math.random() - 0.5) * sh)
    frameAt(run.s, cf)
    upV.set(cf.u.x * Math.cos(cam.roll) + cf.r.x * Math.sin(cam.roll), cf.u.y * Math.cos(cam.roll) + cf.r.y * Math.sin(cam.roll), cf.u.z * Math.cos(cam.roll) + cf.r.z * Math.sin(cam.roll))
    camera.up.copy(upV)
    camera.lookAt(cam.look)
    const fov = shakeOn ? 66 + vk * 26 + cam.kick : 72
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    // Screen-space speed.
    const sk = run.phase === 'ride' || run.phase === 'portal' ? smooth(0.25, 1, vk) : 0
    drawLines(sk)
    vignette.style.opacity = (sk * 0.85).toFixed(3)
  }

  // Rings spinning round a point of the slide (intro previews).
  function updateRingsAt(t, focus) {
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i]
      if (r.s < focus - 40 || r.s > focus + RING_RANGE) continue
      ringMesh.setMatrixAt(i, ringMatrix(i, t))
    }
    ringMesh.instanceMatrix.needsUpdate = true
  }

  // --- Per frame ------------------------------------------------------------------------------
  let lastWins = -1
  const tmpV = new Vector3()
  // Things that move whether or not anyone rides: the liquid, the arch bulbs, the portal.
  const nextWorld = WORLDS[wi + 1]
  function animate(dt, t) {
    world.liquidMap.offset.y = (world.liquidMap.offset.y + dt * 0.9) % 1
    for (const a of world.arches) a.bulbs.material.emissiveIntensity = 1.2 + Math.sin(t * 6) * 0.6
    padTex.offset.y = (padTex.offset.y - dt * 1.6) % 1
    padMat.emissiveIntensity = 1.3 + Math.sin(t * 9) * 0.5
    const open = !nextWorld || S.worldsUnlocked >= wi + 2
    world.portal.update(t, open, nextWorld ? (open ? 'OPEN!' : `REACH ${commas(P.maxRun)}m`) : 'BACK TO THE PARK')
  }
  // Standing in the mouth of the slide (every world's slide starts heading north, -Z).
  const inMouth = (p) => p.z < START.z && p.z > START.z - 14 && Math.abs(p.x - START.x) < HUB.laneHalf && Math.abs(p.y - START.y) < 4

  return {
    wi,
    path: P,
    world,
    jets,
    isRunning: () => run.active,
    run, // (dev: window.__game.lane.run)
    speed: () => (run.active ? run.v : 0),
    // Where the rider is on the slide (presence), null off a run.
    track: () => (run.active ? { run: run.s, lane: run.a, lift: run.phase === 'ride' ? run.lift : 0, world: wi } : null),
    showRivals,
    start,
    stop: () => run.active && end(false),
    setVisible(v) {
      world.root.visible = v
      root.visible = v
    },
    // Keys and motion round a point of the slide, for the intro's fly-bys of other worlds.
    preview(dt, t, focus) {
      frameId++
      animate(dt, t)
      showKeys(focus)
      updateKeys(dt)
      updateRingsAt(t, focus)
    },
    // Presses the keys under a rider that isn't the player (the intro's riders).
    pressUnder(s, a) {
      pressAt(s, a, 0.9, 1.25)
    },
    attach(group, camera) {
      playerGroup = group
      cam.camera = camera
    },
    update(dt, t, canAuto) {
      frameId++
      animate(dt, t)
      updateTrophies(dt)
      if (!run.active) {
        showKeys(0)
        updateKeys(dt)
        sinceRun += dt
        cam.init = false
        const p = player.position
        if (inMouth(p)) start()
        else if (S.autoslide && canAuto && sinceRun > LANE.autoDelay) start()
        return
      }
      while (events.length) handle(events.shift())
      if (!run.active) return
      showKeys(run.s)
      const p = player.renderPosition
      const sec = SLIDE_SECTIONS[sectionAt(run.s)]

      if (run.phase === 'ride') {
        // Keys under the tube, a clack per row.
        if (!run.air) {
          pressAt(run.s, run.a, 0.9, 1.25)
          const row = Math.floor(run.s / PITCH)
          if (row !== run.row) {
            if (run.row >= 0) ride.keyClick(Math.min(1, 0.4 + run.v / 60), clamp(run.a / AMAX, -1, 1) * 0.6)
            run.row = row
          }
        }
        // Rings: swept along the distance covered since last frame, so none slip
        // between two frames at 300 m/s.
        const fromS = run.frameS ?? run.s
        const lift = run.air ? run.air.H * 4 * (run.air.t / run.air.T) * (1 - run.air.t / run.air.T) : 0
        for (let i = ringLo; i < rings.length && rings[i].s < run.s + 1.4; i++) {
          const r = rings[i]
          if (!r.taken && r.s > fromS - 1.4 && Math.abs(r.a - run.a) < 1.7 && lift < 2.2) collect(r)
        }
        // Boost pads, swept the same way.
        for (let i = padLo; i < pads.length && pads[i].s < run.s + 1.6; i++) {
          const pd = pads[i]
          if (!pd.used && pd.s > fromS - 1.6 && Math.abs(pd.a - run.a) < 1.7 && lift < 1.2) {
            pd.used = true
            run.boostT = BOOST.time
            if (!run.demo) run.bonus = Math.min(BOOST.maxBonus, run.bonus + BOOST.wins)
            events.push(['boost'])
          }
        }
        while (padLo < pads.length && pads[padLo].s < run.s - 2) padLo++
        run.frameS = run.s
        while (ringLo < rings.length && rings[ringLo].s < run.s - 0.6) {
          // Missed (or behind): gone, with a puff, so the chase camera never flies through it.
          const rr = rings[ringLo]
          if (!rr.taken) burst3d(rr.p.x, rr.p.y, rr.p.z, { n: 5, colors: ['#9fdcff', '#ffffff'], speed: [1, 2], up: 0.5, life: [0.2, 0.35], size: [0.25, 0.4] })
          ringMesh.setMatrixAt(ringLo, ringMatrix(ringLo, 0, false))
          ringLo++
        }
        for (let i = ringLo; i < rings.length && rings[i].s < run.s + RING_RANGE; i++) ringMesh.setMatrixAt(i, ringMatrix(i, t))
        ringMesh.instanceMatrix.needsUpdate = true
        run.comboT -= dt

        // Spray off the tube in the section's liquid (more of it riding a wall).
        run.sprayT -= dt
        if (run.sprayT <= 0 && run.v > 3 && !run.air) {
          run.sprayT = COARSE_POINTER ? 0.06 : 0.035
          profile(run.a, q)
          const wall = q.phi / PHI
          const back = Math.min(run.v * 0.12, 14)
          burst3d(p.x - fr.t.x * 0.9, p.y + 0.3, p.z - fr.t.z * 0.9, { n: 2 + Math.round(wall * 3 + run.v / 80), colors: [sec.liquid, '#ffffff'], speed: [1, 3 + wall * 3], up: 2 + wall * 3, life: [0.3, 0.6], size: [0.3, 0.6], dir: [-fr.t.x * back, 0, -fr.t.z * back] })
        }

        // HUD.
        const shown = Math.min(run.s, run.portal ? P.maxRun : run.D)
        distEl.textContent = `${commas(shown)}m`
        const w = winsFor(Math.max(1, shown))
        if (w !== lastWins) {
          winsEl.textContent = `+${short(w)} Wins`
          lastWins = w
        }
        meEl.style.left = `${barPos(shown)}%`
        const si = sectionAt(run.s)
        if (si !== run.lastSec) run.lastSec = si
        barEl.style.setProperty('--speed', (run.v / Math.max(1, run.vMax)).toFixed(2))

        // Audio beds.
        const sk = clamp(run.v / 150, 0, 1)
        const thick = sec.id === 'honey' || sec.id === 'chocolate' || sec.id === 'slime' ? 0.45 : 0
        setSlideLoop(run.air ? 0.15 : Math.min(1, 0.35 + run.v / 50), Math.max(0.12, sk * (1 - thick)))
        ride.setRide(sk, !run.air)
      } else if (run.phase === 'portal') {
        // The white-out plays, then the worlds module carries the player on.
        run.portalT += dt
        if (run.portalT > 0.95) {
          const cb = run.onPortal ?? hooks.onPortal
          const first = run.portalFirst
          end(!cb)
          drawLines(0)
          vignette.style.opacity = 0
          cb?.(wi, { first, demo: run.demo })
          return
        }
      } else {
        run.endT += dt
        if (run.endT > LANE.restart) end()
      }

      updateKeys(dt)
      // The rider sits in the surface's frame: tilts down the slope, rolls up the walls,
      // yaws a little with steering and spins a full turn on fast jumps.
      if (playerGroup) {
        frameAt(run.s, fr)
        profile(run.a, q)
        yAxis.set(fr.r.x * q.nx + fr.u.x * q.ny, fr.r.y * q.nx + fr.u.y * q.ny, fr.r.z * q.nx + fr.u.z * q.ny)
        zAxis.set(fr.t.x, fr.t.y, fr.t.z)
        xAxis.crossVectors(yAxis, zAxis).normalize()
        zAxis.crossVectors(xAxis, yAxis)
        m4.makeBasis(xAxis, yAxis, zAxis)
        riderQ.setFromRotationMatrix(m4)
        run.wobble = (run.wobble ?? 0) + dt
        let yaw = -run.va * 0.035 + Math.sin(run.wobble * 7) * 0.04 * clamp(run.v / 30, 0, 1)
        if (run.air?.spin) yaw += Math.PI * 2 * smooth(0, 1, run.air.t / run.air.T)
        spinQ.setFromAxisAngle(yAxis, yaw)
        riderQ.premultiply(spinQ)
        playerGroup.quaternion.copy(riderQ)
      }
      if (cam.camera) driveCamera(cam.camera, dt)
    },
  }
}
