import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight, TorusGeometry, BoxGeometry, ConeGeometry, AdditiveBlending, MeshBasicMaterial, DoubleSide } from 'three'
import { AREAS, GOLDEN_KEY } from './config.js'
import { S, addSlide, addWins, knobs, scaledSlide, scaledWins } from './state.js'
import { sfx } from './audio/index.js'
import { burst3d, RAINBOW } from './fx3d.js'
import { floatText } from './interact.js'
import { toast } from './feedback.js'
import { short } from './format.js'
import { flash } from './juice.js'

// The golden key event: every few minutes a big spinning golden key drops somewhere in
// the park with a beam of light over it and a banner ("A special golden key has
// spawned!"). Walk into it for a bundle of Wins and Slide. It leaves after a while.
export function createGoldenKey(scene, showBanner) {
  const gold = new MeshStandardMaterial({ color: '#ffd21c', metalness: 0.75, roughness: 0.22, emissive: '#a86a00', emissiveIntensity: 0.5 })
  const key = new Group()
  const ring = new Mesh(new TorusGeometry(0.7, 0.22, 12, 28), gold)
  ring.position.y = 1.2
  const shaft = new Mesh(new CylinderGeometry(0.18, 0.18, 2, 12), gold)
  shaft.rotation.z = Math.PI / 2
  shaft.position.set(1.6, 1.2, 0)
  const t1 = new Mesh(new BoxGeometry(0.22, 0.6, 0.2), gold)
  t1.position.set(2.2, 0.9, 0)
  const t2 = new Mesh(new BoxGeometry(0.22, 0.45, 0.2), gold)
  t2.position.set(2.55, 0.95, 0)
  const keyBody = new Group()
  keyBody.add(ring, shaft, t1, t2)
  keyBody.position.x = -1.1
  for (const m of [ring, shaft, t1, t2]) m.castShadow = true
  key.add(keyBody)
  const beam = new Mesh(new ConeGeometry(1.6, 40, 16, 1, true), new MeshBasicMaterial({ color: '#ffe680', transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }))
  beam.position.y = 20
  key.add(beam)
  const light = new PointLight('#ffd21c', 18, 14)
  light.position.y = 2
  key.add(light)
  key.visible = false
  scene.add(key)

  const rnd = (a, b) => a + Math.random() * (b - a)
  let next = rnd(40, 80) // the first one comes early
  let life = 0
  let sparkle = 0
  return {
    update(dt, t, px, pz, running) {
      if (!key.visible) {
        next -= dt
        if (next <= 0 && !running) {
          const [x, z] = AREAS.keySpots[Math.floor(Math.random() * AREAS.keySpots.length)]
          key.position.set(x, 0.2, z)
          key.visible = true
          life = GOLDEN_KEY.life
          showBanner('A special golden key has spawned!', 6)
          sfx.keySpawn()
          burst3d(x, 3, z, { n: 50, colors: ['#ffe14a', '#ffffff', '#ffb21c'], speed: [3, 9], up: 6 })
        }
        return
      }
      life -= dt
      keyBody.parent.rotation.y = t * 2
      keyBody.position.y = Math.sin(t * 3) * 0.3
      sparkle -= dt
      if (sparkle <= 0) {
        sparkle = 0.12
        burst3d(key.position.x, 1.6, key.position.z, { n: 2, colors: ['#ffe14a', '#ffffff'], speed: [0.5, 1.5], up: 1.5, life: [0.5, 1], size: [0.25, 0.45], spread: 1 })
      }
      if (life <= 0) {
        key.visible = false
        next = rnd(...GOLDEN_KEY.every)
        return
      }
      if (Math.hypot(px - key.position.x, pz - key.position.z) < 2.2) {
        key.visible = false
        next = rnd(...GOLDEN_KEY.every)
        const wins = Math.round(scaledWins(GOLDEN_KEY.winsMin) * knobs.winsMultiplier)
        const slide = scaledSlide(GOLDEN_KEY.slideShare)
        addWins(wins)
        addSlide(slide)
        sfx.keyCollect()
        flash('gold')
        burst3d(key.position.x, 2, key.position.z, { n: 90, colors: RAINBOW, speed: [4, 10], up: 6, life: [0.8, 1.5], kind: 'confetti', gravity: 6, drag: 1.4 })
        floatText(key.position.x, 3.5, key.position.z, `+${short(wins)} Wins`, 'big')
        toast(`Golden key! +${short(wins)} Wins, +${short(slide)} Slide`, 'gold')
      }
    },
  }
}

export { S }
