import { Group, Mesh, MeshStandardMaterial } from 'three'
import { AREAS, TUBES } from './config.js'
import { legoBox, legoMat } from './lego.js'
import { label, put, solidBox } from './propkit.js'
import { buildTube } from './models.js'
import { createEmitter } from './particles.js'
import { register } from './interact.js'
import { S, buyTube, equipTube, on, tubeDef } from './state.js'
import { bought, denied, toast } from './feedback.js'
import { short } from './format.js'
import { sfx } from './audio/index.js'
import { burst3d } from './fx3d.js'
import { PATH_TOP } from './hub.js'

// The tube shop: two rows of pedestals with the tubes floating and turning above
// them, bought in order (each one unlocks the next), plus the limited Galaxy Tube on
// its own glowing tower. Walk up to a pedestal and press E to buy or equip.
// Pedestal colours: equipped green, owned yellow, next to buy red, later ones grey.
const TOP = { equipped: '#3ee04a', owned: '#ffd21c', next: '#ff3b3b', later: '#5b6477' }

const nextToBuy = () => TUBES.find((t) => !t.limited && !S.tubesOwned.includes(t.id))
function stateOf(def) {
  if (S.tube === def.id) return 'equipped'
  if (S.tubesOwned.includes(def.id)) return 'owned'
  if (def.limited) return 'next'
  return nextToBuy() === def ? 'next' : 'later'
}
function statusLine(def) {
  const st = stateOf(def)
  if (st === 'equipped') return ['Equipped', '#5dff6a']
  if (st === 'owned') return ['Owned', '#ffd21c']
  return [`${short(def.price)} Wins`, st === 'next' ? '#ffe21c' : '#c9d2e6']
}

export function buildTubeShop(scene) {
  const root = new Group()
  scene.add(root)
  const stands = []
  const regular = TUBES.filter((t) => !t.limited)
  regular.forEach((def, i) => {
    const row = i < 5 ? 1 : 0
    const col = i % 5
    const x = AREAS.tubes.x0 + col * AREAS.tubes.spacing
    const z = AREAS.tubes.rowZ[row]
    stands.push(makeStand(root, def, x, z, 1))
  })
  const L = AREAS.tubes.limited
  stands.push(makeStand(root, TUBES.find((t) => t.limited), L.x, L.z, 2.6))

  const refresh = () => stands.forEach((s) => s.refresh())
  on('tubes', refresh)
  on('wins', () => stands.forEach((s) => s.refreshTone()))

  return {
    update(dt, t) {
      for (const s of stands) {
        s.tube.rotation.y = Math.sin(t * 0.8 + s.phase) * 0.9
        s.tube.position.y = s.baseY + Math.sin(t * 2 + s.phase) * 0.18
        s.tube.rotation.z = Math.sin(t * 1.3 + s.phase) * 0.12
      }
    },
  }
}

function makeStand(root, def, x, z, height) {
  const g = new Group()
  g.position.set(x, PATH_TOP, z)
  const base = legoMat('#1d2a78')
  put(g, legoBox(4.2, height, 4.2), def.limited ? legoMat('#5a1fd0', { emissive: '#6a2cff', emissiveIntensity: 0.35 }) : base, 0, height / 2, 0)
  const topMat = new MeshStandardMaterial({ color: TOP.later, roughness: 0.5 })
  const top = put(g, legoBox(3.6, 0.3, 3.6), topMat, 0, height + 0.15, 0)
  top.material = topMat
  if (def.limited) {
    // A purple tower with a glowing core under the Galaxy Tube.
    put(g, legoBox(2.2, 3.6, 2.2), legoMat('#7a2cff', { emissive: '#7a2cff', emissiveIntensity: 0.4 }), 0, height + 2.1, 0)
    put(g, legoBox(3.2, 0.5, 3.2), legoMat('#24127a'), 0, height + 4.1, 0)
    createEmitter(root, {
      boxes: [{ x, y: PATH_TOP + height + 5.5, z, sx: 1.2, sy: 0.8, sz: 1.2 }],
      count: 50,
      life: 1.8,
      velocity: [0, 1.2, 0],
      spread: [0.8, 0.5, 0.8],
      size: 0.4,
      color: '#c58cff',
      intensity: 2.4,
      sprite: 'sparkle',
      twinkle: 7,
      seed: 404,
    })
  }
  // The ring stands tilted toward the path so its face (and its print) reads.
  const tube = new Group()
  const model = buildTube(def)
  model.rotation.x = 1.05
  tube.add(model)
  const scale = def.limited ? 2.6 : 2
  tube.scale.setScalar(scale)
  const baseY = def.limited ? height + 6 : height + 2.2
  tube.position.y = baseY
  g.add(tube)
  root.add(g)
  solidBox(2.1, (def.limited ? height + 4.4 : height) / 2, 2.1, x, (def.limited ? height + 4.4 : height) / 2 + PATH_TOP, z)

  // Sparkle ring round each tube.
  createEmitter(root, {
    boxes: [{ x, y: PATH_TOP + baseY, z, sx: 1.4, sy: 0.4, sz: 1.4 }],
    count: 14,
    life: 1.6,
    velocity: [0, 0.5, 0],
    spread: [0.3, 0.2, 0.3],
    size: 0.28,
    color: def.colors[0],
    intensity: 2,
    sprite: 'sparkle',
    twinkle: 5,
    seed: x * 7 + z,
  })

  let sign = null
  let key = ''
  const signY = def.limited ? baseY + 3.6 : baseY + 2.2
  const refresh = () => {
    topMat.color.set(TOP[stateOf(def)])
    const [line, col] = statusLine(def)
    const lines = def.limited
      ? [`LIMITED  ${def.stock - S.galaxySold}/${def.stock}`, 'BEST IN WORLD', `+${short(def.slide)} Slide`, line]
      : [`+${short(def.slide)} Slide`, line]
    const colors = def.limited ? ['#ffffff', '#ff4fd8', '#ffe21c', col] : ['#ffffff', col]
    const text = lines.join('\n')
    if (text === key) return
    key = text
    if (sign) g.remove(sign)
    sign = label(text, def.limited ? 4.6 : 2.1, { colors, outline: '#141a3a', outlineWidth: 14 })
    sign.position.y = signY
    g.add(sign)
  }
  refresh()

  register({
    x,
    z,
    radius: def.limited ? 4.2 : 3.4,
    title: () => {
      const st = stateOf(def)
      if (st === 'equipped') return `${def.name} (equipped)`
      if (st === 'owned') return `Equip ${def.name}`
      return `Buy ${def.name}`
    },
    sub: () => {
      const st = stateOf(def)
      if (st === 'equipped' || st === 'owned') return `+${short(def.slide)} Slide per train`
      if (st === 'later') return `Buy ${nextToBuy()?.name ?? ''} first`
      return `+${short(def.slide)} Slide  •  ${short(def.price)} Wins`
    },
    tone: () => {
      const st = stateOf(def)
      if (st === 'equipped') return 'ok'
      if (st === 'owned') return 'ok'
      return st === 'next' && S.wins >= def.price ? 'buy' : 'locked'
    },
    action: (btn) => {
      const st = stateOf(def)
      if (st === 'equipped') return
      if (st === 'owned') {
        equipTube(def.id)
        sfx.equip()
        burst3d(x, PATH_TOP + baseY, z, { n: 18, colors: def.colors, speed: [2, 5] })
        toast(`Equipped ${def.name}`, 'good')
        return
      }
      if (st === 'later') return denied(btn, `Buy ${nextToBuy()?.name} first`)
      if (def.limited && S.galaxySold >= def.stock) return denied(btn, 'Sold out!')
      if (buyTube(def)) bought(btn, [x, PATH_TOP + baseY, z], `${def.name} equipped! +${short(def.slide)} Slide`)
      else denied(btn, `Need ${short(def.price - S.wins)} more Wins`)
    },
  })

  return { tube, baseY, phase: x * 0.37, refresh, refreshTone: () => topMat.color.set(TOP[stateOf(def)]) }
}

export const currentTube = () => tubeDef()
export { Mesh }
