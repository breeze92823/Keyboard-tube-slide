// The first-join cutscene (plays once; remembered as soon as it starts playing, so leaving halfway
// does not replay it: S.introSeen on the server for accounts, plus a flag in this browser, which is
// all a guest has since guest progress is not saved).
// Shots: a crane over the park to the Slide Zone's mouth where the player waits with a few other
// riders -> everyone launches and races all the way down World 1 (the real slide, sped up) and
// through the portal at the end -> a chase down World 2's frosty spiral that pulls out to the whole
// corkscrew -> a ride round a loop-the-loop in World 3 -> back in the park with the goal spelled
// out. Letterbox bars, title cards, a skip button, and the music at full drive throughout.
import { Group, Matrix4, Vector3 } from 'three'
import './intro.css'
import { INTRO, NET, WORLDS } from './config.js'
import { pathFor, makeFrame, profile } from './slidePath.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createFollowers } from './follow.js'
import { S, markIntroSeen, on, trailDef, tubeDef } from './state.js'
import { label } from './propkit.js'
import { player, resetPlayer } from './player.js'
import { syncYawToPlayer } from './camera.js'
import { spawnOf } from './worlds.js'
import * as ride from './audio/slideSfx.js'
import { sfx } from './audio/index.js'
import { ready as audioReady } from './audio/core.js'
import { flash } from './juice.js'
import { burst3d, RAINBOW } from './fx3d.js'
import { saveNow } from './net.js'
import { LANE } from './config.js'

const SIT = LANE.keyHeight + 0.02
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)
const lerp = (a, b, k) => a + (b - a) * k

// Whether someone has played in this browser before (an old browser save counts too).
function seenHere() {
  try {
    return !!(localStorage.getItem(NET.introSeenKey) || localStorage.getItem(NET.legacySave))
  } catch {
    return false
  }
}
function rememberHere() {
  try {
    localStorage.setItem(NET.introSeenKey, '1')
  } catch {
    // Storage blocked: a guest will see it again.
  }
}

// --- Riders who come along ---------------------------------------------------------------------
function makeRider(scene, def) {
  const group = new Group()
  const holder = new Group()
  group.add(holder)
  scene.add(group)
  const r = { group, holder, avatar: null, animator: null, followers: null, s: 0, a: 0, heading: 0, def }
  const setAvatar = (av) => {
    if (r.avatar) holder.remove(r.avatar)
    disposeAnimator(r.animator)
    r.avatar = av
    holder.add(av)
    r.animator = makeAnimator(av)
  }
  setAvatar(buildDefaultCharacter())
  loadBaseCharacter().then((av) => (r.gone ? null : setAvatar(av))).catch(() => {})
  r.followers = createFollowers(scene, group, { tube: () => tubeDef(def.tube), pets: () => [], trail: () => trailDef(def.trail) })
  const tag = label(def.name, 0.55, { color: '#ffffff', outline: '#15131c' })
  tag.position.y = 2.7
  group.add(tag)
  return r
}
const fr = makeFrame()
const q = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
const pt = { x: 0, y: 0, z: 0 }
const xA = new Vector3()
const yA = new Vector3()
const zA = new Vector3()
const basis = new Matrix4()
// Sits a rider in its tube on world wi's slide at (s, a).
function placeOnSlide(r, P, s, a) {
  r.s = s
  r.a = a
  P.frameAt(s, fr)
  P.surfacePoint(s, a, SIT, pt, fr)
  r.group.position.set(pt.x, pt.y, pt.z)
  profile(a, q)
  yA.set(fr.r.x * q.nx + fr.u.x * q.ny, fr.r.y * q.nx + fr.u.y * q.ny, fr.r.z * q.nx + fr.u.z * q.ny)
  zA.set(fr.t.x, fr.t.y, fr.t.z)
  xA.crossVectors(yA, zA).normalize()
  zA.crossVectors(xA, yA)
  r.group.quaternion.setFromRotationMatrix(basis.makeBasis(xA, yA, zA))
  r.heading = Math.atan2(fr.t.x, fr.t.z)
}

export function createIntro({ scene, camera, worlds, playerGroup }) {
  // --- Overlay: letterbox, captions, title cards, skip ---------------------------------------
  const ov = document.createElement('div')
  ov.className = 'intro'
  ov.hidden = true
  ov.innerHTML = `<div class="in-bar top"></div><div class="in-bar bottom"></div>
    <div class="in-black"></div>
    <button type="button" class="in-tap ot" hidden><span class="tap-ico">▶</span>TAP TO PLAY</button>
    <div class="in-title"></div>
    <div class="in-caption ot"></div>
    <button type="button" class="in-skip ot">SKIP ▸▸</button>
    <div class="in-end" hidden><div class="in-steps"></div><button type="button" class="in-go ot">LET'S SLIDE!</button></div>`
  document.body.append(ov)
  const $ = (s) => ov.querySelector(s)
  const black = $('.in-black')
  const titleEl = $('.in-title')
  const caption = $('.in-caption')
  const endEl = $('.in-end')
  let captionText = ''
  function say(text) {
    if (text === captionText) return
    captionText = text
    caption.classList.remove('show')
    void caption.offsetWidth
    caption.innerHTML = text
    if (text) caption.classList.add('show')
  }
  function title(top, main, cls = '') {
    titleEl.innerHTML = `<div class="it-top">${top}</div><div class="it-main ${cls}">${main}</div>`
    titleEl.classList.remove('show')
    void titleEl.offsetWidth
    titleEl.classList.add('show')
    ride.titleHit(1)
  }

  // --- State -----------------------------------------------------------------------------------
  const st = { on: false, shot: '', t: 0, riders: [], camPos: new Vector3(), camLook: new Vector3() }
  const P1 = pathFor(0)
  const hold = () => {} // player.driven while the camera is elsewhere: the player stands still
  const look = new Vector3()

  function clearRiders() {
    for (const r of st.riders) {
      r.gone = true
      r.followers.dispose?.()
      disposeAnimator(r.animator)
      scene.remove(r.group)
    }
    st.riders = []
  }

  // Starts behind a black screen: the other worlds are built there (one per frame or so, so
  // nothing stutters), and if the browser hasn't let the game make sound yet (no tap so far)
  // a "tap to play" card waits for one, so the cutscene is never silent.
  const tap = $('.in-tap')
  function start() {
    if (st.on || S.introSeen) return
    if (seenHere()) return markIntroSeen()
    st.on = true
    ov.hidden = false
    document.body.classList.add('intro-on')
    black.classList.add('on')
    player.driven = hold
    const steps = [() => worlds.ensure(1), () => worlds.ensure(2), () => {
      worlds.show(1, false)
      worlds.show(2, false)
      st.riders = INTRO.riders.map((d) => makeRider(scene, d))
    }]
    const next = () => {
      if (!st.on) return
      const step = steps.shift()
      if (step) {
        step()
        return setTimeout(next, 120)
      }
      if (audioReady()) return begin()
      tap.hidden = false
    }
    setTimeout(next, 60)
  }
  function begin() {
    if (!st.on || st.shot) return
    tap.hidden = true
    shotHub()
    black.classList.remove('on')
    markIntroSeen()
    rememberHere()
    saveNow()
  }
  // The tap itself unlocks the audio (core.js listens for it); the context needs a moment.
  tap.addEventListener('click', () => {
    tap.disabled = true
    const t0 = performance.now()
    const wait = () => (audioReady() || performance.now() - t0 > 1500 ? begin() : setTimeout(wait, 50))
    wait()
  })

  // Shot 1: a crane over the park down to the riders in the slide's mouth.
  function shotHub() {
    st.shot = 'hub'
    st.t = 0
    const o = P1.START
    resetPlayer({ x: o.x, y: 0.2, z: o.z + 5 }, Math.PI)
    syncYawToPlayer()
    player.driven = hold
    const spots = [[-4.5, 3], [4.5, 3], [-2.4, 7.5], [2.4, 7.5]]
    st.riders.forEach((r, k) => {
      r.group.position.set(o.x + spots[k][0], 0.16, o.z + spots[k][1])
      r.group.quaternion.identity()
      r.group.rotation.y = Math.PI
      r.heading = Math.PI
      r.mode = 'stand'
    })
    title('WELCOME TO', 'TUBE SLIDE', 'it-rainbow')
    say('Ride the giant keyboard slide...')
  }

  // Shot 2: everyone launches down World 1 to the portal.
  const OFFS = [[-7, -3.2], [-13, 3], [4, -1.2], [-19, 2.4]]
  // In the other worlds the camera chases the first rider; the rest race ahead of it.
  const OFFS_W = [[0, -1.6], [7, 2.6], [13, -2.4], [19, 1.4]]
  function shotRide() {
    st.shot = 'ride'
    st.t = 0
    const lane = worlds.lanes[0]
    lane.start({ demo: true, T: INTRO.ride, a: 0, onPortal: () => shotWorld2() })
    for (const r of st.riders) r.mode = 'ride0'
    say('...and the more <b>Slide</b> you train, the further you go!')
  }

  // Shot 3: World 2, a chase down the spiral pulling out to the whole corkscrew.
  function shotWorld2() {
    st.shot = 'w2'
    st.t = 0
    player.driven = hold
    worlds.show(0, false)
    worlds.show(1, true)
    for (const r of st.riders) r.mode = 'ride1'
    title(WORLDS[1].title, WORLDS[1].name, 'it-frost')
    say('Reach the portal at the end to open new worlds...')
  }
  // Shot 4: World 3, round a loop-the-loop.
  function shotWorld3() {
    st.shot = 'w3'
    st.t = 0
    worlds.show(1, false)
    worlds.show(2, true)
    for (const r of st.riders) r.mode = 'ride2'
    flash('white')
    title(WORLDS[2].title, WORLDS[2].name, 'it-desert')
    say('...with crazier slides and way bigger rewards!')
  }
  // Shot 5: home, and how to get going.
  function shotHome() {
    st.shot = 'home'
    st.t = 0
    worlds.show(2, false)
    worlds.show(0, true)
    clearRiders()
    flash('white')
    ride.portalWarp()
    const sp = spawnOf(0)
    resetPlayer({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
    syncYawToPlayer()
    player.driven = hold
    titleEl.classList.remove('show')
    say('')
    $('.in-steps').innerHTML = `<div class="st"><span>1</span>Train on the <b>water slides</b> to get <b>Slide</b></div>
      <div class="st"><span>2</span>Ride the <b>Slide Zone</b> to earn <b>Wins</b></div>
      <div class="st"><span>3</span>Buy tubes, pets &amp; <b>Rebirth</b> to go further</div>
      <div class="st"><span>4</span>Reach the <b>portal</b> at <b>${P1.maxRun.toLocaleString()}m</b> to open World 2!</div>`
    setTimeout(() => {
      if (!st.on) return
      endEl.hidden = false
      endEl.classList.add('show')
    }, 900)
  }

  function finish() {
    if (!st.on) return
    st.on = false
    st.shot = ''
    tap.hidden = true
    worlds.lanes[0].stop()
    clearRiders()
    worlds.show(1, false)
    worlds.show(2, false)
    worlds.show(0, true)
    if (st.shot !== 'home') {
      const sp = spawnOf(0)
      resetPlayer({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
      syncYawToPlayer()
    }
    player.driven = null
    camera.up.set(0, 1, 0)
    playerGroup.quaternion.identity()
    ov.classList.add('closing')
    document.body.classList.remove('intro-on')
    setTimeout(() => {
      ov.hidden = true
      ov.classList.remove('closing')
      endEl.hidden = true
    }, 400)
    markIntroSeen()
    saveNow()
    sfx.levelUp()
    const p = player.position
    burst3d(p.x, p.y + 2, p.z, { n: 120, colors: RAINBOW, speed: [4, 11], up: 7, life: [0.9, 1.7], size: [0.3, 0.6], kind: 'confetti', gravity: 7, drag: 1.2 })
  }
  $('.in-skip').addEventListener('click', finish)
  $('.in-go').addEventListener('click', finish)
  // Another save loaded meanwhile (signed in) and that player has seen it: stop.
  on('load', () => S.introSeen && finish())

  // --- Cameras -----------------------------------------------------------------------------------
  const cf = makeFrame()
  // Behind and above a rider at s on path P, looking down the slide.
  function chase(P, s, a, dt, back = 7, up = 3.2, snap = false) {
    P.frameAt(s, cf)
    const want = new Vector3(cf.p.x - cf.t.x * back + cf.u.x * up + cf.r.x * a * 0.5, cf.p.y - cf.t.y * back + cf.u.y * up + cf.r.y * a * 0.5, cf.p.z - cf.t.z * back + cf.u.z * up + cf.r.z * a * 0.5)
    const up0 = new Vector3(cf.u.x, cf.u.y, cf.u.z)
    P.frameAt(s + 12, cf)
    look.set(cf.p.x + cf.u.x * 1.5, cf.p.y + cf.u.y * 1.5, cf.p.z + cf.u.z * 1.5)
    if (snap) st.camPos.copy(want)
    else st.camPos.lerp(want, 1 - Math.exp(-dt * 6))
    st.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-dt * 8))
    camera.position.copy(st.camPos)
    camera.up.lerp(up0, snap ? 1 : 1 - Math.exp(-dt * 5)).normalize()
    camera.lookAt(st.camLook)
  }
  function setFov(f) {
    if (Math.abs(camera.fov - f) > 0.05) {
      camera.fov = f
      camera.updateProjectionMatrix()
    }
  }

  // Riders follow the player down World 1, or ride other worlds on their own clock.
  function updateRiders(dt, t) {
    const lane0 = worlds.lanes[0]
    st.riders.forEach((r, k) => {
      if (r.mode === 'stand') {
        r.animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
        r.holder.rotation.x = 0
        r.followers.update(dt, t, { speed: 0, running: false, training: false })
        return
      }
      let P
      let s
      const a = (r.mode === 'ride0' ? OFFS : OFFS_W)[k][1] + Math.sin(t * 1.3 + k * 2) * 0.8
      if (r.mode === 'ride0') {
        P = P1
        s = Math.max(0, lane0.run.s + OFFS[k][0])
      } else {
        const wi = r.mode === 'ride1' ? 1 : 2
        P = pathFor(wi)
        s = Math.max(0, leadS(wi) + OFFS_W[k][0])
        worlds.lanes[wi].pressUnder(s, a)
      }
      placeOnSlide(r, P, s, a)
      if (r.mode === 'ride0') lane0.pressUnder(s, a)
      r.holder.rotation.x = -0.35
      r.animator?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
      r.followers.update(dt, t, { speed: 40, running: true, training: false, heading: r.heading })
    })
  }
  // Where the lead rider is in the World 2 / 3 shots.
  const W3_LOOP = WORLDS[2].loops[0]
  function leadS(wi) {
    if (wi === 1) return 150 + st.t * 150
    return W3_LOOP[0] - 130 + st.t * 115
  }

  // --- Per frame: returns true while the intro owns the camera ---------------------------------
  function update(dt, t) {
    if (!st.on) return false
    st.t += dt
    updateRiders(dt, t)
    const o = P1.START
    switch (st.shot) {
      case 'hub': {
        // Crane from high over the south of the park down behind the riders.
        const k = ease(clamp(st.t / INTRO.hub, 0, 1))
        st.camPos.set(lerp(-40, 0, k), lerp(70, 6, k), lerp(70, o.z + 18, k))
        st.camLook.set(lerp(0, o.x, k), lerp(0, 2, k), lerp(-10, o.z - 20, k))
        camera.position.copy(st.camPos)
        camera.up.set(0, 1, 0)
        camera.lookAt(st.camLook)
        setFov(lerp(55, 68, k))
        if (st.t > INTRO.hub) shotRide()
        return true
      }
      case 'ride':
        // The lane's own chase camera (it is the real slide).
        if (st.t > INTRO.ride * 0.45 && st.t < INTRO.ride * 0.45 + dt * 1.5) say('Every <b>section</b> pays <b>Wins</b>. Grab the rings, hit the <b>boost pads</b>!')
        if (st.t > INTRO.ride * 0.8 && st.t < INTRO.ride * 0.8 + dt * 1.5) say('The <b>portal</b> at the very end leads to new worlds...')
        return false
      case 'w2': {
        const P = pathFor(1)
        const s = leadS(1)
        worlds.lanes[1].preview(dt, t, s)
        const split = INTRO.world2 * 0.5
        if (st.t < split) chase(P, s, 0, dt, 7.5, 3.4, st.t < dt * 1.5)
        else {
          // Pull out and round the whole spiral and its tower.
          const c = worlds.lanes[1].world.centre
          const k = ease(clamp((st.t - split) / (INTRO.world2 - split), 0, 1))
          const ang = 0.6 + k * 1.4
          const rad = lerp(60, 240, k)
          const y = P.START.y + lerp(10, 70, k)
          const want = new Vector3(c.x + Math.cos(ang) * rad, y, c.z + Math.sin(ang) * rad)
          st.camPos.lerp(want, 1 - Math.exp(-dt * 3))
          st.camLook.lerp(look.set(c.x, P.START.y - 140 * k, c.z), 1 - Math.exp(-dt * 3))
          camera.position.copy(st.camPos)
          camera.up.lerp(new Vector3(0, 1, 0), 1 - Math.exp(-dt * 4))
          camera.lookAt(st.camLook)
        }
        setFov(74)
        if (st.t > INTRO.world2) shotWorld3()
        return true
      }
      case 'w3': {
        const P = pathFor(2)
        const s = leadS(2)
        worlds.lanes[2].preview(dt, t, s)
        const split = INTRO.world3 * 0.62
        if (st.t < split) chase(P, s, 0, dt, 7, 3, st.t < dt * 1.5)
        else {
          // Out to the side of the loop.
          const l = P.loops[0]
          P.frameAt(l.s + l.L / 2, cf)
          const k = ease(clamp((st.t - split) / (INTRO.world3 - split), 0, 1))
          const want = new Vector3(cf.p.x + cf.r.x * lerp(40, 95, k), cf.p.y - l.r + lerp(5, 30, k), cf.p.z + cf.r.z * lerp(40, 95, k))
          st.camPos.lerp(want, 1 - Math.exp(-dt * 3))
          st.camLook.lerp(look.set(cf.p.x, cf.p.y - l.r, cf.p.z), 1 - Math.exp(-dt * 3))
          camera.position.copy(st.camPos)
          camera.up.lerp(new Vector3(0, 1, 0), 1 - Math.exp(-dt * 4))
          camera.lookAt(st.camLook)
        }
        if (P.inLoop(s) && !st.looped) {
          st.looped = true
          ride.loopTheLoop()
        }
        setFov(76)
        if (st.t > INTRO.world3) shotHome()
        return true
      }
      case 'home': {
        // Swoop down behind the player in the park.
        const p = player.renderPosition
        const k = ease(clamp(st.t / INTRO.home, 0, 1))
        const want = new Vector3(p.x + 0, p.y + lerp(40, 4.5, k), p.z + lerp(40, 9, k))
        st.camPos.copy(st.t < dt * 1.5 ? want : st.camPos.lerp(want, 1 - Math.exp(-dt * 4)))
        st.camLook.set(p.x, p.y + 1.6, p.z - 4)
        camera.position.copy(st.camPos)
        camera.up.set(0, 1, 0)
        camera.lookAt(st.camLook)
        setFov(66)
        return true
      }
    }
    return false
  }

  return {
    start,
    update,
    skip: finish,
    active: () => st.on,
  }
}
void Group
