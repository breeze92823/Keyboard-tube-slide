import { CanvasTexture, CatmullRomCurve3, ConeGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three'
import { AREAS, ECON, SLIDES, WORLDS } from './config.js'
import { legoBox, legoMat } from './lego.js'
import { label, put, solidBox } from './propkit.js'
import { sampleFrames, sweepProfile, sweepRibbon } from './sweep.js'
import { createEmitter } from './particles.js'
import { paintLaneWater, toTexture } from './textures.js'
import { register } from './interact.js'
import { S, buySlide, on, slideUnlocked } from './state.js'
import { bought, denied } from './feedback.js'
import { short } from './format.js'
import { PATH_TOP } from './hub.js'

// The six training water slides along the north wall, each with a pad at its foot.
// Standing on an unlocked pad trains: slide gains every ECON.trainEvery s, times the
// pad's multiplier (main.js runs the gains). Slides open with rebirths; the golden
// and admin slides are bought with Wins (walk up to the pad and press E).
const W = 4.8 // channel width
const WALL = 0.9
const T = 0.35

// The profile of a slide in local (z, y): from the pad end up to the tower top.
const curve = new CatmullRomCurve3([
  new Vector3(0, 0.25, 6.2),
  new Vector3(0, 0.45, 3.6),
  new Vector3(0, 1.6, 1.0),
  new Vector3(0, 4.0, -1.4),
  new Vector3(0, 7.6, -3.3),
  new Vector3(0, 10.4, -4.2),
])
const { frames } = sampleFrames(curve, 36)
// For the ride (padRide.js): the chute's centreline, and how far the pad's centre is from the
// slide's origin along +Z.
export const slideCurve = curve
export const PAD_AHEAD = 9
const channel = [
  [-W / 2 - T, WALL],
  [-W / 2, WALL],
  [-W / 2, 0],
  [W / 2, 0],
  [W / 2, WALL],
  [W / 2 + T, WALL],
  [W / 2 + T, -T],
  [-W / 2 - T, -T],
]
const shellGeo = sweepProfile(frames, channel)
const waterGeo = sweepRibbon(frames, -W / 2, W / 2, 0.06)

function padTexture(color) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = 14
  ctx.lineCap = 'round'
  const m = 40
  const l = 50
  for (const [x, y, dx, dy] of [[m, m, 1, 1], [256 - m, m, -1, 1], [m, 256 - m, 1, -1], [256 - m, 256 - m, -1, -1]]) {
    ctx.beginPath()
    ctx.moveTo(x + dx * l, y)
    ctx.lineTo(x, y)
    ctx.lineTo(x, y + dy * l)
    ctx.stroke()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function signText(def) {
  if (def.world) {
    const open = slideUnlocked(def)
    const owned = !def.price || S.slidesOwned.includes(def.id)
    const state = S.worldsUnlocked < def.world ? 'LOCKED' : owned ? 'UNLOCKED' : `${short(def.price)} Wins`
    return { text: `${def.name}
${state}
x${short(def.mult)} Slide`, colors: [def.crown ? '#ffd21c' : '#ffffff', open ? '#5dff6a' : owned ? '#ff3b3b' : '#ffe21c', '#ffffff'] }
  }
  if (def.price) {
    const owned = S.slidesOwned.includes(def.id)
    return {
      text: `ALL WORLDS\n${owned ? 'OWNED' : short(def.price) + ' Wins'}\n${def.name}\nx${def.mult} Slide`,
      colors: ['#ffffff', owned ? '#5dff6a' : '#ffe21c', def.crown ? '#ffd21c' : '#ff3b3b', '#ffffff'],
    }
  }
  const open = slideUnlocked(def)
  return { text: `${def.rebirths} Rebirths\n${open ? 'UNLOCKED' : 'LOCKED'}\nx${def.mult} Slide`, colors: ['#ffffff', open ? '#5dff6a' : '#ff3b3b', '#ffffff'] }
}

export function buildTraining(scene) {
  const pads = []
  const root = new Group()
  scene.add(root)
  SLIDES.forEach((def, i) => {
    // Hub slides stand along the north wall; a world's slides in its lobby, either side of the mouth.
    const o = def.world ? WORLDS[def.world - 1].origin : null
    const x = o ? o.x + def.side * 17 : AREAS.training.x0 + i * AREAS.training.spacing
    const z = o ? o.z + 4 : AREAS.training.wallZ + 6
    const y = o ? o.y + PATH_TOP : PATH_TOP
    const g = new Group()
    g.position.set(x, y, z)
    const shellMat = new MeshStandardMaterial({ color: def.color, roughness: 0.4, side: DoubleSide, metalness: def.crown ? 0.35 : 0 })
    const shell = new Mesh(shellGeo, shellMat)
    shell.castShadow = shell.receiveShadow = true
    g.add(shell)
    const wtex = toTexture(paintLaneWater(def.id === 'admin' ? '#c4001c' : def.crown ? '#ffb000' : '#1a8cff'), { srgb: true })
    wtex.repeat.set(1, 0.35)
    const water = new Mesh(waterGeo, new MeshStandardMaterial({ map: wtex, roughness: 0.1, emissive: def.id === 'admin' ? '#ff1030' : '#1060ff', emissiveIntensity: def.id === 'admin' ? 0.55 : 0.18, transparent: true, opacity: 0.94 }))
    g.add(water)

    // Tower behind the top, supports under the chute, a little roof.
    const dark = legoMat(def.id === 'admin' ? '#1a0a14' : '#ffffff')
    const tone = legoMat(def.color)
    put(g, legoBox(W + 1.4, 11.2, 1.6), tone, 0, 5.6, -5.4)
    put(g, legoBox(W + 2, 0.6, 3.2), dark, 0, 11.4, -4.6)
    for (const [zz, h] of [[-2.4, 5.2], [0.2, 2.2]]) {
      put(g, legoBox(0.6, h, 0.6), dark, -W / 2 - 0.2, h / 2, zz)
      put(g, legoBox(0.6, h, 0.6), dark, W / 2 + 0.2, h / 2, zz)
    }
    if (def.crown) {
      const gold = new MeshStandardMaterial({ color: '#ffd21c', metalness: 0.6, roughness: 0.25, emissive: '#7a5200', emissiveIntensity: 0.35 })
      put(g, legoBox(W + 2.2, 1.4, 2.4), gold, 0, 12.4, -4.8)
      for (let k = 0; k < 5; k++) {
        const sx = -W / 2 - 0.6 + k * ((W + 1.2) / 4)
        put(g, new ConeGeometry(0.5, 1.6, 4), gold, sx, 13.9, -4.8).rotation.y = Math.PI / 4
        put(g, new SphereGeometry(0.28, 10, 8), new MeshStandardMaterial({ color: ['#ff2f6a', '#2fa8ff', '#3ee04a'][k % 3], roughness: 0.15, emissive: ['#ff2f6a', '#2fa8ff', '#3ee04a'][k % 3], emissiveIntensity: 0.6 }), sx, 12.4, -3.55)
      }
    }
    if (def.arch) {
      const arch = new Mesh(new TorusGeometry(3.6, 0.7, 12, 30, Math.PI), [new MeshStandardMaterial({ color: '#e81b2a', roughness: 0.35 })][0])
      arch.position.set(0, 10, -4.4)
      arch.castShadow = true
      g.add(arch)
      const inner = new Mesh(new TorusGeometry(3.6, 0.45, 10, 30, Math.PI), new MeshStandardMaterial({ color: '#1a0a14', roughness: 0.6 }))
      inner.position.set(0, 10, -4.0)
      g.add(inner)
      const adminSign = label('ADMIN', 2.4, { color: '#ff2a3a', outline: '#1a0005', outlineWidth: 16 })
      adminSign.position.set(0, 16.8, -4.4)
      g.add(adminSign)
    }

    // Pad at the foot.
    const padMat = new MeshStandardMaterial({ map: padTexture(def.color), roughness: 0.4, emissive: def.color, emissiveIntensity: 0.0 })
    const pad = put(g, legoBox(5.2, 0.24, 5.2), [padMat, padMat, padMat, padMat, padMat, padMat][0], 0, 0.12, 9)
    pad.material = padMat
    const top = new Mesh(new PlaneGeometry(5.0, 5.0), padMat)
    top.rotation.x = -Math.PI / 2
    top.position.set(0, 0.25, 9)
    g.add(top)
    // Low stud rim round the pad.
    const rim = legoMat(def.id === 'admin' ? '#300810' : '#ffffff')
    put(g, legoBox(5.6, 0.3, 0.3), rim, 0, 0.15, 11.6)
    put(g, legoBox(0.3, 0.3, 5.6), rim, -2.75, 0.15, 9)
    put(g, legoBox(0.3, 0.3, 5.6), rim, 2.75, 0.15, 9)

    root.add(g)
    solidBox(W / 2 + 0.6, 6, 4.4, x, y + 6, z - 2.6)

    // Spray at the foot of the chute.
    createEmitter(root, {
      boxes: [{ x, y: y + 0.7, z: z + 6.4, sx: W / 2, sy: 0.1, sz: 0.3 }],
      count: 40,
      life: 0.9,
      velocity: [0, 2.6, 1.6],
      spread: [0.8, 0.8, 0.8],
      gravity: 7,
      size: 0.32,
      color: def.id === 'admin' ? '#ff8a9a' : '#d8f6ff',
      intensity: 1.6,
      seed: 10 + i,
    })

    // The sign over the top, rebuilt when its state changes.
    let sign = null
    let signKey = ''
    const refreshSign = () => {
      const s = signText(def)
      if (s.text === signKey) return
      signKey = s.text
      if (sign) g.remove(sign)
      sign = label(s.text, def.price && !def.world ? 4.6 : 3.8, { colors: s.colors, outline: '#16123a', outlineWidth: 16 })
      sign.position.set(0, def.price ? 15.8 : 14.4, -4.4)
      g.add(sign)
    }
    refreshSign()

    const p = { def, x, y, z: z + PAD_AHEAD, padMat, refreshSign, glow: 0, wtex }
    pads.push(p)
    if (def.price) {
      register({
        x,
        z: p.z,
        radius: 3.4,
        enabled: () => !S.slidesOwned.includes(def.id) && (!def.world || S.worldsUnlocked >= def.world),
        title: () => `Buy ${def.name}`,
        sub: () => `x${short(def.mult)} Slide  •  ${short(def.price)} Wins`,
        tone: () => (S.wins >= def.price ? 'buy' : 'locked'),
        action: (btn) => {
          if (buySlide(def)) bought(btn, [x, 3, p.z], `${def.name} unlocked!`)
          else denied(btn, `Need ${short(def.price - S.wins)} more Wins`)
        },
      })
    }
  })
  const refresh = () => pads.forEach((p) => p.refreshSign())
  on('rebirth', refresh)
  on('slides', refresh)
  on('worlds', refresh)
  on('load', refresh)

  return {
    pads,
    // The pad the player stands on (null if none), e.g. { def, x, z }.
    padAt(px, pz, py = 0) {
      for (const p of pads) if (Math.abs(px - p.x) < 2.7 && Math.abs(pz - p.z) < 2.7 && Math.abs(py - p.y) < 3) return p
      return null
    },
    update(dt, t, active) {
      for (const p of pads) {
        const want = p === active ? 0.6 + Math.sin(t * 8) * 0.25 : 0
        p.glow += (want - p.glow) * Math.min(1, dt * 8)
        p.padMat.emissiveIntensity = p.glow
      }
      // Water runs down the chutes.
      for (const p of pads) p.wtex.offset.y = t * 1.6
    },
  }
}

export { ECON }
