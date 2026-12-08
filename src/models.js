import {
  CanvasTexture,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { PETS } from './config.js'
import { mulberry32 } from './textures.js'

// Procedural models: swim tubes, pets and eggs. Everything is built from a few
// primitives with painted canvas textures; geometries and materials are shared.
const geoCache = new Map()
const geo = (key, make) => {
  let g = geoCache.get(key)
  if (!g) geoCache.set(key, (g = make()))
  return g
}
const matCache = new Map()
const mat = (key, make) => {
  let m = matCache.get(key)
  if (!m) matCache.set(key, (m = make()))
  return m
}
const std = (color, extra = {}) => mat(`std|${color}|${JSON.stringify(extra)}`, () => new MeshStandardMaterial({ color, roughness: 0.45, metalness: 0, ...extra }))
function add(parent, g, m, x = 0, y = 0, z = 0) {
  const o = new Mesh(g, m)
  o.position.set(x, y, z)
  o.castShadow = true
  parent.add(o)
  return o
}
function texture(c, repeatU = 1) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeatU, 1)
  t.anisotropy = 4
  return t
}

// --- Tubes ----------------------------------------------------------------------------
// Torus UVs: u runs round the ring, v round the tube (v = 0.25 is the top surface).
function paintTube(kind, [a, b], parts = {}) {
  const w = 256
  const h = 128
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const rand = mulberry32(kind.length * 97 + 13)
  ctx.fillStyle = a
  ctx.fillRect(0, 0, w, h)
  if (kind === 'critter') {
    // Animal floats: a lighter band round the top, plus stripes / patches / flakes.
    ctx.fillStyle = b
    ctx.globalAlpha = parts.stripes ? 1 : 0.35
    if (parts.stripes) for (let i = 0; i < 10; i += 2) ctx.fillRect((i / 10) * w, 0, w / 10, h)
    else ctx.fillRect(0, h * 0.16, w, h * 0.18)
    ctx.globalAlpha = 1
    if (parts.patches || parts.flakes || parts.stars || parts.shell) {
      for (let i = 0; i < 22; i++) {
        ctx.fillStyle = parts.stars ? '#ffffff' : parts.shell ? b : parts.flakes ? '#ffffff' : b
        ctx.beginPath()
        const r = parts.stars ? 2 + rand() * 2 : parts.flakes ? 3 + rand() * 3 : 7 + rand() * 6
        ctx.arc(rand() * w, rand() * h, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else if (kind === 'stripe') {
    for (let i = 0; i < 8; i += 2) {
      ctx.fillStyle = b
      ctx.fillRect((i / 8) * w, 0, w / 8, h)
    }
  } else if (kind === 'donut') {
    // Frosting over the top half, wavy edge, sprinkles.
    ctx.fillStyle = b
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = a
    ctx.beginPath()
    ctx.moveTo(0, h * 0.02)
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * 0.5 + Math.sin(x * 0.2) * 6)
    ctx.lineTo(w, 0)
    ctx.fill()
    const cols = ['#ffffff', '#5fd2ff', '#ffe14a', '#7a3cff', '#3ee04a', '#ff4a4a']
    for (let i = 0; i < 90; i++) {
      ctx.save()
      ctx.translate(rand() * w, rand() * h * 0.45)
      ctx.rotate(rand() * Math.PI)
      ctx.fillStyle = cols[i % cols.length]
      ctx.fillRect(-4, -1.2, 8, 2.4)
      ctx.restore()
    }
  } else if (kind === 'melon') {
    ctx.fillStyle = b
    ctx.fillRect(0, h * 0.55, w, h * 0.45)
    ctx.fillStyle = '#9cf27a'
    ctx.fillRect(0, h * 0.5, w, h * 0.06)
    ctx.fillStyle = '#1f7a2a'
    for (let i = 0; i < 16; i++) ctx.fillRect((i / 16) * w, h * 0.6, 6, h * 0.4)
    ctx.fillStyle = '#1b1b1b'
    for (let i = 0; i < 40; i++) {
      ctx.beginPath()
      ctx.ellipse(rand() * w, rand() * h * 0.42, 2.5, 4, rand(), 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (kind === 'shark') {
    ctx.fillStyle = b
    ctx.fillRect(0, h * 0.55, w, h * 0.45)
  } else if (kind === 'galaxy') {
    const g = ctx.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#2a0b6b')
    g.addColorStop(0.35, a)
    g.addColorStop(0.6, '#1c1660')
    g.addColorStop(0.8, b)
    g.addColorStop(1, '#2a0b6b')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + rand() * 0.6})`
      const s = rand() < 0.1 ? 2.5 : 1.2
      ctx.fillRect(rand() * w, rand() * h, s, s)
    }
  } else if (kind === 'unicorn') {
    const cols = ['#ff7ad9', '#ffd84a', '#5fd2ff', '#a56cff']
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = cols[i % cols.length]
      ctx.globalAlpha = 0.35
      ctx.fillRect((i / 12) * w, 0, w / 24, h)
    }
    ctx.globalAlpha = 1
  }
  // Soft highlight band on the top and a shade underneath (reads as inflated plastic).
  const sh = ctx.createLinearGradient(0, 0, 0, h)
  sh.addColorStop(0, 'rgba(255,255,255,0.0)')
  sh.addColorStop(0.22, 'rgba(255,255,255,0.28)')
  sh.addColorStop(0.32, 'rgba(255,255,255,0.0)')
  sh.addColorStop(0.75, 'rgba(0,0,0,0.12)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.fillRect(0, 0, w, h)
  return c
}

function eye(parent, x, y, z, s = 1) {
  add(parent, geo('eye', () => new SphereGeometry(0.06, 12, 10)), std('#141414', { roughness: 0.2 }), x, y, z).scale.setScalar(s)
  add(parent, geo('glint', () => new SphereGeometry(0.022, 8, 6)), std('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), x + 0.02 * s, y + 0.025 * s, z + 0.05 * s)
}

// One tube, ring radius ~0.62 m (worn round the waist). Returns a Group facing +Z.
export function buildTube(def) {
  const g = new Group()
  const [a, b] = def.colors
  const tex = mat(`tubeTex|${def.id}`, () => texture(paintTube(def.kind, def.colors, def.parts)))
  const ringMat = mat(`tubeMat|${def.id}`, () =>
    new MeshStandardMaterial({
      map: tex,
      roughness: def.shine ? 0.18 : 0.32,
      metalness: def.shine ? 0.55 : 0,
      emissive: def.kind === 'galaxy' ? '#3a1a9a' : def.glow ? def.colors[0] : '#000000',
      emissiveIntensity: def.kind === 'galaxy' ? 0.6 : def.glow ? 0.22 : 0,
    }),
  )
  const ring = add(g, geo('torus', () => new TorusGeometry(0.6, 0.24, 18, 40)), ringMat)
  ring.rotation.x = Math.PI / 2

  if (def.kind === 'duck' || def.kind === 'flamingo' || def.kind === 'unicorn') {
    // A neck rising from the front of the ring, then the head.
    const neckCol = def.kind === 'unicorn' ? '#ffffff' : a
    const curve = def.kind === 'flamingo'
      ? new CatmullRomCurve3([new Vector3(0, 0.05, 0.62), new Vector3(0, 0.45, 0.78), new Vector3(0, 0.85, 0.62), new Vector3(0, 1.05, 0.78)])
      : new CatmullRomCurve3([new Vector3(0, 0.05, 0.6), new Vector3(0, 0.3, 0.72), new Vector3(0, 0.5, 0.7)])
    add(g, geo(`neck|${def.kind}`, () => new TubeGeometry(curve, 16, def.kind === 'flamingo' ? 0.09 : 0.15, 10)), std(neckCol))
    const top = curve.points[curve.points.length - 1]
    const head = add(g, geo('head', () => new SphereGeometry(0.22, 18, 14)), std(neckCol), top.x, top.y + 0.08, top.z)
    eye(g, 0.1, top.y + 0.15, top.z + 0.15)
    eye(g, -0.1, top.y + 0.15, top.z + 0.15)
    if (def.kind === 'duck') {
      const beak = add(g, geo('beak', () => new ConeGeometry(0.09, 0.22, 10)), std(b), 0, top.y + 0.05, top.z + 0.26)
      beak.rotation.x = Math.PI / 2
      beak.scale.set(1.4, 1, 0.6)
      const tail = add(g, geo('tail', () => new ConeGeometry(0.14, 0.3, 8)), std(a), 0, 0.2, -0.66)
      tail.rotation.x = -0.9
    } else if (def.kind === 'flamingo') {
      const beak = add(g, geo('fbeak', () => new ConeGeometry(0.07, 0.24, 8)), std('#222222'), 0, top.y + 0.02, top.z + 0.25)
      beak.rotation.x = Math.PI / 2 + 0.5
      head.scale.setScalar(0.8)
    } else {
      // Unicorn: spiral horn and a rainbow mane.
      const horn = add(g, geo('horn', () => new ConeGeometry(0.06, 0.34, 10)), std('#ffd84a', { metalness: 0.3, roughness: 0.25 }), 0, top.y + 0.38, top.z + 0.04)
      horn.rotation.x = 0.25
      const cols = ['#ff5fa8', '#ffd84a', '#5fd2ff', '#a56cff']
      for (let i = 0; i < 4; i++) add(g, geo('mane', () => new SphereGeometry(0.09, 10, 8)), std(cols[i]), 0, top.y + 0.2 - i * 0.12, top.z - 0.18 + i * 0.02)
      for (const s of [-1, 1]) {
        const ear = add(g, geo('uear', () => new ConeGeometry(0.05, 0.14, 6)), std('#ffffff'), s * 0.12, top.y + 0.3, top.z - 0.02)
        ear.rotation.z = -s * 0.3
      }
    }
  } else if (def.kind === 'shark') {
    const fin = add(g, geo('fin', () => new ConeGeometry(0.22, 0.5, 3)), std(a), 0, 0.42, -0.6)
    fin.scale.set(0.35, 1, 1.2)
    eye(g, 0.2, 0.18, 0.78, 1.2)
    eye(g, -0.2, 0.18, 0.78, 1.2)
    const tail = add(g, geo('stail', () => new ConeGeometry(0.2, 0.4, 3)), std(a), 0, 0.15, -0.95)
    tail.rotation.x = -Math.PI / 2
    tail.scale.set(0.35, 1, 1.4)
  } else if (def.kind === 'critter') {
    buildCritter(g, def)
  } else if (def.kind === 'galaxy') {
    // A ring of tiny glowing stars orbiting it.
    const starMat = mat('starMat', () => new MeshBasicMaterial({ color: '#ffffff' }))
    for (let i = 0; i < 10; i++) {
      const a2 = (i / 10) * Math.PI * 2
      add(g, geo('star', () => new SphereGeometry(0.035, 6, 5)), starMat, Math.cos(a2) * 0.95, 0.12 * Math.sin(i * 2), Math.sin(a2) * 0.95).castShadow = false
    }
  }
  g.userData.kind = def.kind
  return g
}

// Crate tubes (CRATE_TUBES): an animal head on the front of the ring, `parts` adding ears,
// wings, fins, claws, tentacles, horns ... in the two colours.
function buildCritter(g, def) {
  const [a, b] = def.colors
  const p = def.parts ?? {}
  const body = std(a, def.glow ? { emissive: a, emissiveIntensity: 0.2 } : {})
  const acc = std(b, def.glow ? { emissive: b, emissiveIntensity: 0.25 } : {})
  const hz = 0.72
  const hy = 0.28
  const head = add(g, geo('chead', () => new SphereGeometry(0.3, 18, 14)), body, 0, hy, hz)
  head.scale.set(1, 0.9, 0.9)
  if (p.eyesTop) {
    for (const s of [-1, 1]) {
      add(g, geo('ceyeb', () => new SphereGeometry(0.11, 12, 10)), body, s * 0.14, hy + 0.27, hz + 0.02)
      eye(g, s * 0.14, hy + 0.3, hz + 0.1, 1.1)
    }
  } else {
    eye(g, 0.12, hy + 0.08, hz + 0.26, 1.2)
    eye(g, -0.12, hy + 0.08, hz + 0.26, 1.2)
  }
  if (p.patches) for (const s of [-1, 1]) add(g, geo('cpatch', () => new SphereGeometry(0.08, 10, 8)), acc, s * 0.12, hy + 0.08, hz + 0.22).scale.set(1, 0.8, 0.4)
  if (p.beak) {
    const bk = add(g, geo('cbeak', () => new ConeGeometry(0.08, 0.2, 8)), std('#ffb21c'), 0, hy - 0.02, hz + 0.34)
    bk.rotation.x = Math.PI / 2
  } else add(g, geo('csnout', () => new SphereGeometry(0.1, 12, 10)), acc, 0, hy - 0.06, hz + 0.24).scale.set(1.3, 0.8, 0.7)
  for (const s of [-1, 1]) {
    if (p.ears === 'round') add(g, geo('cearr', () => new SphereGeometry(0.09, 10, 8)), acc, s * 0.2, hy + 0.26, hz - 0.04)
    if (p.ears === 'point') {
      const e = add(g, geo('cearp', () => new ConeGeometry(0.06, 0.18, 6)), body, s * 0.15, hy + 0.32, hz - 0.04)
      e.rotation.z = -s * 0.3
    }
    if (p.horns) {
      const h = add(g, geo('chorn', () => new ConeGeometry(0.05, 0.24, 8)), acc, s * 0.13, hy + 0.34, hz - 0.08)
      h.rotation.set(-0.5, 0, -s * 0.35)
    }
    if (p.antennae) {
      const an = add(g, geo('cant', () => new CylinderGeometry(0.015, 0.015, 0.26, 6)), acc, s * 0.1, hy + 0.38, hz)
      an.rotation.z = -s * 0.35
      add(g, geo('cantb', () => new SphereGeometry(0.045, 8, 6)), acc, s * 0.15, hy + 0.5, hz)
    }
    if (p.claws) {
      const c = add(g, geo('cclaw', () => new SphereGeometry(0.16, 12, 10)), body, s * 0.78, 0.22, 0.42)
      c.scale.set(0.8, 1, 0.55)
      const cut = add(g, geo('cclawc', () => new ConeGeometry(0.08, 0.18, 6)), body, s * 0.84, 0.36, 0.5)
      cut.rotation.z = -s * 0.6
    }
    if (p.wings) {
      const w = add(g, rbox(0.6, 0.06, 0.34, 0.03), p.mane ? std('#ffffff') : acc, s * 0.86, 0.32, -0.08)
      w.rotation.z = s * 0.5
    }
  }
  if (p.mane || p.crest) {
    const cols = p.mane ? [b, '#ff9ad8', '#9ad8ff'] : ['#ffd21c', '#ff7a1a', '#ff3a1a']
    for (let i = 0; i < 3; i++) add(g, geo('cmane', () => new SphereGeometry(0.08, 10, 8)), std(cols[i]), 0, hy + 0.3 - i * 0.05, hz - 0.12 - i * 0.1)
  }
  if (p.fin) {
    const fin = add(g, geo('fin', () => new ConeGeometry(0.22, 0.5, 3)), body, 0, 0.42, -0.6)
    fin.scale.set(0.35, 1, 1.2)
    add(g, geo('cbelly', () => new SphereGeometry(0.1, 10, 8)), acc, 0.17, hy + 0.14, hz + 0.12).scale.set(1, 0.6, 0.5)
  }
  if (p.shell) {
    const sh = add(g, geo('cshell', () => new SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)), acc, 0, 0.12, -0.5)
    sh.scale.set(1, 0.55, 1)
  }
  if (p.tentacles) {
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI + (i - 2.5) * 0.32
      const t = add(g, geo('ctent', () => new CylinderGeometry(0.06, 0.03, 0.5, 8)), body, Math.sin(ang) * 0.8, 0.02, Math.cos(ang) * 0.8)
      t.rotation.set(Math.cos(ang) * 1.1, 0, -Math.sin(ang) * 1.1)
    }
  }
  if (p.stars) {
    const starMat = mat('starMat', () => new MeshBasicMaterial({ color: '#ffffff' }))
    for (let i = 0; i < 8; i++) {
      const a2 = (i / 8) * Math.PI * 2
      add(g, geo('star', () => new SphereGeometry(0.035, 6, 5)), starMat, Math.cos(a2) * 0.95, 0.12 * Math.sin(i * 2), Math.sin(a2) * 0.95).castShadow = false
    }
  }
}

// --- Pets -----------------------------------------------------------------------------
let rainbowTex = null
function rainbowTexture() {
  if (rainbowTex) return rainbowTex
  const c = document.createElement('canvas')
  c.width = 8
  c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 128)
  ;['#ff3b3b', '#ff9a1f', '#ffe14a', '#3ee04a', '#29b6ff', '#7a3cff', '#ff4fd8'].forEach((col, i, all) => g.addColorStop(i / (all.length - 1), col))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 8, 128)
  rainbowTex = new CanvasTexture(c)
  rainbowTex.colorSpace = SRGBColorSpace
  return rainbowTex
}
const rbox = (w, h, d, r = 0.08) => geo(`rbox|${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r))

function petBodyMat(look) {
  if (look.body === 'rainbow') return mat('petRainbow', () => new MeshStandardMaterial({ map: rainbowTexture(), roughness: 0.35, emissive: '#ffffff', emissiveMap: rainbowTexture(), emissiveIntensity: 0.25 }))
  return std(look.body, look.glow ? { emissive: look.body, emissiveIntensity: 0.18 } : {})
}

// A chibi blocky pet about 1 m tall, facing +Z. userData.wings / .bob for the animator.
export function buildPet(id) {
  const look = PETS[id]?.look ?? PETS.dog.look
  const g = new Group()
  const body = petBodyMat(look)
  const accent = std(look.accent)
  const wings = []
  if (look.cube) {
    // Angel Cube: one big soft cube with a face, wings and a halo.
    add(g, rbox(0.9, 0.9, 0.9, 0.18), body, 0, 0.6, 0)
    eye(g, 0.18, 0.72, 0.46, 1.5)
    eye(g, -0.18, 0.72, 0.46, 1.5)
    add(g, geo('blush', () => new SphereGeometry(0.06, 8, 6)), std('#ffb6d0'), 0.3, 0.56, 0.44).scale.set(1, 0.6, 0.3)
    add(g, geo('blush', () => new SphereGeometry(0.06, 8, 6)), std('#ffb6d0'), -0.3, 0.56, 0.44).scale.set(1, 0.6, 0.3)
    const halo = add(g, geo('halo', () => new TorusGeometry(0.3, 0.045, 8, 24)), std('#ffe14a', { emissive: '#ffd21c', emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 }), 0, 1.2, 0)
    halo.rotation.x = Math.PI / 2
  } else {
    // Body, head, legs.
    add(g, rbox(0.56, 0.44, 0.62, 0.12), body, 0, 0.36, -0.05)
    add(g, rbox(0.7, 0.62, 0.62, 0.16), body, 0, 0.86, 0.12)
    for (const [x, z] of [[-0.17, 0.12], [0.17, 0.12], [-0.17, -0.22], [0.17, -0.22]]) add(g, rbox(0.15, 0.2, 0.15, 0.05), body, x, 0.1, z)
    eye(g, 0.16, 0.92, 0.44, 1.2)
    eye(g, -0.16, 0.92, 0.44, 1.2)
    // Muzzle / belly in the accent colour.
    add(g, rbox(0.32, 0.18, 0.1, 0.05), accent, 0, 0.74, 0.43)
    add(g, rbox(0.4, 0.3, 0.05, 0.05), accent, 0, 0.36, 0.26)
    if (look.snout) add(g, geo('snout', () => new CylinderGeometry(0.1, 0.1, 0.08, 14)), std('#ff6fa8'), 0, 0.76, 0.5).rotation.x = Math.PI / 2
    if (look.beak) {
      const bk = add(g, geo('pbeak', () => new ConeGeometry(0.08, 0.18, 4)), std('#ffb21c'), 0, 0.8, 0.52)
      bk.rotation.x = Math.PI / 2
    }
    if (look.fin) {
      const f = add(g, geo('pfin', () => new ConeGeometry(0.16, 0.36, 3)), accent, 0, 1.3, 0.05)
      f.scale.set(0.35, 1, 1.2)
      const t = add(g, geo('ptail', () => new ConeGeometry(0.14, 0.32, 3)), body, 0, 0.42, -0.5)
      t.rotation.x = -Math.PI / 2
      t.scale.set(0.35, 1, 1.4)
      for (let i = 0; i < 3; i++) add(g, rbox(0.06, 0.04, 0.02, 0.01), std('#ffffff'), -0.1 + i * 0.1, 0.7, 0.44)
    }
    if (look.spikes) {
      // A little crown of crystal spikes.
      const crystal = std('#c08cff', { emissive: '#8a4cff', emissiveIntensity: 0.5, roughness: 0.2 })
      for (let i = 0; i < 3; i++) {
        const c = add(g, geo('pspike', () => new ConeGeometry(0.07, 0.3, 5)), crystal, (i - 1) * 0.16, 1.3 + (i === 1 ? 0.06 : 0), 0.06)
        c.rotation.z = (1 - i) * 0.3
      }
    }
    if (look.horn) {
      const h = add(g, geo('phorn', () => new ConeGeometry(0.06, 0.3, 10)), std('#ffd84a', { metalness: 0.4, roughness: 0.25 }), 0, 1.3, 0.24)
      h.rotation.x = 0.3
    }
    if (look.stripes || look.patches) {
      const dark = std(look.accent)
      if (look.stripes) for (const x of [-0.29, 0.29]) for (const y of [0.32, 0.45]) add(g, rbox(0.03, 0.06, 0.4, 0.01), dark, x, y, -0.05)
      if (look.patches) for (const s of [-1, 1]) add(g, rbox(0.14, 0.12, 0.04, 0.03), dark, s * 0.16, 0.93, 0.43)
    }
    // Ears.
    const ear = (x, y, z, sx, sy, sz, rz = 0, m = body) => {
      const e = add(g, rbox(sx, sy, sz, 0.04), m, x, y, z)
      e.rotation.z = rz
      return e
    }
    for (const s of [-1, 1]) {
      if (look.ear === 'point') ear(s * 0.24, 1.24, 0.1, 0.16, 0.22, 0.1, -s * 0.2)
      else if (look.ear === 'round') ear(s * 0.26, 1.2, 0.08, 0.2, 0.18, 0.1)
      else if (look.ear === 'long') ear(s * 0.14, 1.42, 0.06, 0.13, 0.5, 0.08, -s * 0.08)
      else if (look.ear === 'flop') ear(s * 0.38, 0.98, 0.1, 0.1, 0.32, 0.2, -s * 0.25, accent)
      else if (look.ear === 'tuft') ear(s * 0.24, 1.22, 0.08, 0.1, 0.2, 0.08, -s * 0.45, accent)
      else if (look.ear === 'horns') {
        const h = add(g, geo('dhorn', () => new ConeGeometry(0.06, 0.22, 8)), accent, s * 0.2, 1.24, 0.02)
        h.rotation.z = -s * 0.35
      } else if (look.ear === 'eyes') add(g, geo('feye', () => new SphereGeometry(0.12, 12, 10)), body, s * 0.2, 1.17, 0.26)
    }
    if (look.ear === 'eyes') {
      eye(g, 0.2, 1.2, 0.36, 1.1)
      eye(g, -0.2, 1.2, 0.36, 1.1)
    }
  }
  if (look.wings) {
    const wingMat = look.cube ? std('#ffffff', { emissive: '#d8f0ff', emissiveIntensity: 0.3 }) : std(look.accent)
    for (const s of [-1, 1]) {
      const pivot = new Group()
      pivot.position.set(s * (look.cube ? 0.45 : 0.3), look.cube ? 0.7 : 0.5, -0.12)
      const w = add(pivot, rbox(0.5, 0.08, 0.32, 0.04), wingMat, s * 0.26, 0.04, 0)
      w.rotation.z = s * 0.25
      if (look.cube) add(pivot, rbox(0.36, 0.07, 0.24, 0.03), wingMat, s * 0.5, 0.16, -0.02).rotation.z = s * 0.45
      pivot.userData.side = s
      g.add(pivot)
      wings.push(pivot)
    }
  }
  g.userData.wings = wings
  g.userData.flies = !!look.wings
  return g
}

// --- Eggs --------------------------------------------------------------------------------
const eggProfile = () => {
  // A real egg: rounded at both ends, fuller toward the bottom.
  const pts = []
  for (let i = 0; i <= 28; i++) {
    const th = (i / 28) * Math.PI
    const y = ((1 - Math.cos(th)) / 2) * 1.3
    const r = Math.sin(th) * 0.5 * (1 + 0.13 * Math.cos(th))
    pts.push(new Vector2(Math.max(0.0005, r), y))
  }
  return pts
}
export function eggGeometry() {
  return geo('egg', () => new LatheGeometry(eggProfile(), 32))
}
export function eggMaterial(color) {
  if (color === 'rainbow') return mat('eggRainbow', () => new MeshStandardMaterial({ map: rainbowTexture(), roughness: 0.25, emissive: '#ffffff', emissiveMap: rainbowTexture(), emissiveIntensity: 0.15 }))
  return std(color, { roughness: 0.25, emissive: color, emissiveIntensity: 0.08 })
}
export function buildEgg(color) {
  const g = new Group()
  add(g, eggGeometry(), eggMaterial(color))
  return g
}

// Animates wings / bob of a built pet (t seconds).
export function animatePet(pet, t, moving = 0) {
  const w = pet.userData.wings
  if (w?.length) for (const p of w) p.rotation.z = p.userData.side * (0.2 + Math.sin(t * 12) * 0.5)
  return Math.sin(t * (moving ? 9 : 2.4)) * (moving ? 0.12 : 0.05)
}

export const DOUBLE = DoubleSide
