import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { AUDIO, CAMERA, ECON, graphicsPreset, RENDER, AREAS } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onAnyKey, onKey, releaseLock, setCursorNeeded } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn } from './player.js'
import { setCameraSensitivity, setRideView, syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { followBones } from './avatar/loader.js'
import { buildLook } from './avatar/look.js'
import { createEmotePlayer, loadEmotes } from './avatar/emotes.js'
import { inputState } from './input.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { buildHub, surfaceAt } from './hub.js'
import { buildTraining } from './training.js'
import { createPadRide } from './padRide.js'
import { buildTubeShop } from './tubeShop.js'
import { buildEggs } from './eggs.js'
import { createWorlds } from './worlds.js'
import { createIntro } from './intro.js'
import { createOffline } from './offline.js'
import { createFollowers } from './follow.js'
import { createGoldenKey } from './goldenKey.js'
import { installFx, updateFx, burst3d } from './fx3d.js'
import { setParticleDensity, updateParticles } from './particles.js'
import { installThumbs } from './thumbs.js'
import { buildHud, showBanner, updateHud } from './hud.js'
import { setSettingsHooks } from './windows.js'
import { anyWindowOpen, closeTopWindow } from './uiWindow.js'
import { setCamera, toScreen, updateInteract } from './interact.js'
import { createTrainUi } from './trainUi.js'
import { hatching } from './hatch.js'
import { installAudio, sfx, setAdMuted, setFxLevel, setMusicLevel, setVolume, updateAudio } from './audio/index.js'
import { S, addSlide, equippedPets, gainPerTick, on, slideUnlocked, tickPlaytime } from './state.js'
import { hasServer, initNet, net, setPresence } from './net.js'
import { createRemotePlayers, myLook } from './remotePlayers.js'
import { ECON as E } from './training.js'
import { short } from './format.js'
import { toast } from './feedback.js'

// The save first (the browser save now, the server's once it answers), so everything built
// below starts from it.
initNet()

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> hub + sky + lighting,
// player body -> HUD -> avatar (async, swaps in when ready) -> loop.
let lighting = null
let renderer = null
let postfx = null
let quality = null

// Boxity's volume sliders ("80" = this game's own mix); the Settings window's switches on top.
let musicScale = 1
function applyAudio() {
  setMusicLevel(S.settings.music !== false ? Math.min(1, 0.7 * musicScale) : 0)
  setFxLevel(S.settings.sfx !== false ? 0.85 : 0)
}

function applySetting(key, value) {
  if (key === 'master_volume') setVolume((AUDIO.volume * value) / 80)
  else if (key === 'music_volume') {
    musicScale = value / 80
    applyAudio()
  } else if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'graphics_quality' && renderer) {
    quality = value
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    setParticleDensity(next.particles)
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installThumbs(renderer)
// Esc with the cursor free: close a window, else the portal menu (never on the press that freed it).
installInput((justReleased) => closeTopWindow() || justReleased || bloxity.showMenu(), renderer.domElement)
installAudio()

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
setCamera(camera)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + the hub ----------------------------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

lighting = createLighting(scene, renderer, preset)
bloxity.loadingStep('Building the park')
installFx(scene)
const hub = buildHub(scene)
const training = buildTraining(scene)
const ride = createPadRide(scene)
const tubeShop = buildTubeShop(scene)
const eggs = buildEggs(scene)
const worlds = createWorlds(scene)
let lane = worlds.lane() // the lane of the world the player is in (reassigned every frame)
createPlayerBody()
syncYawToPlayer()
setParticleDensity(preset.particles)

// --- Player avatar -----------------------------------------------------------------------
const playerGroup = new Group()
scene.add(playerGroup)
const avatarHolder = new Group()
playerGroup.add(avatarHolder)
const emotes = createEmotePlayer()
let worn = null
worlds.attach(playerGroup, camera) // a slide run poses the rider and drives the camera
let avatar = null
let animator = null
let generation = 0
let avatarReady = false

function setAvatar(next) {
  if (avatar) avatarHolder.remove(avatar)
  disposeAnimator(animator)
  avatar = next
  avatarHolder.add(avatar)
  animator = makeAnimator(avatar)
  emotes.stop()
  emotes.setRoot(avatar)
}
setAvatar(buildDefaultCharacter())

async function loadAvatar() {
  const mine = ++generation
  try {
    const look = bloxity.sdk() ? { equipped: bloxity.getEquippedAvatar(), proportions: bloxity.getProportions(), outfitKey: bloxity.getOutfitKey() } : null
    const built = await buildLook(look)
    if (mine !== generation) return built.dispose()
    setAvatar(built.root)
    worn?.dispose()
    worn = built
  } finally {
    if (mine === generation) avatarReady = true
  }
}
let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar()
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => worn?.setProportions(bloxity.getProportions()))
bloxity.onRespawnRequest(respawn)

// --- Boxity platform features -------------------------------------------------------------
// Emotes: picked in the portal's wheel, played here and relayed to the others (presence).
let emote = ''
let emoteSeq = 0
bloxity.onEmote((id) => {
  emote = id && !lane.isRunning() ? `${id}#${++emoteSeq}` : ''
  emotes.play(emote && id)
})
loadEmotes()
bloxity.onChat((message) => message.isLocalPlayer && bloxity.chatBubble(playerGroup, message, 2.6))
bloxity.onBadge(() => sfx.rebirth())
// Ad breaks (Boxity starts them): the game stands still and silent underneath.
let adBreak = false
bloxity.onAdBreak((running) => {
  adBreak = running
  setAdMuted(running)
})
// Which screen is up, so Boxity can place its banners round it.
let screen = ''
function reportScreen() {
  const next = anyWindowOpen() ? 'panel' : lane.isRunning() && lane.run.phase === 'done' ? 'results' : 'gameplay'
  if (next === screen) return
  screen = next
  bloxity.adScreen(next)
}

const followers = createFollowers(scene, playerGroup)
// The first-join cutscene (started below, once the save is known).
const intro = createIntro({ scene, camera, worlds, playerGroup })
// "Welcome Back!": offline rewards, shown once nothing else owns the screen.
const offline = createOffline({ busy: () => intro.active() || lane.isRunning() || anyWindowOpen() || hatching() || shownLoading })
buildHud()
worlds.mountHud()
const goldenKey = createGoldenKey(scene, showBanner)

// --- Settings + audio levels ---------------------------------------------------------------
// Settings > Music / Sound Effects switch the buses on and off (saved with the progress).
applyAudio()
on('settings', applyAudio)
setSettingsHooks({
  apply: applyAudio,
  quality: () => quality ?? bloxity.settings.graphics_quality,
  setQuality: (q) => {
    applySetting('graphics_quality', q)
    bloxity.saveSetting('graphics_quality', q) // the portal menu shows the same choice
  },
  respawn: () => !lane.isRunning() && respawn(),
})

// --- Modes + keys ----------------------------------------------------------------------------
onModeChanged((mode) => {
  avatarHolder.visible = mode !== 'player'
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => {
  lighting.toggleDayNight()
  sfx.dayNight()
})
onKey('KeyR', () => {
  if (!eggs.nearEgg() && !lane.isRunning()) respawn()
})
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn: () => !lane.isRunning() && respawn() })

// --- Training ------------------------------------------------------------------------------
// On an unlocked pad: a gain every ECON.trainEvery s, plus extra gains for key presses /
// taps (the "keyboard" in the name). Gains pop out of the player as floating numbers.
let pad = null
let trainT = 0
let combo = 0
let comboT = 0
let lastTap = 0
let lockedToast = null
let gains = 0
let stoppedPad = null // the pad Stop stepped off (ignored until the player leaves it)
// The player's head on screen (gains pop out of it), or null off screen.
function headPoint() {
  const p = playerGroup.position // the drawn body, up on the slide
  return toScreen(p.x, p.y + 2.4, p.z)
}
function gain(share, tap) {
  const n = Math.max(1, Math.round(gainPerTick(pad.def.mult) * share))
  addSlide(n, ECON.xpPerTick)
  combo++
  comboT = 1.2
  sfx.trainTick(combo, tap)
  const p = playerGroup.position
  const s = headPoint()
  if (s) {
    trainUi.gainPop(s[0], s[1], `+${short(n)}`, tap ? 'tap' : 'tick')
    if (++gains % 3 === 0) trainUi.fly(s[0], s[1])
  }
  burst3d(p.x, p.y + 0.4, p.z, { n: tap ? 6 : 4, colors: [pad.def.water, '#ffffff'], speed: [1.5, 3.5], up: 2.5, life: [0.3, 0.6], size: [0.25, 0.45] })
}
function tap(auto = false) {
  if (!pad || anyWindowOpen() || hatching()) return
  const now = performance.now() / 1000
  if (!auto && now - lastTap < ECON.tapCooldown) return
  lastTap = now
  ride.boost()
  gain(ECON.tapBonus, true)
}
// A click bubble popped at screen (x, y): a burst of slide worth mult x a few ticks,
// shown as one big "+N" and a stream of tube icons into the counter.
function bubbleGain(def, x, y) {
  if (!pad) return
  const n = Math.max(1, Math.round(gainPerTick(pad.def.mult) * def.mult * ECON.bubbleTicks))
  addSlide(n, ECON.xpPerTick * 2)
  trainUi.gainPop(x, y + 40, `+${short(n)}`, 'bonus')
  const icons = def.mult >= 20 ? 10 : def.mult >= 3 ? 6 : 4
  for (let i = 0; i < icons; i++) trainUi.fly(x, y, i * 55)
  const p = playerGroup.position
  ride.boost()
  burst3d(p.x, p.y + 1.2, p.z, { n: def.mult >= 20 ? 40 : 16, colors: def.colors, speed: [2, 6], up: 4, life: [0.5, 1], size: [0.3, 0.55] })
}
const trainUi = createTrainUi({
  tap,
  bubble: bubbleGain,
  stop() {
    if (!pad) return
    stoppedPad = pad
    // Step off the front of the pad, facing it.
    resetPlayer({ x: pad.x, y: player.position.y + 0.1, z: pad.z + 4.4 }, player.facing)
    syncYawToPlayer()
  },
})
onAnyKey((code) => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(code)) return
  tap()
})
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse') tap()
  else if (pad) tap()
})

// Training bubbles, hatching, windows and the intro are clicked: the cursor stays free for them.
const cursorNeeded = () => !!pad || anyWindowOpen() || hatching() || intro.active()
setCursorNeeded(cursorNeeded)

function updateTraining(dt) {
  comboT -= dt
  if (comboT <= 0) combo = 0
  const p = player.position
  let at = lane.isRunning() || intro.active() ? null : training.padAt(p.x, p.z, p.y)
  if (at && at === stoppedPad) at = null
  else stoppedPad = null
  if (at && !slideUnlocked(at.def)) {
    if (lockedToast !== at) {
      lockedToast = at
      if (at.def.world && S.worldsUnlocked < at.def.world) toast(`Opens with World ${at.def.world}`, 'bad'), sfx.deny()
      else if (!at.def.price) toast(`Needs ${at.def.rebirths} Rebirths (you have ${S.rebirths})`, 'bad'), sfx.deny()
    }
    pad = null
    return
  }
  lockedToast = at
  if (at !== pad) {
    pad = at
    trainT = 0
    if (pad) sfx.padEnter()
  }
  if (!pad) return
  trainT += dt
  while (trainT >= ECON.trainEvery) {
    trainT -= ECON.trainEvery
    gain(1, false)
  }
}

// --- Multiplayer -----------------------------------------------------------------------------
// What the others see of this player, and the others themselves.
const others = createRemotePlayers(scene, training.padAt)
const forward = new Vector3()
const cm = (v) => Math.round(v * 100) / 100
const slidePose = () => {
  const at = lane.track()
  return at ? { run: cm(at.run), lane: cm(at.lane), lift: cm(at.lift), world: at.world } : null
}
setPresence(() => {
  const p = player.renderPosition
  const running = lane.isRunning()
  // The facing comes off the drawn body, so it follows the slide's curves on a run.
  forward.set(0, 0, 1).applyQuaternion(playerGroup.quaternion)
  return {
    pose: {
      x: cm(p.x),
      y: cm(p.y),
      z: cm(p.z),
      yaw: cm(Math.atan2(forward.x, forward.z)),
      speed: cm(running ? lane.speed() : Math.hypot(player.velocity.x, player.velocity.z)),
      mode: running ? 2 : pad ? 1 : 0,
      ...slidePose(),
    },
    loadout: { tube: S.tube, trail: S.trail, pets: equippedPets().map((pet) => pet.id) },
    avatar: myLook(),
    emote,
  }
})

// --- Loop -----------------------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0
const jets = worlds.lanes[0].jets
const portalPos = AREAS.portal
const audioState = { camera, player: { x: 0, y: 0, z: 0, vy: 0, grounded: true, speed: 0 }, surface: 'stud', running: false, windowOpen: false, jets, portal: portalPos }

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1)
  const t = clock.elapsedTime
  if (adBreak) return
  lane = worlds.lane()
  const running = lane.isRunning()

  stepPhysics(dt)
  interpolatePlayer()
  tickPlaytime(dt)

  const p = player.renderPosition
  const speed = running ? lane.speed() : Math.hypot(player.velocity.x, player.velocity.z)
  playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.set(0, player.facing, 0, 'YXZ')
  updateTraining(dt)
  if (cursorNeeded()) releaseLock()
  // On a pad the drawn body rides the slide above it (padRide.js).
  if (running || intro.active()) ride.reset()
  const event = ride.update(dt, pad, p)
  if (event === 'jet') sfx.padJet()
  else if (event === 'drop') {
    sfx.padWhee()
    const s = headPoint()
    if (s) trainUi.shout(s[0], s[1] - 50, 'WHEEE!')
  } else if (event === 'splash') {
    sfx.padSplash()
    const s = headPoint()
    if (s) trainUi.shout(s[0], s[1] - 50, 'SPLASH!')
  }
  const riding = ride.weight > 0
  const sitting = running || riding
  // Riding the Slide Zone: the body leans back into the tube.
  if (riding) ride.apply(playerGroup, avatarHolder, player.facing)
  else {
    avatarHolder.rotation.x += ((running ? -0.35 : 0) - avatarHolder.rotation.x) * Math.min(1, dt * 8)
    avatarHolder.position.y = 0
  }
  setRideView(ride.offset, ride.phase)
  animator?.update(dt, { grounded: sitting ? true : player.grounded, speed: sitting ? 0 : speed, verticalVelocity: sitting ? 0 : player.velocity.y, turn: 0, pose: riding ? ride.pose : null, poseWeight: ride.weight })
  // An emote ends as soon as the player does something else.
  if (emote && (running || pad || !player.grounded || inputState.move.x || inputState.move.z || !emotes.playing())) {
    emote = ''
    emotes.stop()
  }
  emotes.update(dt)
  followBones(avatar)
  reportScreen()

  updateCamera(camera, dt)
  hub.update(dt, t)
  training.update(dt, t, pad)
  tubeShop.update(dt, t)
  const busy = anyWindowOpen() || hatching()
  eggs.update(dt, t, p.x, p.z, busy || running)
  worlds.update(dt, t, !busy && !pad && !intro.active())
  intro.update(dt, t)
  offline.update()
  followers.update(dt, t, { speed, running, training: riding, home: p })
  others.update(dt, t, camera.position)
  if (running) lane.showRivals(others.riders(lane.wi))
  goldenKey.update(dt, t, p.x, p.z, running)
  updateInteract(p.x, p.z, busy || running || eggs.nearEgg() || intro.active())
  lighting.update(dt, intro.active() ? camera.position : playerGroup.position) // the sky follows the intro's camera to other worlds
  updateParticles(t, renderer.domElement.height)
  updateFx(dt, renderer.domElement.height)
  updateHud(dt, { pad })
  trainUi.update(dt, pad, busy)

  const a = audioState
  a.player.x = p.x
  a.player.y = p.y
  a.player.z = p.z
  a.player.vy = player.velocity.y
  a.player.grounded = player.grounded
  a.player.speed = speed
  a.surface = surfaceAt(p.x, p.z)
  a.running = running
  a.windowOpen = anyWindowOpen()
  a.cinematic = intro.active() ? 1 : undefined
  updateAudio(dt, a)

  postfx.render()

  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

// --- First join: the cutscene -----------------------------------------------------------------
// Only once the server has said what this player has saved does a new one get the intro, so a
// returning player never sees it. If the server doesn't answer in time it is skipped this visit.
;(function waitForSave(waited = 0) {
  const known = net.hydrated || !hasServer()
  if ((!known && waited < 8000) || shownLoading) return setTimeout(() => waitForSave(waited + 250), 250)
  if (!known) return toast("Can't reach the server yet. Progress isn't being saved!", 'bad')
  if (!S.introSeen) intro.start()
})()
on('rebirth', () => burst3d(player.position.x, 2, player.position.z, { n: 120, colors: ['#ff4fd8', '#ffffff', '#ffe14a', '#5fe8ff'], speed: [4, 12], up: 8, life: [1, 1.8], kind: 'confetti', gravity: 6, drag: 1.2 }))

if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { others, player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, S, get lane() { return worlds.lane() }, worlds, intro, offline, net }
}
void E
