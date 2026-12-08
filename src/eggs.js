import { AdditiveBlending, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial } from 'three'
import { AREAS, BEST_PET, EGGS, PETS, RARITY_COLORS } from './config.js'
import { legoBox, legoMat } from './lego.js'
import { dynLabel, label, put, solidBox } from './propkit.js'
import { animatePet, buildEgg, buildPet } from './models.js'
import { createEmitter } from './particles.js'
import { register, toScreen } from './interact.js'
import { S, bestLeft, buyBest, hatch, petSpace } from './state.js'
import { bought, denied } from './feedback.js'
import { short } from './format.js'
import { petThumb } from './thumbs.js'
import { playHatch, hatching } from './hatch.js'
import { PATH_TOP } from './hub.js'
import { burst3d, RAINBOW } from './fx3d.js'

// The egg plaza: four eggs on pedestals and the "BEST IN GAME" pet on its own big
// stand. Near an egg a panel floats over it with the odds and three buttons:
// E open one, R open three, T auto-open. The hatch itself plays in hatch.js.
export function buildEggs(scene) {
  const root = new Group()
  scene.add(root)
  const eggs = EGGS.map((def, i) => {
    const x = AREAS.eggs.x0 + (EGGS.length - 1 - i) * AREAS.eggs.spacing // Common on the left seen from the path
    const z = AREAS.eggs.z
    const g = new Group()
    g.position.set(x, PATH_TOP, z)
    put(g, legoBox(4.6, 0.9, 4.6), legoMat('#1d2a78'), 0, 0.45, 0)
    put(g, legoBox(4, 0.5, 4), legoMat('#ffd21c'), 0, 1.15, 0)
    const egg = buildEgg(def.color)
    egg.scale.setScalar(2.5)
    egg.position.y = 1.4
    g.add(egg)
    const sign = label(`${def.name}\n${short(def.price)} Wins`, 2.4, { colors: [def.color === 'rainbow' ? '#ff7ad9' : '#ffffff', '#ffe21c'], outline: '#141a3a', outlineWidth: 14 })
    sign.position.y = 6.6
    g.add(sign)
    root.add(g)
    solidBox(2.3, 0.7, 2.3, x, 0.7 + PATH_TOP, z)
    createEmitter(root, {
      boxes: [{ x, y: PATH_TOP + 2.8, z, sx: 1.4, sy: 1.4, sz: 1.4 }],
      count: 16,
      life: 1.4,
      velocity: [0, 0.6, 0],
      spread: [0.4, 0.3, 0.4],
      size: 0.3,
      color: def.color === 'rainbow' ? '#ff9ae6' : def.color,
      intensity: 2,
      sprite: 'sparkle',
      twinkle: 6,
      seed: 900 + i,
    })
    return { def, x, z, egg }
  })

  // --- Best pet stand ------------------------------------------------------------------
  const B = AREAS.eggs.best
  const bg = new Group()
  bg.position.set(B.x, PATH_TOP, B.z)
  put(bg, legoBox(7, 1.2, 7), legoMat('#1d2a78'), 0, 0.6, 0)
  put(bg, legoBox(6.2, 0.6, 6.2), legoMat('#ffd21c', { emissive: '#ffb000', emissiveIntensity: 0.25 }), 0, 1.5, 0)
  const best = buildPet(BEST_PET.pet)
  best.scale.setScalar(3.2)
  best.position.y = 2.2
  bg.add(best)
  // Light beams fanning up from behind it.
  const beamMat = new MeshBasicMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const beams = new Group()
  for (let k = 0; k < 5; k++) {
    const beam = new Mesh(new ConeGeometry(1.6, 12, 12, 1, true), beamMat)
    beam.position.y = 6
    beam.rotation.z = (k - 2) * 0.32
    beam.position.x = Math.sin((k - 2) * 0.32) * -6
    beams.add(beam)
  }
  beams.position.set(0, 1.4, -1.6)
  bg.add(beams)
  const stock = dynLabel(1.4, { color: '#ffffff', outline: '#141a3a' })
  stock.sprite.position.y = 12.4
  bg.add(stock.sprite)
  const bestSign = label(`BEST IN GAME\nAlways 1200% Better\n${short(BEST_PET.price)} Wins`, 3.6, { colors: ['#ff3b3b', '#ffa51f', '#5dff6a'], outline: '#141a3a', outlineWidth: 14 })
  bestSign.position.y = 10.2
  bg.add(bestSign)
  root.add(bg)
  solidBox(3.5, 1, 3.5, B.x, 1 + PATH_TOP, B.z)
  createEmitter(root, {
    boxes: [{ x: B.x, y: PATH_TOP + 5, z: B.z, sx: 3, sy: 2.5, sz: 3 }],
    count: 50,
    life: 2,
    velocity: [0, 0.8, 0],
    spread: [0.5, 0.4, 0.5],
    size: 0.4,
    color: '#fff3a0',
    intensity: 2.4,
    sprite: 'sparkle',
    twinkle: 6,
    seed: 333,
  })
  register({
    x: B.x,
    z: B.z,
    radius: 5.4,
    title: () => (bestLeft() > 0 ? `Buy ${PETS[BEST_PET.pet].name}` : 'Sold out'),
    sub: () => `x${PETS[BEST_PET.pet].mult} pet  •  ${short(BEST_PET.price)} Wins`,
    tone: () => (S.wins >= BEST_PET.price && bestLeft() > 0 ? 'buy' : 'locked'),
    action: (btn) => {
      if (bestLeft() <= 0) return denied(btn, 'Sold out!')
      if (petSpace() < 1) return denied(btn, 'Pet inventory full')
      if (buyBest()) {
        bought(btn, [B.x, 6, B.z], `${PETS[BEST_PET.pet].name} is yours!`)
        playHatch([{ pet: BEST_PET.pet, rarity: BEST_PET.rarity }], 'rainbow')
      } else denied(btn, `Need ${short(BEST_PET.price - S.wins)} more Wins`)
    },
  })

  // --- Floating egg panel ----------------------------------------------------------------
  const panel = document.createElement('div')
  panel.className = 'egg-panel'
  panel.hidden = true
  panel.innerHTML = `<div class="egg-head"><span class="egg-name"></span><span class="egg-price"></span></div>
    <div class="egg-odds"></div>
    <div class="egg-btns">
      <button type="button" class="egg-btn one"><b>E</b><small>x1 Egg</small></button>
      <button type="button" class="egg-btn three"><b>R</b><small>x3 Eggs</small></button>
      <button type="button" class="egg-btn auto"><b>T</b><small>Auto Open</small></button>
    </div>`
  document.body.append(panel)
  const nameEl = panel.querySelector('.egg-name')
  const priceEl = panel.querySelector('.egg-price')
  const odds = panel.querySelector('.egg-odds')
  const autoBtn = panel.querySelector('.auto')
  let near = null
  let shownFor = null
  let auto = false
  let autoTimer = 0

  const fill = (e) => {
    nameEl.textContent = e.def.name.replace(' Egg', '')
    priceEl.textContent = `${short(e.def.price)} Wins`
    odds.innerHTML = ''
    for (const [id, chance, rarity] of e.def.odds) {
      const cell = document.createElement('div')
      cell.className = 'egg-odd'
      cell.style.setProperty('--rc', RARITY_COLORS[rarity])
      const known = !!S.discovered[id]
      cell.innerHTML = `<img alt="" src="${petThumb(id, !known)}"><span>${chance}%</span><em>${known ? 'x' + PETS[id].mult : '?'}</em>`
      cell.title = known ? PETS[id].name : 'Undiscovered'
      odds.append(cell)
    }
  }
  const open = (n, btn) => {
    if (!near || hatching()) return
    const res = hatch(near.def.id, n)
    if (typeof res === 'string') {
      denied(btn, res === 'Not enough Wins' ? `Need ${short(near.def.price * n - S.wins)} more Wins` : res)
      auto = false
      autoBtn.classList.remove('on')
      return
    }
    burst3d(near.x, 3.5, near.z, { n: 30, colors: near.def.color === 'rainbow' ? RAINBOW : [near.def.color, '#ffffff'], speed: [2, 6] })
    playHatch(res, near.def.color, auto)
    shownFor = null // refresh the silhouettes
  }
  panel.querySelector('.one').addEventListener('click', (e) => open(1, e.currentTarget))
  panel.querySelector('.three').addEventListener('click', (e) => open(3, e.currentTarget))
  autoBtn.addEventListener('click', () => {
    auto = !auto
    autoBtn.classList.toggle('on', auto)
    autoTimer = 0
  })
  window.addEventListener('keydown', (e) => {
    if (!near || e.repeat || e.target instanceof HTMLInputElement) return
    if (e.code === 'KeyE') open(1, panel.querySelector('.one'))
    else if (e.code === 'KeyR') open(3, panel.querySelector('.three'))
    else if (e.code === 'KeyT') autoBtn.click()
  })

  return {
    nearEgg: () => !!near,
    update(dt, t, px, pz, blocked) {
      for (const e of eggs) {
        e.egg.rotation.y = t * 0.6 + e.x
        e.egg.position.y = 1.4 + Math.abs(Math.sin(t * 1.8 + e.x)) * 0.25
      }
      best.rotation.y = Math.sin(t * 0.6) * 0.5
      best.position.y = 2.6 + Math.sin(t * 1.6) * 0.3
      animatePet(best, t)
      beams.rotation.y = t * 0.2
      stock.set(`STOCK: ${bestLeft()}/${BEST_PET.stock}`)

      near = null
      if (!blocked) for (const e of eggs) if (Math.hypot(px - e.x, pz - e.z) < 4.6) near = e
      if (!near) {
        panel.hidden = true
        shownFor = null
        if (auto) {
          auto = false
          autoBtn.classList.remove('on')
        }
        return
      }
      if (shownFor !== near) {
        fill(near)
        shownFor = near
      }
      const p = toScreen(near.x, 7.2, near.z)
      panel.hidden = !p
      if (p) {
        panel.style.left = `${p[0]}px`
        panel.style.top = `${p[1]}px`
      }
      if (auto && !hatching()) {
        autoTimer -= dt
        if (autoTimer <= 0) {
          autoTimer = 0.35
          open(S.wins >= near.def.price * 3 ? 3 : 1, autoBtn)
        }
      }
    },
  }
}
