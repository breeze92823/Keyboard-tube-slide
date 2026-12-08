// The three worlds and getting between them. World 1 is the hub and its Slide Zone; Worlds 2 and 3
// are slides of their own far away, each starting from a small lobby platform (training slides,
// the slide's mouth, a portal home). Flying through the portal at the end of a world's slide opens
// the next world and lands you in its lobby; the hub's world portal (and the HUD's Worlds button)
// travels to any open world. Each world's lane is built the first time it is needed.
// Also here: the "next goal" tracker over the Slide counter, so there is always a target.
import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import './worlds.css'
import { HUB, SPAWN, SPAWN_FACING, WORLDS } from './config.js'
import { buildLane } from './lane.js'
import { pathFor } from './slidePath.js'
import { legoBox, legoMat } from './lego.js'
import { label, put, solidBox } from './propkit.js'
import { buildSwirlPortal } from './portal.js'
import { createEmitter } from './particles.js'
import { register } from './interact.js'
import { player, resetPlayer, setSpawn } from './player.js'
import { syncYawToPlayer } from './camera.js'
import { S, bestIn, on, reachedIn } from './state.js'
import { createWindow, uiButton } from './uiWindow.js'
import { sfx, setMusicWorld } from './audio/index.js'
import * as ride from './audio/slideSfx.js'
import { flash } from './juice.js'
import { commas, short } from './format.js'
import { toast } from './feedback.js'
import { setHubPortalAction } from './hub.js'
import { burst3d, RAINBOW } from './fx3d.js'

const LOBBY = { halfW: 28, depth: 50, wall: 2.4, spawnZ: 30, portalZ: 44 }
const THEME = {
  frost: { floor: '#f4faff', edge: '#8fc8f0', wall: '#bfe6ff', portal: ['#1f5cff', '#bff4ff', '#5fc8ff'], fx: '#ffffff', title: ['#dff6ff', '#5fb8ff'] },
  desert: { floor: '#f2c66d', edge: '#c98a3a', wall: '#e8b25a', portal: ['#d44a00', '#ffe14a', '#ff9a1f'], fx: '#ffe0a0', title: ['#ffe7a0', '#ff8a1f'] },
}

// Where the player stands on arriving in world i (0 = the hub).
export function spawnOf(i) {
  if (i === 0) return { x: SPAWN.x, y: SPAWN.y, z: SPAWN.z, facing: SPAWN_FACING }
  const o = WORLDS[i].origin
  return { x: o.x, y: o.y + 0.2, z: o.z + LOBBY.spawnZ, facing: Math.PI }
}
// Where a finished run puts the player back: by the slide's mouth.
function homeOf(i) {
  if (i === 0) return { x: SPAWN.x, y: SPAWN.y, z: HUB.minZ + 10, facing: Math.PI }
  const o = WORLDS[i].origin
  return { x: o.x, y: o.y + 0.2, z: o.z + 12, facing: Math.PI }
}

// A world's lobby: a studded platform with low walls, open to the north where the slide
// starts, its name over the mouth, and a portal home at the south end.
function buildLobby(scene, i, travel) {
  const w = WORLDS[i]
  const th = THEME[w.theme]
  const o = w.origin
  const root = new Group()
  scene.add(root)
  const { halfW, depth, wall } = LOBBY
  const cz = o.z + depth / 2
  put(root, legoBox(halfW * 2, 1, depth), legoMat(th.floor), o.x, o.y - 0.5, cz)
  put(root, legoBox(halfW * 2 + 4, 6, depth + 4), legoMat(th.edge), o.x, o.y - 4, cz)
  solidBox(halfW, 0.5, depth / 2, o.x, o.y - 0.5, cz)
  // Walls: east, west, south, and the north wall either side of the mouth.
  const wm = legoMat(th.wall)
  const side = halfW - 10
  for (const s of [-1, 1]) {
    put(root, legoBox(1.2, wall, depth), wm, o.x + s * (halfW - 0.6), o.y + wall / 2, cz)
    solidBox(0.6, 3, depth / 2, o.x + s * (halfW - 0.6), o.y + 3, cz)
    put(root, legoBox(side, wall, 1.2), wm, o.x + s * (10 + side / 2), o.y + wall / 2, o.z + 0.6)
    solidBox(side / 2, 3, 0.6, o.x + s * (10 + side / 2), o.y + 3, o.z + 0.6)
  }
  put(root, legoBox(halfW * 2, wall, 1.2), wm, o.x, o.y + wall / 2, o.z + depth - 0.6)
  solidBox(halfW, 3, 0.6, o.x, o.y + 3, o.z + depth - 0.6)
  // The world's name over the mouth.
  const t1 = label(w.title, 2.8, { color: '#ffffff', outline: '#15131c', outlineWidth: 18 })
  t1.position.set(o.x, o.y + 23.5, o.z - 4)
  const t2 = label(w.name.toUpperCase(), 4.4, { colors: th.title, outline: '#15131c', outlineWidth: 18 })
  t2.position.set(o.x, o.y + 20, o.z - 4)
  root.add(t1, t2)
  // Portal home.
  const portal = buildSwirlPortal(3.6, ['#6a1fff', '#ff7ad9', '#c64fff'])
  portal.group.position.set(o.x, o.y + 4.4, o.z + LOBBY.portalZ)
  root.add(portal.group)
  for (const s of [-1, 1]) {
    put(root, legoBox(1.4, 9, 1.4), legoMat('#24127a'), o.x + s * 4.6, o.y + 4.5, o.z + LOBBY.portalZ)
    solidBox(0.7, 4.5, 0.7, o.x + s * 4.6, o.y + 4.5, o.z + LOBBY.portalZ)
  }
  const home = label('THE PARK', 1.8, { color: '#ffe21c', outline: '#2a0a66' })
  home.position.set(o.x, o.y + 10, o.z + LOBBY.portalZ)
  root.add(home)
  register({
    x: o.x,
    z: o.z + LOBBY.portalZ - 1.5,
    radius: 4.5,
    enabled: () => current === i,
    title: () => 'Back to the Park',
    sub: () => 'Train, hatch eggs, shop',
    tone: () => 'ok',
    action: () => travel(0),
  })
  // Snow / sand drifting over the lobby.
  createEmitter(root, {
    boxes: [{ x: o.x, y: o.y + 10, z: cz, sx: halfW + 10, sy: 10, sz: depth / 2 + 10 }],
    count: 220,
    life: 6,
    velocity: w.theme === 'frost' ? [0.4, -2.2, 0.2] : [2.2, 0.3, 0.6],
    spread: [0.5, 0.4, 0.5],
    size: 0.4,
    color: th.fx,
    intensity: 1.3,
    opacity: 0.85,
    sprite: 'dot',
    seed: 40 + i,
  })
  return { root, portal, portalPos: new Vector3(o.x, o.y, o.z + LOBBY.portalZ) }
}

let current = 0 // the world the player is in (0-based)

export function createWorlds(scene) {
  const lanes = []
  const lobbies = []
  const hooks = (i) => ({
    home: () => homeOf(i),
    onPortal: (wi, { first }) => travel(wi + 1 < WORLDS.length ? wi + 1 : 0, { first, fromPortal: true }),
  })
  function ensure(i) {
    if (!lanes[i]) {
      lanes[i] = buildLane(scene, i, hooks(i))
      if (i > 0) lobbies[i] = buildLobby(scene, i, travel)
      lanes[i].setVisible(i === current)
    }
    return lanes[i]
  }
  ensure(0)

  // --- Travel: a warp flash, the teleport, then the world's title card ---------------------------
  const warp = document.createElement('div')
  warp.className = 'warp-veil'
  document.body.append(warp)
  const card = document.createElement('div')
  card.className = 'world-card'
  card.hidden = true
  document.body.append(card)
  let busy = false
  let attach = null // (group, camera) for lanes built later
  function showCard(i, sub = '') {
    const w = WORLDS[i]
    card.innerHTML = `<div class="wc-world">${w.title}</div><div class="wc-name wc-${w.theme}">${w.name}</div>${sub ? `<div class="wc-sub">${sub}</div>` : ''}`
    card.hidden = false
    card.classList.remove('show')
    void card.offsetWidth
    card.classList.add('show')
    ride.titleHit(1)
    clearTimeout(card.timer)
    card.timer = setTimeout(() => (card.hidden = true), 3200)
  }
  function setWorld(i) {
    current = i
    for (let k = 0; k < lanes.length; k++) lanes[k]?.setVisible(k === i)
    const sp = spawnOf(i)
    setSpawn({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
    setMusicWorld(i)
  }
  // opts: { first (just unlocked), fromPortal (the lane already played the warp sound) }
  function travel(i, opts = {}) {
    if (busy) return
    if (i > 0 && S.worldsUnlocked < i + 1) {
      toast(`${WORLDS[i].title} is locked: reach the portal at the end of ${WORLDS[i - 1].title}!`, 'bad')
      sfx.deny()
      return
    }
    busy = true
    if (!opts.fromPortal) ride.portalWarp()
    warp.classList.remove('out')
    warp.classList.add('in')
    const lane = ensure(i)
    if (attach) lane.attach(...attach)
    setTimeout(() => {
      lanes[current]?.stop()
      setWorld(i)
      const sp = spawnOf(i)
      resetPlayer({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
      syncYawToPlayer()
      warp.classList.remove('in')
      warp.classList.add('out')
      flash('white')
      busy = false
      if (i > 0) showCard(i, opts.first ? 'UNLOCKED!' : '')
      else if (opts.fromPortal) toast('Back in the park! More worlds coming soon.', 'good')
      if (opts.first) {
        burst3d(sp.x, sp.y + 2, sp.z - 4, { n: 160, colors: RAINBOW, speed: [5, 14], up: 9, life: [1, 2], size: [0.35, 0.75], kind: 'confetti', gravity: 6, drag: 1.1 })
      }
    }, opts.fromPortal ? 60 : 420)
  }

  // --- The world picker (hub portal, HUD button) ------------------------------------------------
  const win = createWindow({ title: 'Worlds', icon: GLOBE, className: 'w-worlds', onOpen: () => render() })
  function render() {
    const body = win.body
    body.innerHTML = ''
    const grid = document.createElement('div')
    grid.className = 'wl-grid'
    WORLDS.forEach((w, i) => {
      const open = S.worldsUnlocked >= i + 1
      const P = pathFor(i)
      const best = bestIn(i)
      const card = document.createElement('div')
      card.className = `wl-card wl-${w.theme ?? 'meadow'} ${open ? '' : 'locked'} ${i === current ? 'here' : ''}`
      card.innerHTML = `<div class="wl-num uiw-text">${w.title}</div><div class="wl-name uiw-text">${w.name}</div>
        <div class="wl-info">${open ? `Best ${commas(Math.round(best))}m / ${commas(P.maxRun)}m<br>${w.sections[reachedIn(i)].name} reached` : `Reach the portal at the end of ${WORLDS[i - 1].title}`}</div>
        <div class="wl-bar"><span style="width:${open ? Math.min(100, (best / P.maxRun) * 100).toFixed(1) : 0}%"></span></div>
        <div class="wl-perks">x${short(Math.round(w.winsPerM * 18 * 10) / 10)} Wins per metre</div>`
      const btn = uiButton(i === current ? 'YOU ARE HERE' : open ? 'TRAVEL' : 'LOCKED', open && i !== current ? 'green' : 'red', () => {
        if (!open) return toast(`Reach the end of ${WORLDS[i - 1].title} to open ${w.title}!`, 'bad')
        if (i === current) return
        win.close()
        travel(i)
      })
      btn.disabled = i === current
      card.append(btn)
      grid.append(card)
    })
    body.append(grid)
  }
  setHubPortalAction(() => win.open())
  on('worlds', () => win.isOpen() && render())

  const worldsBtn = document.createElement('button')
  worldsBtn.type = 'button'
  worldsBtn.className = 'hud-worlds hud-big ot'
  worldsBtn.innerHTML = `${GLOBE}<span>Worlds</span>`
  worldsBtn.addEventListener('click', () => win.open())

  // --- Next goal: the next section (or the portal) and the Slide it needs -----------------------
  const goal = document.createElement('div')
  goal.className = 'hud-goal ot'
  let goalKey = ''
  function updateGoal() {
    const i = current
    const P = pathFor(i)
    const w = WORLDS[i]
    const best = bestIn(i)
    const next = w.sections.find((s) => s.start > best + 1)
    const target = next ? next.start : P.maxRun
    const what = next ? next.name : WORLDS[i + 1] ? `${WORLDS[i + 1].title} portal` : 'the final portal'
    if (best >= P.maxRun - 1) {
      const key = `done${i}`
      if (key !== goalKey) {
        goalKey = key
        goal.innerHTML = `<span class="g-ico">★</span> ${w.title} complete! ${WORLDS[i + 1] ? `Travel on to ${WORLDS[i + 1].title}` : 'You beat every world!'}`
      }
      return
    }
    const need = P.slideFor(target)
    const pct = Math.max(0, Math.min(100, (Math.log10(1 + S.slide) / Math.max(0.01, Math.log10(1 + need))) * 100))
    const key = `${i}|${what}|${Math.round(pct)}|${Math.round(best)}`
    if (key === goalKey) return
    goalKey = key
    goal.innerHTML = `<span class="g-ico">🎯</span><span class="g-txt">Next: <b>${what}</b> at ${commas(target)}m</span><span class="g-bar"><span style="width:${pct.toFixed(0)}%"></span></span><span class="g-need">${short(Math.ceil(need))} Slide</span>`
  }
  function mountHud() {
    document.querySelector('.hud-right')?.append(worldsBtn)
    document.querySelector('.hud-bottom')?.prepend(goal)
  }

  // Hub portal state text (hub.js asks).
  const lobbyAnim = (t) => {
    for (const l of lobbies) l?.portal.update(t)
  }

  return {
    lanes,
    ensure,
    travel,
    mountHud,
    open: () => win.open(),
    current: () => current,
    lane: () => lanes[current],
    // A lane for the intro's fly-bys (built if needed, made visible while shown).
    show(i, v) {
      ensure(i).setVisible(v || i === current)
    },
    attach(group, camera) {
      attach = [group, camera]
      for (const l of lanes) l?.attach(group, camera)
    },
    update(dt, t, canAuto) {
      lanes[current].update(dt, t, canAuto)
      lobbyAnim(t)
      updateGoal()
      // Walking into the lobby's portal takes you home.
      const lb = lobbies[current]
      if (lb && !lanes[current].isRunning() && !busy) {
        const p = player.position
        if (Math.abs(p.x - lb.portalPos.x) < 3 && Math.abs(p.z - lb.portalPos.z) < 1.2) travel(0)
      }
    },
  }
}

const GLOBE = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" fill="#3fb8ff" stroke="#0c2c7a" stroke-width="5"/><path d="M14 22c8 2 10 8 18 6s6-10 14-8M12 40c10-4 14 4 22 2s8-8 18-6" fill="none" stroke="#5dff6a" stroke-width="6" stroke-linecap="round"/><circle cx="24" cy="20" r="5" fill="#fff" opacity=".6"/></svg>`
export { GLOBE }
void Mesh
void MeshStandardMaterial
