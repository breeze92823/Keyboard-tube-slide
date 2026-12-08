// The ride a player does while training: the water jet pushes them up their pad's chute, they
// teeter at the top, slide down weaving and splash back onto the pad, over and over. Drawing
// only: the physics body stays on the pad (so training, saves and presence are unchanged) and
// the drawn body is offset from it. One instance per rider (the local player, each remote one).
import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three'
import { slideCurve, PAD_AHEAD } from './training.js'
import { burst3d } from './fx3d.js'

const UP = 0.95 // s per phase (at rate 1)
const PERCH = 0.3
const DOWN = 1.15
const SPLASH = 0.6
const CYCLE = UP + PERCH + DOWN + SPLASH
const TOP = 0.82 // how far up the chute (0..1): higher would put their head in the roof
const LIFT = 0.12 // above the water surface
const LEAN = -0.35
const SEAT = 0.08 // hips on the tube, so the legs rest over its front rim

const rad = (d) => (d * Math.PI) / 180
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (v) => v * v * (3 - 2 * v)
const point = new Vector3()
const tangent = new Vector3()
const ringGeo = new RingGeometry(0.75, 1, 32)
ringGeo.rotateX(-Math.PI / 2)

export function createPadRide(scene) {
  // Sat back in the tube; the arms are rewritten every frame (see pose()).
  const sit = {
    Spine1: { x: rad(-8) },
    Neck1: { x: rad(14) },
    LegL1: { x: rad(-78), z: rad(7) },
    LegR1: { x: rad(-78), z: rad(-7) },
    LegL2: { x: rad(28) },
    LegR2: { x: rad(28) },
    ArmL1: { x: 0, z: 0 },
    ArmR1: { x: 0, z: 0 },
    ArmL2: { x: rad(20) },
    ArmR2: { x: rad(20) },
  }
  const ring = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#e8fbff', transparent: true, depthWrite: false }))
  ring.visible = false
  scene.add(ring)

  const at = new Vector3() // where the ride has the rider (world)
  const offset = new Vector3() // drawn position minus the physics position
  let pad = null
  let t = 0
  let w = 0 // 0 = on foot, 1 = fully on the ride
  let pitch = 0
  let roll = 0
  let spin = 0
  let boost = 0
  let spinning = false
  let sprayT = 0
  let ringT = 1
  let phase = ''

  // u: -1 = the pad's centre, 0 = the chute's mouth, 1 = the top of the chute.
  function place(u, side) {
    const z0 = pad.z - PAD_AHEAD
    if (u <= 0) {
      const mouth = slideCurve.points[0]
      at.set(pad.x + side, pad.y + 0.25 + LIFT, z0 + mouth.z - u * (PAD_AHEAD - mouth.z))
      pitch = 0
      return
    }
    slideCurve.getPointAt(u, point)
    slideCurve.getTangentAt(u, tangent)
    pitch = Math.atan2(tangent.y, -tangent.z)
    at.set(pad.x + side, pad.y + point.y + LIFT * Math.cos(pitch), z0 + point.z + LIFT * Math.sin(pitch))
  }

  function pose(armsUp, wave) {
    const swing = Math.sin(wave) * rad(14)
    sit.ArmL1.x = rad(-35) - rad(120) * armsUp
    sit.ArmR1.x = sit.ArmL1.x
    sit.ArmL1.z = rad(30) + swing * armsUp
    sit.ArmR1.z = -rad(30) + swing * armsUp
  }

  const spray = (x, y, z, o) => burst3d(x, y, z, { colors: [pad.def.water, '#ffffff', '#bfeeff'], gravity: 9, ...o })

  return {
    pose: sit,
    offset,
    get weight() {
      return w
    },
    get phase() {
      return phase
    },
    // A tap: the next moments of the ride go faster.
    boost() {
      boost = Math.min(1, boost + 0.22)
    },
    reset() {
      pad = null
      w = 0
      phase = ''
      offset.set(0, 0, 0)
      ring.visible = false
    },
    dispose() {
      scene.remove(ring)
      ring.material.dispose()
    },
    // next: the pad trained on (null = none). base: the physics position.
    // Returns the event of this frame: 'jet' | 'drop' | 'splash' | null.
    update(dt, next, base) {
      let event = null
      boost = Math.max(0, boost - dt * 0.7)
      if (ringT < 1) {
        ringT = Math.min(1, ringT + dt / 0.6)
        ring.scale.setScalar(0.8 + ringT * 2.8)
        ring.material.opacity = (1 - ringT) * 0.9
        ring.visible = ringT < 1
      }
      if (next && next !== pad) {
        pad = next
        t = 0
        phase = ''
      }
      w = clamp01(w + (next ? dt / 0.3 : -dt / 0.22))
      if (!pad) return null
      // Gone far (respawn, world travel): no gliding back across the map.
      if (!next && (w === 0 || Math.hypot(base.x - pad.x, base.z - pad.z) > 25)) {
        this.reset()
        return null
      }
      if (next) {
        t = (t + dt * (1 + boost * 0.7)) % CYCLE
        const now = t < UP ? 'jet' : t < UP + PERCH ? 'perch' : t < UP + PERCH + DOWN ? 'drop' : 'splash'
        if (now !== phase) {
          phase = now
          if (now !== 'perch') event = now
          if (now === 'splash') {
            spinning = boost > 0.35
            ringT = 0
            ring.position.set(pad.x, pad.y + 0.3, pad.z - PAD_AHEAD + slideCurve.points[0].z + 0.6)
            const z = ring.position.z
            spray(pad.x, pad.y + 0.5, z, { n: 46, speed: [3, 8], up: 6, life: [0.5, 1], size: [0.3, 0.7], spread: 1.4 })
          }
        }
        roll = 0
        spin = 0
        if (phase === 'jet') {
          const k = t / UP
          place(-1 + (1 + TOP) * smooth(k), 0)
          pose(0.25, t * 14)
        } else if (phase === 'perch') {
          const k = (t - UP) / PERCH
          place(TOP, 0)
          at.y += Math.sin(k * Math.PI) * 0.18
          roll = Math.sin(k * Math.PI * 4) * 0.09
          pose(smooth(k), t * 16)
        } else if (phase === 'drop') {
          const k = (t - UP - PERCH) / DOWN
          const swerve = Math.sin(k * Math.PI * 3)
          place(TOP * (1 - Math.pow(k, 1.7)), swerve * 1.35 * (1 - k * 0.4))
          roll = -swerve * 0.28
          pose(1, t * 22)
        } else {
          const k = (t - UP - PERCH - DOWN) / SPLASH
          place(-(1 - (1 - k) * (1 - k)), 0)
          at.y += Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.7
          if (spinning) spin = smooth(k) * Math.PI * 2
          pose(1 - k * 0.75, t * 18)
        }
        sprayT -= dt
        if (sprayT <= 0 && phase !== 'perch') {
          sprayT = 0.05
          if (phase === 'jet') spray(at.x, at.y - 0.1, at.z + 0.7, { n: 5, speed: [1, 3], up: -1, life: [0.3, 0.6], size: [0.3, 0.6], spread: 0.5 })
          else for (const s of [-1, 1]) spray(at.x + s * 0.9, at.y + 0.2, at.z, { n: 2, speed: [1, 3], up: 3, dir: [s * 2.5, 0, 0.5], life: [0.25, 0.55], size: [0.22, 0.45] })
        }
      }
      offset.subVectors(at, base).multiplyScalar(smooth(w))
      return event
    },
    // Poses the drawn body: group (at the physics position, facing `facing`) and the avatar's holder.
    apply(group, holder, facing) {
      const k = smooth(w)
      group.position.add(offset)
      const turn = Math.atan2(Math.sin(-facing), Math.cos(-facing)) // to face down the chute (+Z)
      group.rotation.set(pitch * k, facing + turn * k + spin * k, roll * k, 'YXZ')
      holder.rotation.x = LEAN * k
      holder.position.y = SEAT * k
    },
  }
}
