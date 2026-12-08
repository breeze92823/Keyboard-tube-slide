// Game audio, the one import the rest of the game uses:
//   import { sfx, installAudio, updateAudio } from './audio/index.js'
// installAudio() once at boot (the context starts on the first gesture), then
// updateAudio(dt, state) every frame for footsteps, jumps, ambience and the music's
// intensity, and sfx.<name>() for one-shots. Every button press anywhere gets its
// click from one capture-phase listener, so menus need no wiring of their own.
import { A, installAudio as installCore, isMuted, onStart, setAdMuted, setDucked, setFxLevel, setMusicLevel, setMuted, setVolume, toggleMuted } from './core.js'
import * as sfx from './sfx.js'
import { buildAmbience, setSlideLoop, updateAmbience } from './ambience.js'
import { setMusicIntensity, setMusicWorld, startMusic } from './music.js'

export { sfx, setAdMuted, setVolume, setMuted, isMuted, toggleMuted, setFxLevel, setMusicLevel, setSlideLoop, setMusicIntensity, setMusicWorld }

function onPress(e) {
  if (e.button > 0) return
  const b = e.target.closest?.('button, [role="button"]')
  if (!b || b.disabled) return
  const pan = Math.max(-0.6, Math.min(0.6, (e.clientX / window.innerWidth - 0.5) * 1.2))
  if (b.classList.contains('uiw-btn') || b.classList.contains('rb-btn') || b.classList.contains('hud-big')) sfx.press(pan)
  else if (b.closest('.uiw-grid, .egg-odds, .uiw-body')) sfx.tick(pan)
  else if (b.classList.contains('hud-toggle')) sfx.toggle(!b.classList.contains('on'))
  else sfx.click(pan)
}

export function installAudio() {
  installCore()
  window.addEventListener('pointerdown', onPress, { capture: true, passive: true })
  onStart(() => {
    buildAmbience()
    startMusic()
  })
}

// Feedback hooks for uiWindow.replay: they wait one task so a specific sound fired in
// the same handler wins.
export function feedback(kind) {
  setTimeout(() => {
    if (kind === 'shake') return sfx.deny()
    if (sfx.claimedRecently()) return
    if (kind === 'bump') return sfx.equip()
  }, 0)
}

// st: { camera, player: {x, y, z, vy, grounded, speed}, surface, running, windowOpen, jets, portal }
const prev = { grounded: true, vy: 0, init: false, stride: 0 }
let started = false
onStart(() => (started = true))
export function updateAudio(dt, st) {
  if (!started || !A.ctx || A.ctx.state !== 'running') return
  const p = st.player
  if (prev.init && !st.running) {
    if (prev.grounded && !p.grounded && p.vy > 2) sfx.jump()
    if (!prev.grounded && p.grounded && prev.vy < -3) sfx.land(Math.min(1, -prev.vy / 18))
    // Footsteps: one per ~1.9 m travelled on the ground.
    if (p.grounded && p.speed > 1) {
      prev.stride += p.speed * dt
      if (prev.stride > 1.9) {
        prev.stride = 0
        sfx.step(st.surface, Math.min(1, p.speed / 10))
      }
    }
  }
  prev.grounded = p.grounded
  prev.vy = p.vy
  prev.init = true
  setDucked(st.windowOpen)
  setMusicIntensity(st.cinematic ?? (st.running ? 1 : 0))
  const e = st.camera.matrixWorld.elements
  const rl = Math.hypot(e[0], e[2]) || 1
  updateAmbience(dt, {
    listener: { x: st.camera.position.x, z: st.camera.position.z, rightX: e[0] / rl, rightZ: e[2] / rl },
    jets: st.jets,
    portal: st.portal,
    running: st.running,
  })
}
