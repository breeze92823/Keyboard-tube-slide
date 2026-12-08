import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { HUB, LANE, WORLDS } from './config.js'
import { mulberry32 } from './textures.js'
import { studMaps } from './lego.js'
import { label, dynLabel } from './propkit.js'
import { commas } from './format.js'
import { AMAX, FLOOR, makeFrame, profile } from './slidePath.js'
import { buildSwirlPortal } from './portal.js'
import { createEmitter } from './particles.js'

// The world being built (buildSlideWorld sets these; every builder below reads them).
let P = null // its path (slidePath.createPath)
let SLIDE_SECTIONS = null
let LENGTH = 0
let frameAt = null
let sectionAt = null
let surfacePoint = null
let samplePos = null
let sampleCount = 0

// Everything you see of a world's slide that doesn't move: the slide shell (white
// trough, rims, a section-coloured band), the floor under the keys, the liquid
// running down it, section arches with their names, the giant themed landmarks,
// the blocky lego land falling away below, trees, clouds, support pillars and the
// distance markers. The moving parts (keys, rings, the ride) are in lane.js.
const CHUNK = 240 // m of slide per shell / liquid mesh (frustum culling)
const STEP = 2 // m between cross-sections
const col = new Color()
const col2 = new Color()

function colorAt(s, key, out, blend = 8) {
  // The section colour at s, blended over `blend` m into the next one.
  const i = sectionAt(s)
  out.set(SLIDE_SECTIONS[i][key])
  const next = SLIDE_SECTIONS[i + 1]
  if (next && s > next.start - blend) out.lerp(col2.set(next[key]), (s - (next.start - blend)) / blend)
  return out
}

// --- Generic sweep --------------------------------------------------------------------------
// strips: arrays of { x, y, nx, ny, u, c } in the cross-section (x along R, y along U).
// Vertices go along the strip, then forward along s; winding faces (next - this) x T.
function sweep(strips, s0, s1, { colorFn, alpha = false, extra = null } = {}) {
  const pos = []
  const nor = []
  const uv = []
  const cols = []
  const ext = []
  const idx = []
  const f = makeFrame()
  const rows = Math.max(1, Math.ceil((s1 - s0) / STEP))
  for (const strip of strips) {
    const base = pos.length / 3
    const w = strip.length
    for (let r = 0; r <= rows; r++) {
      const s = Math.min(s1, s0 + r * STEP)
      frameAt(s, f)
      for (const q of strip) {
        pos.push(f.p.x + f.r.x * q.x + f.u.x * q.y, f.p.y + f.r.y * q.x + f.u.y * q.y, f.p.z + f.r.z * q.x + f.u.z * q.y)
        nor.push(f.r.x * q.nx + f.u.x * q.ny, f.r.y * q.nx + f.u.y * q.ny, f.r.z * q.nx + f.u.z * q.ny)
        uv.push(q.u, s / (q.vScale ?? 1))
        if (colorFn) {
          const c = colorFn(s, q)
          cols.push(c.r, c.g, c.b)
          if (alpha) cols.push(c.a ?? 1)
        }
        if (extra) ext.push(extra(s, q))
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < w - 1; k++) {
        const a = base + r * w + k
        const b = a + 1
        const c = a + w
        const d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  if (colorFn) g.setAttribute('color', new Float32BufferAttribute(cols, alpha ? 4 : 3))
  if (extra) g.setAttribute('aGlow', new Float32BufferAttribute(ext, 1))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

const pq = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
// Cross-section across the walls, lifted `lift` along the normal, from a0 to a1.
function arcStrip(a0, a1, n, lift, flip = false, tag = 0, vScale = 1) {
  const out = []
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    profile(a, pq)
    const s = flip ? -1 : 1
    out.push({ x: pq.x + pq.nx * lift, y: pq.y + pq.ny * lift, nx: pq.nx * s, ny: pq.ny * s, u: a, a, tag, vScale })
  }
  return out
}

// --- Textures ---------------------------------------------------------------------------------
function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}
function tex(c, srgb = true) {
  const t = new CanvasTexture(c)
  if (srgb) t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8
  return t
}
// The floor under the keys: a grid of keycap tops (seen in the distance, where
// the 3D keys aren't drawn) on dark gaps.
function paintKeyGrid() {
  const [c, g] = canvas(64, 64)
  g.fillStyle = '#5a6286'
  g.fillRect(0, 0, 64, 64)
  const grad = g.createLinearGradient(0, 4, 0, 60)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(1, '#dfe4f6')
  g.fillStyle = grad
  g.beginPath()
  g.roundRect(4, 4, 56, 56, 9)
  g.fill()
  return c
}
// The liquid: light streaks and caustic rings on mid grey (tinted per section).
function paintRipples() {
  const [c, g] = canvas(256, 256)
  g.fillStyle = '#c4ccd6'
  g.fillRect(0, 0, 256, 256)
  const rnd = mulberry32(77)
  g.strokeStyle = 'rgba(255,255,255,0.85)'
  g.lineCap = 'round'
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 256
    const y = rnd() * 256
    const len = 18 + rnd() * 50
    g.lineWidth = 2 + rnd() * 4
    g.beginPath()
    g.moveTo(x, y)
    g.bezierCurveTo(x + 6, y + len * 0.3, x - 6, y + len * 0.6, x + rnd() * 6 - 3, y + len)
    g.stroke()
  }
  g.strokeStyle = 'rgba(255,255,255,0.45)'
  for (let i = 0; i < 20; i++) {
    g.lineWidth = 1.5
    g.beginPath()
    g.ellipse(rnd() * 256, rnd() * 256, 8 + rnd() * 14, 5 + rnd() * 8, 0, 0, Math.PI * 2)
    g.stroke()
  }
  return c
}
function paintStripes(a, b, n = 8) {
  const [c, g] = canvas(256, 16)
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? b : a
    g.fillRect((i * 256) / n, 0, 256 / n + 1, 16)
  }
  return c
}

// --- Shell, floor, liquid ---------------------------------------------------------------------
const WHITE = new Color('#f6f8ff')
function buildShell(root) {
  const floorMat = new MeshStandardMaterial({ map: tex(paintKeyGrid()), vertexColors: true, roughness: 0.5 })
  floorMat.map.repeat.set(1, 1)
  const shellMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.02 })
  const pitch = LANE.keyPitch
  // Floor: u, v in key pitches so the grid matches the 3D keys.
  const floor = arcStrip(-AMAX, AMAX, 30, 0, false, 0, pitch).map((q) => ({ ...q, u: q.a / pitch + 0.5 }))
  // Outer shell: from the right lip, under the floor, round to the left lip.
  const outer = arcStrip(AMAX, -AMAX, 30, -0.7, true, 1)
  // Rims: a fat round tube along each lip (decreasing angle = faces outward).
  const rims = [-1, 1].map((side) => {
    profile(side * AMAX, pq)
    // Centred over the wall's thickness, a little past its top edge.
    const tx = side * pq.ny
    const ty = -side * pq.nx
    const cx = pq.x + tx * 0.25 - pq.nx * 0.35
    const cy = pq.y + ty * 0.25 - pq.ny * 0.35
    const pts = []
    const n = 12
    for (let i = n; i >= 0; i--) {
      const t = (i / n) * Math.PI * 2
      pts.push({ x: cx + Math.cos(t) * 0.55, y: cy + Math.sin(t) * 0.55, nx: Math.cos(t), ny: Math.sin(t), u: 0, a: side * AMAX, tag: 2 })
    }
    return pts
  })
  // Lip cap: closes the gap between the wall's inner face and the outer shell.
  const caps = [-1, 1].map((side) => {
    profile(side * AMAX, pq)
    const ix = pq.x
    const iy = pq.y
    const ox = pq.x - pq.nx * 0.7
    const oy = pq.y - pq.ny * 0.7
    const nx = side > 0 ? Math.cos(Math.atan2(pq.ny, pq.nx) - Math.PI / 2) : Math.cos(Math.atan2(pq.ny, pq.nx) + Math.PI / 2)
    const ny = side > 0 ? Math.sin(Math.atan2(pq.ny, pq.nx) - Math.PI / 2) : Math.sin(Math.atan2(pq.ny, pq.nx) + Math.PI / 2)
    const a = side > 0 ? [{ x: ix, y: iy }, { x: ox, y: oy }] : [{ x: ox, y: oy }, { x: ix, y: iy }]
    return a.map((p) => ({ ...p, nx, ny, u: 0, a: side * AMAX, tag: 2 }))
  })
  const shellColor = (s, q) => {
    if (q.tag === 1 && Math.abs(q.a) > AMAX - 2.2) return colorAt(s, 'key', col)
    return col.copy(WHITE)
  }
  const floorColor = (s) => colorAt(s, 'key', col).lerp(WHITE, 0.82)
  for (let s0 = 0; s0 < LENGTH; s0 += CHUNK) {
    const s1 = Math.min(LENGTH, s0 + CHUNK)
    const fm = new Mesh(sweep([floor], s0, s1, { colorFn: floorColor }), floorMat)
    fm.receiveShadow = true
    const sm = new Mesh(sweep([outer, ...rims, ...caps], s0, s1, { colorFn: shellColor }), shellMat)
    sm.receiveShadow = true
    sm.castShadow = true
    root.add(fm, sm)
  }
}

function buildLiquid(root) {
  const map = tex(paintRipples())
  map.repeat.set(1, 1)
  const mat = new MeshStandardMaterial({ map, vertexColors: true, transparent: true, roughness: 0.06, metalness: 0.15, depthWrite: false })
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvGlow = aGlow;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;')
  }
  const lift = LANE.keyHeight + 0.05
  const a = FLOOR + 1.8
  const strip = arcStrip(-a, a, 16, lift, false, 0, 7).map((q) => ({ ...q, u: q.a / 7 }))
  const color = (s) => {
    colorAt(s, 'liquid', col)
    const i = sectionAt(s)
    col.a = SLIDE_SECTIONS[i].alpha
    return col
  }
  const glow = (s) => (SLIDE_SECTIONS[sectionAt(s)].glow ? (SLIDE_SECTIONS[sectionAt(s)].id === 'lava' ? 1.1 : 0.35) : 0)
  for (let s0 = 0; s0 < LENGTH; s0 += CHUNK) {
    const m = new Mesh(sweep([strip], s0, Math.min(LENGTH, s0 + CHUNK), { colorFn: color, alpha: true, extra: glow }), mat)
    m.renderOrder = 2
    root.add(m)
  }
  return map
}

// --- Arches + signs -----------------------------------------------------------------------------
const m4 = new Matrix4()
function placeOnPath(obj, s, a = 0, lift = 0) {
  const f = frameAt(s, makeFrame())
  const p = surfacePoint(s, a, lift, { x: 0, y: 0, z: 0 }, f)
  // Local X = R, Y = up (level), Z = -T (faces back up the slide, toward riders).
  const tl = Math.hypot(f.t.x, f.t.z) || 1
  m4.makeBasis({ x: f.r.x, y: 0, z: f.r.z }, { x: 0, y: 1, z: 0 }, { x: -f.t.x / tl, y: 0, z: -f.t.z / tl })
  obj.quaternion.setFromRotationMatrix(m4)
  obj.position.set(p.x, p.y, p.z)
  return f
}
function buildArches(root) {
  const arches = []
  SLIDE_SECTIONS.forEach((sec, i) => {
    const s = i === 0 ? 7 : sec.start + 14
    if (P.inLoop(s, 20)) return
    const g = new Group()
    const stripes = tex(paintStripes(sec.bar[0], '#ffffff', 10))
    const arch = new Mesh(new TorusGeometry(12.2, 0.95, 10, 48, Math.PI), new MeshStandardMaterial({ map: stripes, roughness: 0.35, emissive: sec.glow ? sec.key : '#000000', emissiveIntensity: sec.glow ? 0.35 : 0 }))
    arch.castShadow = true
    g.add(arch)
    // Little ball lights along the arch.
    const bulbs = new InstancedMesh(new SphereGeometry(0.32, 8, 6), new MeshStandardMaterial({ color: '#ffffff', emissive: '#fff3b0', emissiveIntensity: 1.6 }), 13)
    const o = new Object3D()
    for (let k = 0; k < 13; k++) {
      const t = (k / 12) * Math.PI
      o.position.set(Math.cos(t) * 12.2, Math.sin(t) * 12.2, 1.0)
      o.updateMatrix()
      bulbs.setMatrixAt(k, o.matrix)
    }
    g.add(bulbs)
    const sign = label(sec.sign, 3.4, { color: '#ffffff', outline: '#15131c', outlineWidth: 16 })
    sign.position.set(0, 14.6, 0)
    g.add(sign)
    placeOnPath(g, s, 0, -0.4)
    root.add(g)
    arches.push({ s, g, bulbs })
  })
  return arches
}

// --- Landmarks (one theme prop pair per section) ------------------------------------------------
const std = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.45, ...extra })
function textBand(text, bg, fg, w = 512, h = 128) {
  const [c, g] = canvas(w, h)
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.font = `700 ${Math.round(h * 0.62)}px Fredoka, "Arial Black", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = h * 0.08
  g.strokeStyle = '#15131c'
  for (const x of [w * 0.25, w * 0.75]) {
    g.strokeText(text, x, h / 2)
    g.fillStyle = fg
    g.fillText(text, x, h / 2)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
function landmark(kind, sec) {
  const g = new Group()
  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }
  switch (kind) {
    case 'ball': {
      const m = new MeshStandardMaterial({ map: tex(paintStripes('#ff3b4f', '#ffffff', 2)), roughness: 0.3 })
      const stripes = tex(paintStripes('#2f8cff', '#ffe14a', 6))
      add(new SphereGeometry(6.5, 32, 20), new MeshStandardMaterial({ map: stripes, roughness: 0.3 }), 0, 6.5, 0)
      add(new SphereGeometry(1.4, 12, 8), m, 0, 13, 0)
      break
    }
    case 'barrel': {
      add(new CylinderGeometry(4.6, 4.6, 11, 24), std('#3fbf2a'), 0, 5.5, 0)
      for (const y of [1.4, 5.5, 9.6]) add(new TorusGeometry(4.7, 0.35, 8, 28), std('#1f6a1a'), 0, y, 0).rotation.x = Math.PI / 2
      add(new CylinderGeometry(4.2, 4.2, 0.4, 24), std('#a6ff3a', { emissive: '#7aff1a', emissiveIntensity: 0.8 }), 0, 11.1, 0)
      const band = add(new CylinderGeometry(4.65, 4.65, 3, 24, 1, true), new MeshStandardMaterial({ map: textBand('TOXIC', '#ffe21c', '#15131c'), roughness: 0.5 }), 0, 5.5, 0)
      band.castShadow = false
      break
    }
    case 'bar': {
      add(new BoxGeometry(16, 2.2, 9), std('#6e3a1a'), 0, 1.1, 0)
      const sq = new BoxGeometry(2.6, 0.9, 2.4)
      const m = std('#8a4a22')
      for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) add(sq, m, -6 + x * 3, 2.6, -2.8 + z * 2.8)
      add(new BoxGeometry(6, 2.6, 9.4), std('#e83a3a'), 6.5, 1.3, 0)
      g.rotation.z = 0.25
      break
    }
    case 'carton': {
      add(new BoxGeometry(8, 12, 8), new MeshStandardMaterial({ map: textBand('MILK', '#ffffff', '#2f6fff', 256, 256), roughness: 0.5 }), 0, 6, 0)
      const roof = add(new CylinderGeometry(5.7, 5.7, 8, 3), std('#2f6fff'), 0, 13.2, 0)
      roof.rotation.z = Math.PI / 2
      roof.scale.set(0.7, 1, 1)
      add(new BoxGeometry(8.2, 0.6, 1.2), std('#ffffff'), 0, 16.4, 0)
      break
    }
    case 'jar': {
      add(new CylinderGeometry(5.6, 5.6, 11, 28), std('#ffb000', { roughness: 0.15, metalness: 0.1, emissive: '#7a4a00', emissiveIntensity: 0.3 }), 0, 5.5, 0)
      add(new CylinderGeometry(5, 5, 1.6, 28), std('#c97a1a'), 0, 11.8, 0)
      add(new CylinderGeometry(5.65, 5.65, 3.6, 28, 1, true), new MeshStandardMaterial({ map: textBand('HONEY', '#fff3d0', '#ff8a00'), roughness: 0.6 }), 0, 5.6, 0)
      break
    }
    case 'can': {
      add(new CylinderGeometry(4.6, 4.6, 13, 28), new MeshStandardMaterial({ map: textBand('SODA', '#ff3f8a', '#ffffff'), roughness: 0.25, metalness: 0.35 }), 0, 6.5, 0)
      add(new CylinderGeometry(4, 4.6, 0.8, 28), std('#d8dde8', { metalness: 0.8, roughness: 0.25 }), 0, 13.4, 0)
      add(new TorusGeometry(1, 0.22, 6, 16), std('#d8dde8', { metalness: 0.8, roughness: 0.25 }), 1.5, 13.9, 0).rotation.x = Math.PI / 2
      break
    }
    case 'box': {
      add(new BoxGeometry(9, 13, 5), new MeshStandardMaterial({ map: textBand('JUICE', '#ff8a00', '#ffffff', 256, 256), roughness: 0.5 }), 0, 6.5, 0)
      add(new SphereGeometry(2.4, 16, 12), std('#ff9a1f'), -2, 8, 2.8)
      const straw = add(new CylinderGeometry(0.4, 0.4, 7, 10), std('#ff4fd8'), 2.5, 15, 0)
      straw.rotation.z = -0.3
      break
    }
    case 'volcano': {
      add(new ConeGeometry(15, 17, 9), std('#5a3424', { flatShading: true }), 0, 8.5, 0)
      add(new ConeGeometry(5.2, 3, 9, 1, true), std('#ff5a00', { emissive: '#ff4a00', emissiveIntensity: 2.2 }), 0, 16.2, 0).rotation.x = Math.PI
      add(new CylinderGeometry(4.6, 4.6, 0.3, 12), std('#ff7a1f', { emissive: '#ff5a00', emissiveIntensity: 2.5 }), 0, 15.5, 0)
      break
    }
    case 'gold': {
      const bar = new BoxGeometry(5, 1.8, 2.6)
      const m = std('#ffcf2a', { metalness: 0.85, roughness: 0.22, emissive: '#7a5200', emissiveIntensity: 0.25 })
      const layers = [[-6, -3, 0, 3, 6], [-4.5, -1.5, 1.5, 4.5], [-3, 0, 3], [-1.5, 1.5], [0]]
      layers.forEach((row, y) => row.forEach((x, k) => add(bar, m, x, 0.9 + y * 1.8, (k % 2) * 0.4 - 0.2)))
      break
    }
    // --- World 2 (frost) ---
    case 'snowman': {
      const snow = std('#ffffff', { roughness: 0.8 })
      add(new SphereGeometry(5.5, 24, 16), snow, 0, 5, 0)
      add(new SphereGeometry(4, 24, 16), snow, 0, 12.2, 0)
      add(new SphereGeometry(2.9, 20, 14), snow, 0, 17.6, 0)
      add(new ConeGeometry(0.6, 3, 10), std('#ff8a1f'), 0, 17.6, 3.2).rotation.x = Math.PI / 2
      for (const x of [-1, 1]) add(new SphereGeometry(0.4, 8, 6), std('#15131c'), x * 1.1, 18.5, 2.4)
      add(new TorusGeometry(3.4, 0.8, 8, 24), std('#ff3f7a'), 0, 15.2, 0).rotation.x = Math.PI / 2
      add(new CylinderGeometry(2.1, 2.1, 3.4, 18), std('#15131c'), 0, 21.4, 0)
      add(new CylinderGeometry(3.2, 3.2, 0.4, 18), std('#15131c'), 0, 19.8, 0)
      break
    }
    case 'mug': {
      add(new CylinderGeometry(6, 5.4, 11, 28), std('#ff4f6a', { roughness: 0.3 }), 0, 5.5, 0)
      add(new CylinderGeometry(5.5, 5.5, 0.6, 28), std('#6e3a1a', { roughness: 0.15 }), 0, 10.8, 0)
      add(new TorusGeometry(3, 0.9, 10, 24), std('#ff4f6a', { roughness: 0.3 }), 6.4, 5.6, 0)
      for (const [x, z] of [[-1.5, 0.6], [1.6, -1.2], [0.2, 2]]) add(new SphereGeometry(1.5, 12, 10), std('#ffffff', { roughness: 0.9 }), x, 11.6, z)
      break
    }
    case 'icecream': {
      add(new ConeGeometry(4.2, 12, 20), std('#e3a25a', { flatShading: true }), 0, 6, 0).rotation.x = Math.PI
      const scoops = ['#9fffd8', '#ff9cc0', '#7a4a24']
      scoops.forEach((c, i) => add(new SphereGeometry(4.4 - i * 0.6, 22, 16), std(c, { roughness: 0.7 }), 0, 13 + i * 5, 0))
      add(new SphereGeometry(1.1, 12, 10), std('#ff2a3a', { roughness: 0.2 }), 0, 26.4, 0)
      break
    }
    case 'candycane': {
      const stripes = new MeshStandardMaterial({ map: tex(paintStripes('#ff2a3a', '#ffffff', 10)), roughness: 0.3 })
      const pole = add(new CylinderGeometry(1.5, 1.5, 20, 16), stripes, 0, 10, 0)
      pole.rotation.z = 0.06
      const hook = add(new TorusGeometry(3.6, 1.5, 12, 24, Math.PI), stripes, -3.5, 20, 0)
      hook.rotation.z = 0
      break
    }
    case 'crystal': {
      const m = std('#9fe8ff', { roughness: 0.1, metalness: 0.2, emissive: '#6a3cff', emissiveIntensity: 0.6, flatShading: true })
      for (const [x, z, h, r] of [[0, 0, 22, 3.6], [4, 2, 14, 2.4], [-4, 1, 12, 2.2], [1.5, -4, 10, 2], [-2, 4, 9, 1.8]]) {
        const c = add(new ConeGeometry(r, h, 6), m, x, h / 2, z)
        c.rotation.z = x * 0.04
      }
      break
    }
    // --- World 3 (desert) ---
    case 'pyramid': {
      add(new ConeGeometry(17, 18, 4), std('#f2c66d', { flatShading: true }), 0, 9, 0).rotation.y = Math.PI / 4
      add(new ConeGeometry(2.4, 2.6, 4), std('#ffd23a', { metalness: 0.7, roughness: 0.25, emissive: '#7a5200', emissiveIntensity: 0.3 }), 0, 17.4, 0).rotation.y = Math.PI / 4
      break
    }
    case 'cactus': {
      const m = std('#3fbf3a', { roughness: 0.6 })
      add(new CylinderGeometry(2.2, 2.4, 18, 12), m, 0, 9, 0)
      add(new SphereGeometry(2.2, 12, 10), m, 0, 18, 0)
      for (const s of [-1, 1]) {
        add(new CylinderGeometry(1.2, 1.2, 5, 10), m, s * 4, 9 + s, 0).rotation.z = Math.PI / 2
        add(new CylinderGeometry(1.2, 1.2, 6, 10), m, s * 6, 12 + s, 0)
        add(new SphereGeometry(1.2, 10, 8), m, s * 6, 15 + s, 0)
      }
      add(new SphereGeometry(1, 10, 8), std('#ff5fa0'), 0, 20.2, 0)
      break
    }
    case 'sun': {
      add(new CylinderGeometry(1, 1.4, 10, 10), std('#c98a3a'), 0, 5, 0)
      add(new SphereGeometry(6, 24, 18), std('#ffb21c', { emissive: '#ff7a00', emissiveIntensity: 1.1 }), 0, 16, 0)
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const r = add(new ConeGeometry(1.2, 4, 6), std('#ffe14a', { emissive: '#ff9a00', emissiveIntensity: 0.9 }), Math.cos(a) * 8, 16 + Math.sin(a) * 8, 0)
        r.rotation.z = a - Math.PI / 2
      }
      break
    }
    case 'palm': {
      const trunk = std('#a8743a', { flatShading: true })
      for (let k = 0; k < 6; k++) add(new CylinderGeometry(1.1 - k * 0.06, 1.2 - k * 0.06, 3.2, 8), trunk, Math.sin(k * 0.4) * 1.4, 1.6 + k * 3, 0)
      const leaf = std('#2fd04a', { side: DoubleSide })
      for (let k = 0; k < 7; k++) {
        const l = add(new ConeGeometry(1.4, 9, 4), leaf, 2.2, 19, 0)
        l.rotation.set(Math.PI / 2 - 0.5, (k / 7) * Math.PI * 2, 0)
        l.position.set(2.2 + Math.cos((k / 7) * Math.PI * 2) * 4, 18.4, Math.sin((k / 7) * Math.PI * 2) * 4)
      }
      for (const [x, z] of [[1.2, 1], [3, -0.8], [2, 0.6]]) add(new SphereGeometry(0.9, 10, 8), std('#7a4a24'), x, 18, z)
      break
    }
    case 'obelisk': {
      const m = std('#ffcf2a', { metalness: 0.8, roughness: 0.25, emissive: '#7a3a00', emissiveIntensity: 0.4 })
      add(new BoxGeometry(5, 2, 5), std('#c98a3a'), 0, 1, 0)
      add(new CylinderGeometry(1.4, 2.4, 24, 4), m, 0, 14, 0).rotation.y = Math.PI / 4
      add(new ConeGeometry(1.4 * Math.SQRT2, 3, 4), m, 0, 27.5, 0)
      break
    }
  }
  return g
}
// The look of each world's land (worldStudMaterial top / side colours, trees, sky dressing).
const THEMES = {
  meadow: { top: '#3ad24a', side: '#9a6236', trees: 'tree', clouds: 1, pillar: '#eef2ff' },
  desert: { top: '#f2c66d', side: '#c98a3a', trees: 'cactus', clouds: 0.35, pillar: '#f6e2b8' },
  frost: { top: '#f4faff', side: '#8fc8f0', trees: 'pine', clouds: 0.8, pillar: '#e8f6ff' },
}

function buildLandmarks(root, terrain, theme) {
  const rnd = mulberry32(404)
  const out = []
  SLIDE_SECTIONS.forEach((sec, i) => {
    const end = i + 1 < SLIDE_SECTIONS.length ? SLIDE_SECTIONS[i + 1].start : LENGTH
    const flat = P.world.flat ?? 40
    const spots = i === 0 ? [[flat + 40, 1], [flat + 95, -1]] : [[sec.start + 46, i % 2 ? 1 : -1], [sec.start + (end - sec.start) * 0.55, i % 2 ? -1 : 1]]
    for (let [s, side] of spots) {
      if (P.inLoop(s, 30)) s += 80
      // On the spiral the inside of the turn is the tower: landmarks stand outside it.
      if (theme === 'frost') side = -1
      const g = landmark(sec.landmark, sec)
      const f = frameAt(s, makeFrame())
      const d = (theme === 'frost' ? 36 : 30) + rnd() * 8
      const x = f.p.x + f.r.x * side * d
      const z = f.p.z + f.r.z * side * d
      const y = f.p.y - 7 - rnd() * 4
      g.position.set(x, y, z)
      g.rotation.y = Math.atan2(f.t.x, f.t.z) + Math.PI + side * 0.6 + g.rotation.y
      g.scale.setScalar(1.15)
      root.add(g)
      terrain.pedestal(x, z, y, 20)
      out.push({ g, kind: sec.landmark, s, x, y, z })
    }
  })
  return out
}

// --- Terrain, trees, clouds, pillars ---------------------------------------------------------
// One instanced lego-block material whose studs are in world space (any block size
// keeps 1:1 studs): grass on top, dirt down the sides.
function worldStudMaterial(top, side) {
  const { color, normal } = studMaps()
  const m = new MeshStandardMaterial({ map: color, normalMap: normal, roughness: 0.6 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTop = { value: new Color(top) }
    sh.uniforms.uSide = { value: new Color(side) }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTop;').replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      {
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 wn = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vec2 wuv = abs(wn.y) > 0.5 ? wp.xz : abs(wn.x) > 0.5 ? wp.zy : wp.xy;
        vTop = wn.y > 0.5 ? 1.0 : 0.0;
        vMapUv = (mapTransform * vec3(wuv, 1.0)).xy;
        vNormalMapUv = (normalMapTransform * vec3(wuv, 1.0)).xy;
      }`,
    )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTop;\nuniform vec3 uSide;\nvarying float vTop;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(uSide, uTop, vTop);')
  }
  return m
}

// The blocky land under and beside the slide, stepping down with it. `islands`: no ground
// under the slide (the spiral's coils sit over each other), just floating blocks outside.
function buildTerrain(root, theme, { islands = false, centre = null, keepOut = 0 } = {}) {
  const rnd = mulberry32(2024 + P.world.id)
  const blocks = [] // [cx, top, cz, w, d]
  const f = makeFrame()
  const p = { x: 0, y: 0, z: 0 }
  // The lowest the slide gets over a block's footprint (so no block ever pokes through).
  const clearTop = (cx, cz, half, s) => {
    let min = Infinity
    const i0 = islands ? 0 : Math.max(0, Math.floor(s - 420))
    const i1 = islands ? sampleCount - 1 : Math.min(sampleCount - 1, Math.ceil(s + 420))
    for (let i = i0; i <= i1; i += 3) {
      samplePos(i, p)
      if (Math.abs(p.x - cx) < half + 14 && Math.abs(p.z - cz) < half + 14) min = Math.min(min, p.y)
    }
    return min
  }
  const add = (cx, cz, w, d, top, s) => {
    if (centre && Math.hypot(cx - centre.x, cz - centre.z) < keepOut + Math.max(w, d) / 2) return
    const lim = clearTop(cx, cz, Math.max(w, d) / 2, s)
    if (Number.isFinite(lim)) {
      if (islands) return // never under a coil
      top = Math.min(top, lim - 6)
    }
    blocks.push([cx, top, cz, w, d])
  }
  const flat = P.world.flat ?? 40
  const start = P.world.id === 1 ? HUB.cut + 6 : flat - 20
  for (let s = start; s < LENGTH + 60; s += islands ? 16 : 24) {
    frameAt(s, f)
    const y = f.p.y
    if (!islands) add(f.p.x + (rnd() - 0.5) * 6, f.p.z + (rnd() - 0.5) * 6, 26 + rnd() * 10, 26 + rnd() * 10, y - 24 - rnd() * 12, s)
    for (const side of islands ? [-1] : [-1, 1]) {
      for (let k = 0; k < (islands ? 3 : 4); k++) {
        const w = 26 + rnd() * 20
        const dist = 16 + w / 2 + k * 34 + rnd() * 10
        const cx = f.p.x + f.r.x * side * dist + (rnd() - 0.5) * 8
        const cz = f.p.z + f.r.z * side * dist + (rnd() - 0.5) * 8
        const top = y - 5 - k * 6 - rnd() * 16 + (k >= 2 ? rnd() * 14 : 0)
        add(cx, cz, w, 26 + rnd() * 20, top, s)
      }
    }
  }
  // Pedestals asked for by landmarks.
  const extra = []
  return {
    pedestal(x, z, top, size) {
      extra.push([x, top, z, size, size])
    },
    finish() {
      // Far ground: big slabs stepping down with the slide, so the land runs to the fog.
      const far = []
      if (islands) {
        const yMin = P.heightAt(LENGTH)
        far.push([centre.x, yMin - 70, centre.z, 1400, 1400])
      } else {
        for (let s = start + 140; s < LENGTH + 400; s += 400) {
          frameAt(s, f)
          far.push([f.p.x, f.p.y - 72, f.p.z, 820, 820])
        }
      }
      const all = blocks.concat(extra, far)
      const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), worldStudMaterial(THEMES[theme].top, THEMES[theme].side), all.length)
      const o = new Object3D()
      all.forEach(([x, top, z, w, d], i) => {
        // Islands float: shallow blocks. Ground runs deep.
        const depth = islands && i < blocks.length + extra.length ? 14 + (i % 5) * 4 : 420
        o.position.set(x, top - depth / 2, z)
        o.scale.set(w, depth, d)
        o.updateMatrix()
        mesh.setMatrixAt(i, o.matrix)
      })
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      root.add(mesh)
      return all
    },
  }
}

function buildTrees(root, blocks, kind) {
  const rnd = mulberry32(99)
  const spots = []
  for (const [x, top, z, w, d] of blocks) {
    if (w < 20 || w > 400 || rnd() < (kind === 'cactus' ? 0.6 : 0.45)) continue
    const n = 1 + Math.floor(rnd() * 2)
    for (let k = 0; k < n; k++) spots.push([x + (rnd() - 0.5) * (w - 8), top, z + (rnd() - 0.5) * (d - 8), 0.9 + rnd() * 0.6])
  }
  const box = new BoxGeometry(1, 1, 1)
  const o = new Object3D()
  if (kind === 'pine') {
    // Snowy pines: a trunk and three stacked cones, white tips.
    const trunks = new InstancedMesh(box, worldStudMaterial('#8a5a33', '#8a5a33'), spots.length)
    const cones = new InstancedMesh(new ConeGeometry(1, 1, 7), new MeshStandardMaterial({ color: '#2f9a5a', roughness: 0.7, flatShading: true }), spots.length * 3)
    const caps = new InstancedMesh(new ConeGeometry(1, 1, 7), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), spots.length)
    spots.forEach(([x, y, z, s], i) => {
      o.position.set(x, y + 1.5 * s, z)
      o.scale.set(1.2 * s, 3 * s, 1.2 * s)
      o.updateMatrix()
      trunks.setMatrixAt(i, o.matrix)
      for (let k = 0; k < 3; k++) {
        o.position.set(x, y + (4 + k * 2.6) * s, z)
        o.scale.set((4.6 - k * 1.2) * s, 4 * s, (4.6 - k * 1.2) * s)
        o.updateMatrix()
        cones.setMatrixAt(i * 3 + k, o.matrix)
      }
      o.position.set(x, y + 10.4 * s, z)
      o.scale.set(1.5 * s, 1.6 * s, 1.5 * s)
      o.updateMatrix()
      caps.setMatrixAt(i, o.matrix)
    })
    trunks.castShadow = cones.castShadow = true
    for (const m of [trunks, cones, caps]) m.computeBoundingSphere()
    root.add(trunks, cones, caps)
    return
  }
  if (kind === 'cactus') {
    const m = worldStudMaterial('#4fd64a', '#3fbf3a')
    const parts = new InstancedMesh(box, m, spots.length * 5)
    spots.forEach(([x, y, z, s], i) => {
      const put = (k, px, py, pz, sx, sy, sz) => {
        o.position.set(x + px * s, y + py * s, z + pz * s)
        o.scale.set(sx * s, sy * s, sz * s)
        o.updateMatrix()
        parts.setMatrixAt(i * 5 + k, o.matrix)
      }
      put(0, 0, 4, 0, 1.6, 8, 1.6)
      put(1, -1.6, 3.6, 0, 1.8, 1, 1)
      put(2, -2.2, 5, 0, 1, 2.8, 1)
      put(3, 1.6, 4.8, 0, 1.8, 1, 1)
      put(4, 2.2, 6, 0, 1, 2.6, 1)
    })
    parts.castShadow = true
    parts.computeBoundingSphere()
    root.add(parts)
    return
  }
  const trunks = new InstancedMesh(box, worldStudMaterial('#8a5a33', '#8a5a33'), spots.length)
  const leaves = new InstancedMesh(box, worldStudMaterial('#4fe05a', '#38c843'), spots.length * 2)
  spots.forEach(([x, y, z, s], i) => {
    o.position.set(x, y + 2.6 * s, z)
    o.scale.set(1.4 * s, 5.2 * s, 1.4 * s)
    o.updateMatrix()
    trunks.setMatrixAt(i, o.matrix)
    o.position.set(x, y + 6.2 * s, z)
    o.scale.set(6.2 * s, 3.2 * s, 6.2 * s)
    o.updateMatrix()
    leaves.setMatrixAt(i * 2, o.matrix)
    o.position.set(x, y + 8.8 * s, z)
    o.scale.set(3.6 * s, 2.4 * s, 3.6 * s)
    o.updateMatrix()
    leaves.setMatrixAt(i * 2 + 1, o.matrix)
  })
  trunks.castShadow = leaves.castShadow = true
  trunks.computeBoundingSphere()
  leaves.computeBoundingSphere()
  root.add(trunks, leaves)
}

function buildClouds(root, density, side = 0) {
  const rnd = mulberry32(5150 + P.world.id)
  const puffs = []
  const f = makeFrame()
  for (let s = (P.world.flat ?? 40) + 20; s < LENGTH; s += (30 + rnd() * 30) / density) {
    frameAt(s, f)
    const sd = side || (rnd() < 0.5 ? -1 : 1)
    const d = 32 + rnd() * 50
    const cx = f.p.x + f.r.x * sd * d
    const cz = f.p.z + f.r.z * sd * d
    const cy = f.p.y + 2 + rnd() * 14
    const n = 3 + Math.floor(rnd() * 3)
    for (let k = 0; k < n; k++) puffs.push([cx + (rnd() - 0.5) * 12, cy + (rnd() - 0.3) * 3, cz + (rnd() - 0.5) * 12, 3 + rnd() * 3.5])
  }
  const mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true, emissive: '#ffffff', emissiveIntensity: 0.18 }), puffs.length)
  const o = new Object3D()
  puffs.forEach(([x, y, z, r], i) => {
    o.position.set(x, y, z)
    o.scale.set(r * 1.3, r, r * 1.1)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  mesh.computeBoundingSphere()
  root.add(mesh)
}

// Pillars straight down from the slide (none inside a loop: those get a big base instead).
function buildPillars(root, color) {
  const spots = []
  const p = { x: 0, y: 0, z: 0 }
  const from = P.world.id === 1 ? HUB.cut + 10 : (P.world.flat ?? 40) - 10
  for (let s = from; s < LENGTH; s += 22) {
    if (P.inLoop(s, 12)) continue
    surfacePoint(s, 0, -0.7, p)
    spots.push([p.x, p.y, p.z, 1.1])
  }
  // Loops stand on two fat legs.
  for (const l of P.loops) {
    for (const s of [l.s + l.L * 0.02, l.s + l.L * 0.98]) {
      surfacePoint(s, 0, -0.7, p)
      spots.push([p.x, p.y, p.z, 2.4])
    }
  }
  const mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 12), new MeshStandardMaterial({ color, roughness: 0.4 }), spots.length)
  const o = new Object3D()
  spots.forEach(([x, y, z, r], i) => {
    o.position.set(x, y - 60, z)
    o.scale.set(r, 120, r)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
  })
  mesh.computeBoundingSphere()
  mesh.castShadow = true
  root.add(mesh)
}

// --- World 2: the frosted tower in the middle of the spiral, struts out to every coil ----------
function spiralCentre() {
  const f = makeFrame()
  const r = P.world.radius ?? 70
  let x = 0
  let z = 0
  let n = 0
  for (let s = (P.world.flat ?? 40) + 200; s < LENGTH; s += 37) {
    frameAt(s, f)
    x += f.p.x + f.r.x * r
    z += f.p.z + f.r.z * r
    n++
  }
  return { x: x / n, z: z / n }
}
function buildFrostTower(root, c) {
  const r = (P.world.radius ?? 70) - AMAX - 16
  const top = P.START.y + 34
  const bottom = P.heightAt(LENGTH) - 80
  const g = new Group()
  g.position.set(c.x, 0, c.z)
  const tiers = ['#ffe0b8', '#ff9cc0', '#ffe0b8', '#9fe8ff', '#ffe0b8', '#c8a2ff']
  const h = (top - bottom) / tiers.length
  tiers.forEach((col, i) => {
    const rr = r * (1 - i * 0.05)
    const y0 = bottom + i * h
    const cake = new Mesh(new CylinderGeometry(rr, rr, h, 40), new MeshStandardMaterial({ color: col, roughness: 0.75 }))
    cake.position.y = y0 + h / 2
    cake.receiveShadow = true
    g.add(cake)
    // Frosting band with drips at the top of each tier.
    const frost = new Mesh(new TorusGeometry(rr, 2.4, 10, 48), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }))
    frost.rotation.x = Math.PI / 2
    frost.position.y = y0 + h
    g.add(frost)
    const drips = new InstancedMesh(new SphereGeometry(1, 10, 8), frost.material, 18)
    const o = new Object3D()
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2 + i
      o.position.set(Math.cos(a) * rr, y0 + h - 3 - (k % 3) * 2, Math.sin(a) * rr)
      o.scale.set(1.8, 3.5 + (k % 3) * 1.5, 1.8)
      o.updateMatrix()
      drips.setMatrixAt(k, o.matrix)
    }
    drips.computeBoundingSphere()
    g.add(drips)
  })
  // Candles on top.
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    const cx = Math.cos(a) * r * 0.55
    const cz = Math.sin(a) * r * 0.55
    const candle = new Mesh(new CylinderGeometry(1.6, 1.6, 14, 12), new MeshStandardMaterial({ map: tex(paintStripes('#ffffff', ['#ff3f7a', '#5fc8ff', '#ffd21c'][k % 3], 6)), roughness: 0.4 }))
    candle.position.set(cx, top + 7, cz)
    candle.rotation.z = 0.0
    g.add(candle)
    const flame = new Mesh(new SphereGeometry(1.4, 12, 10), new MeshStandardMaterial({ color: '#ffd21c', emissive: '#ff8a00', emissiveIntensity: 2.4 }))
    flame.scale.set(1, 1.8, 1)
    flame.position.set(cx, top + 16, cz)
    g.add(flame)
  }
  root.add(g)
  // Struts from each coil in to the tower (every 26 m).
  const f = makeFrame()
  const spots = []
  for (let s = (P.world.flat ?? 40) + 70; s < LENGTH - 10; s += 26) {
    frameAt(s, f)
    const px = f.p.x + f.r.x * (AMAX + 0.5)
    const pz = f.p.z + f.r.z * (AMAX + 0.5)
    const dx = c.x - px
    const dz = c.z - pz
    const d = Math.hypot(dx, dz)
    const len = Math.max(2, d - r + 1)
    spots.push([px + (dx / d) * (len / 2), f.p.y - 1.4, pz + (dz / d) * (len / 2), len, Math.atan2(dx, dz)])
  }
  const struts = new InstancedMesh(new BoxGeometry(1.6, 1.2, 1), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }), spots.length)
  const o = new Object3D()
  spots.forEach(([x, y, z, len, yaw], i) => {
    o.position.set(x, y, z)
    o.rotation.set(0, yaw, 0)
    o.scale.set(1, 1, len)
    o.updateMatrix()
    struts.setMatrixAt(i, o.matrix)
  })
  struts.castShadow = true
  struts.computeBoundingSphere()
  root.add(struts)
  // Snow falling all round the spiral.
  createEmitter(root, {
    boxes: [{ x: c.x, y: (top + bottom) / 2 + 40, z: c.z, sx: 220, sy: (top - bottom) / 2 + 40, sz: 220 }],
    count: 900,
    life: 9,
    velocity: [0.6, -3.2, 0.3],
    spread: [0.8, 0.6, 0.8],
    size: 0.5,
    color: '#ffffff',
    intensity: 1.3,
    opacity: 0.9,
    sprite: 'dot',
    seed: 222,
  })
}

// --- World 3: heat haze motes and tumbleweeds of sand ------------------------------------------
function buildDesertSky(root) {
  const f = makeFrame()
  const boxes = []
  for (let s = 100; s < LENGTH; s += 300) {
    frameAt(s, f)
    boxes.push({ x: f.p.x, y: f.p.y + 6, z: f.p.z, sx: 90, sy: 10, sz: 90 })
  }
  createEmitter(root, { boxes, count: 500, life: 6, velocity: [3, 0.4, 1], spread: [1, 0.5, 1], size: 0.35, color: '#ffe0a0', intensity: 1.2, opacity: 0.7, sprite: 'dot', seed: 333 })
}

// Distance markers along the lips.
function buildMarkers(root) {
  for (let d = 100; d < LENGTH - 50; d += 100) {
    if (P.inLoop(d, 6)) continue
    const big = d % 500 === 0
    const m = label(`${commas(d)}m`, big ? 2.6 : 1.8, { color: big ? '#ffe21c' : '#ffffff', outline: '#123a7a' })
    const p = surfacePoint(d, (d % 200 ? -1 : 1) * (AMAX + 0.3), 2.4, { x: 0, y: 0, z: 0 })
    m.position.set(p.x, p.y, p.z)
    root.add(m)
  }
}

// The world's name painted on the entry ("SLIDE ZONE" in World 1).
function buildEntry(root) {
  const text = P.world.id === 1 ? 'SLIDE ZONE' : P.world.name.toUpperCase()
  const [c, g] = canvas(1024, 256)
  let size = 190
  g.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
  while (g.measureText(text).width > 960 && size > 60) g.font = `700 ${(size -= 10)}px Fredoka, "Arial Black", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = 22
  g.strokeStyle = 'rgba(16,40,120,0.95)'
  g.strokeText(text, 512, 128)
  g.fillStyle = '#ffffff'
  g.fillText(text, 512, 128)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const zone = new Mesh(new PlaneGeometry(15, 3.75), new MeshStandardMaterial({ map: t, transparent: true, roughness: 0.3, depthWrite: false, side: DoubleSide }))
  const f = frameAt(22, makeFrame())
  zone.position.set(f.p.x, f.p.y + LANE.keyHeight + 0.09, f.p.z)
  zone.rotation.set(-Math.PI / 2, 0, -Math.PI / 2)
  zone.renderOrder = 3
  root.add(zone)
}

// The giant portal over the end of the slide: the way into the next world (or home from the
// last one). Its sign says whether it is open yet.
function buildEndPortal(root) {
  const next = WORLDS[P.world.id] // null after the last world
  const colors = next?.theme === 'frost' ? ['#1f5cff', '#bff4ff', '#5fc8ff'] : next?.theme === 'desert' ? ['#d44a00', '#ffe14a', '#ff9a1f'] : ['#6a1fff', '#ff7ad9', '#c64fff']
  const portal = buildSwirlPortal(10.5, colors)
  const g = new Group()
  g.add(portal.group)
  portal.group.position.y = 11.5
  // Studded towers each side.
  const towerMat = new MeshStandardMaterial({ color: colors[2], roughness: 0.4, emissive: colors[0], emissiveIntensity: 0.25 })
  for (const s of [-1, 1]) {
    const t = new Mesh(new BoxGeometry(2.6, 24, 2.6), towerMat)
    t.position.set(s * 13.2, 10, 0)
    t.castShadow = true
    g.add(t)
  }
  const title = label(next ? next.title : 'HOME', 4.2, { color: '#ffffff', outline: '#2a0a66', outlineWidth: 18 })
  title.position.set(0, 27.5, 0)
  g.add(title)
  const sub = dynLabel(2.2, { colors: ['#ffe21c'], outline: '#2a0a66' })
  sub.sprite.position.set(0, 24.6, 0)
  g.add(sub.sprite)
  placeOnPath(g, P.portalS, 0, -0.2)
  root.add(g)
  // Sparkles pouring out of it toward the riders.
  const f = frameAt(P.portalS, makeFrame())
  createEmitter(root, {
    boxes: [{ x: f.p.x, y: f.p.y + 11.5, z: f.p.z, sx: 7, sy: 7, sz: 1 }],
    count: 160,
    life: 2.4,
    velocity: [-f.t.x * 5, 0.8, -f.t.z * 5],
    spread: [1.2, 1.2, 1.2],
    size: 0.5,
    color: colors[1],
    intensity: 2.4,
    sprite: 'sparkle',
    twinkle: 7,
    seed: 900 + P.world.id,
  })
  return {
    group: g,
    s: P.portalS,
    update(t, open, text) {
      portal.update(t)
      portal.setOpen(open)
      sub.set(text)
    },
  }
}

// Builds every static part of one world's slide. `path` = slidePath.createPath(world).
export function buildSlideWorld(scene, path) {
  P = path
  SLIDE_SECTIONS = path.sections
  LENGTH = path.LENGTH
  frameAt = path.frameAt
  sectionAt = path.sectionAt
  surfacePoint = path.surfacePoint
  samplePos = path.samplePos
  sampleCount = path.sampleCount
  const theme = path.world.theme ?? 'meadow'
  const look = THEMES[theme]
  const root = new Group()
  scene.add(root)
  buildShell(root)
  const liquidMap = buildLiquid(root)
  const arches = buildArches(root)
  let centre = null
  if (theme === 'frost') {
    centre = spiralCentre()
    buildFrostTower(root, centre)
  }
  const terrain = buildTerrain(root, theme, theme === 'frost' ? { islands: true, centre, keepOut: (path.world.radius ?? 70) + 6 } : {})
  const landmarks = buildLandmarks(root, terrain, theme)
  const blocks = terrain.finish()
  buildTrees(root, blocks, look.trees)
  buildClouds(root, look.clouds, theme === 'frost' ? -1 : 0)
  if (theme !== 'frost') buildPillars(root, look.pillar)
  if (theme === 'desert') buildDesertSky(root)
  buildMarkers(root)
  buildEntry(root)
  const portal = buildEndPortal(root)
  void InstancedBufferAttribute
  return { root, liquidMap, arches, landmarks, portal, centre }
}
