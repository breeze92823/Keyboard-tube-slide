// The other players in the room, drawn from the server roster (backend presence.ts): their Bloxity
// look, name tag, tube, pets and trail, on foot, training or riding the Slide Zone. Cosmetic only:
// nothing here collides or changes the game. Everything in the roster comes from another client,
// so ids are looked up in the local catalogs and the look is filtered before it loads anything.
import { CanvasTexture, Group, Matrix4, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import { COARSE_POINTER, LANE, NET, PETS } from './config.js'
import { makeFrame, pathFor, profile } from './slidePath.js'
import { WORLDS } from './config.js'
import { net } from './net.js'
import { chatBubble, getEquippedAvatar, getOutfitKey, getProportions, onChat, sdk } from './bloxity.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { followBones } from './avatar/loader.js'
import { buildLook } from './avatar/look.js'
import { createEmotePlayer } from './avatar/emotes.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createFollowers } from './follow.js'
import { trailDef, tubeDef } from './state.js'
import { label } from './propkit.js'
import { createPadRide } from './padRide.js'

// --- Looks ------------------------------------------------------------------------------
// This player's look as sent to the others ('' = the default character). Ids only, no URLs:
// every browser builds the asset URLs itself. Guests wear their Boxity look too.
export function myLook() {
  if (!sdk()) return ''
  const equipped = getEquippedAvatar()
  return equipped ? JSON.stringify({ equipped, proportions: getProportions(), outfitKey: getOutfitKey() }) : ''
}

// Another player's look: ids and the outfit key must be plain, so a forged look can't make this
// browser load anything from elsewhere.
function parseLook(json) {
  try {
    const look = JSON.parse(json)
    const equipped = Object.fromEntries(Object.entries(look.equipped ?? {}).filter(([, id]) => /^[\w-]{1,64}$/.test(String(id))))
    const outfitKey = /^[\w.-]{1,1000}$/.test(look.outfitKey) && !String(look.outfitKey).includes('..') ? look.outfitKey : ''
    return { equipped, proportions: look.proportions ?? null, outfitKey }
  } catch {
    return null
  }
}

// --- Profile picture ----------------------------------------------------------------------
const isBloxityUrl = (url) => {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && /(^|\.)bloxity\.io$/.test(u.hostname)
  } catch {
    return false
  }
}
// A round Bloxity profile picture over the name tag; nothing when it can't be loaded.
function pfpSprite(url, done) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const g = canvas.getContext('2d')
    g.beginPath()
    g.arc(64, 64, 60, 0, Math.PI * 2)
    g.save()
    g.clip()
    g.drawImage(img, 4, 4, 120, 120)
    g.restore()
    g.lineWidth = 7
    g.strokeStyle = '#ffffff'
    g.stroke()
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    const sprite = new Sprite(new SpriteMaterial({ map }))
    sprite.scale.setScalar(0.75)
    done(sprite)
  }
  img.src = url
}

// --- Riders -------------------------------------------------------------------------------
const SIT = LANE.keyHeight + 0.02 // as lane.js: feet above the surface, on the key tops
const frame = makeFrame()
const section = { x: 0, y: 0, nx: 0, ny: 1, phi: 0 }
const point = { x: 0, y: 0, z: 0 }
const xAxis = new Vector3()
const yAxis = new Vector3()
const zAxis = new Vector3()
const basis = new Matrix4()

// A rider is placed on the track itself (not between two world points, which would cut the bends):
// it keeps sliding at its speed between updates and eases onto what the server last said.
function ride(r, p, dt, now) {
  // Which world's slide (the roster's `world`, 0 = World 1); an unknown one falls back to World 1.
  const wi = Number.isInteger(p.world) && p.world >= 0 && p.world < WORLDS.length ? p.world : 0
  const { frameAt, surfacePoint } = pathFor(wi)
  if (wi !== r.rideWorld) {
    r.rideWorld = wi
    r.s = null
  }
  if (p.run !== r.runSample) {
    r.runSample = p.run
    r.at = now
  }
  const want = p.run + p.speed * Math.min(now - r.at, 0.3)
  if (r.s === null || Math.abs(want - r.s) > 20 + p.speed * 0.5) {
    r.s = want
    r.a = p.lane
    r.up = p.lift
  } else {
    const k = 1 - Math.exp(-dt * 8)
    r.s += p.speed * dt
    r.s += (want - r.s) * k
    r.a += (p.lane - r.a) * k
    r.up += (p.lift - r.up) * k
  }
  frameAt(r.s, frame)
  surfacePoint(r.s, r.a, SIT + r.up, point, frame)
  r.group.position.set(point.x, point.y, point.z)
  // Sat in the surface's frame: tilted down the slope and rolled up the walls.
  profile(r.a, section)
  const { r: right, u, t } = frame
  yAxis.set(right.x * section.nx + u.x * section.ny, right.y * section.nx + u.y * section.ny, right.z * section.nx + u.z * section.ny)
  zAxis.set(t.x, t.y, t.z)
  xAxis.crossVectors(yAxis, zAxis).normalize()
  zAxis.crossVectors(xAxis, yAxis)
  r.group.quaternion.setFromRotationMatrix(basis.makeBasis(xAxis, yAxis, zAxis))
  r.heading = Math.atan2(t.x, t.z)
}

// --- Players ------------------------------------------------------------------------------
// padAt: training.padAt, so a training player rides the slide of the pad they stand on.
export function createRemotePlayers(scene, padAt) {
  const players = new Map() // sessionId -> remote

  function setAvatar(r, avatar) {
    if (r.avatar) r.holder.remove(r.avatar)
    disposeAnimator(r.animator)
    r.avatar = avatar
    r.holder.add(avatar)
    r.animator = makeAnimator(avatar)
  }

  async function dress(r, json) {
    const mine = ++r.generation
    const built = await buildLook(json ? parseLook(json) : null)
    if (r.gone || mine !== r.generation) return built.dispose()
    setAvatar(r, built.root)
    r.worn?.dispose()
    r.worn = built
    r.emotes.setRoot(built.root)
    const id = r.emote.split('#')[0]
    if (id) r.emotes.play(id) // a look change mid-emote
  }

  function add(id, p) {
    const group = new Group()
    const holder = new Group()
    group.add(holder)
    group.position.set(p.x, p.y, p.z)
    scene.add(group)
    const r = { worn: null, emotes: createEmotePlayer(), emote: '', pfp: null, pfpUrl: '', boxId: '', bubble: null, s: null, a: 0, up: 0, runSample: -1, heading: 0, group, holder, avatar: null, animator: null, generation: 0, gone: false, look: null, gear: '', name: '', tag: null, tube: '', trail: '', pets: [], sample: '', sx: p.x, sy: p.y, sz: p.z, vx: 0, vy: 0, vz: 0, at: 0, base: group.position.clone(), ride: createPadRide(scene) }
    setAvatar(r, buildDefaultCharacter())
    r.emotes.setRoot(r.avatar)
    r.followers = createFollowers(scene, group, {
      tube: () => tubeDef(r.tube),
      trail: () => trailDef(r.trail),
      pets: () => r.pets,
    })
    players.set(id, r)
    return r
  }

  function removeTag(r) {
    if (!r.tag) return
    r.group.remove(r.tag)
    r.tag.material.map?.dispose()
    r.tag.material.dispose()
    r.tag = null
  }

  function removePfp(r) {
    if (!r.pfp) return
    r.group.remove(r.pfp)
    r.pfp.material.map.dispose()
    r.pfp.material.dispose()
    r.pfp = null
  }

  function remove(id) {
    const r = players.get(id)
    r.gone = true
    removeTag(r)
    removePfp(r)
    r.bubble?.remove()
    r.worn?.dispose()
    r.followers.dispose()
    r.ride.dispose()
    disposeAnimator(r.animator)
    scene.remove(r.group)
    players.delete(id)
  }

  // Name, look and gear, only when they change.
  function sync(r, p) {
    if (p.username !== r.name) {
      r.name = p.username
      removeTag(r)
      r.tag = label(p.username.slice(0, 18) || 'Player', 0.55, { colors: ['#ffffff'], outline: '#1b2559', outlineWidth: 12 })
      r.tag.position.y = 3
      r.group.add(r.tag)
    }
    r.boxId = p.boxId
    if (p.pfp !== r.pfpUrl) {
      r.pfpUrl = p.pfp
      removePfp(r)
      if (isBloxityUrl(p.pfp)) {
        const url = p.pfp
        pfpSprite(url, (sprite) => {
          if (r.gone || r.pfpUrl !== url) return
          removePfp(r)
          r.pfp = sprite
          sprite.position.y = 3.75
          r.group.add(sprite)
        })
      }
    }
    if (p.emote !== r.emote) {
      r.emote = p.emote
      r.emotes.play(p.emote.split('#')[0])
    }
    if (p.avatar !== r.look) {
      r.look = p.avatar
      dress(r, p.avatar).catch((err) => console.warn('[remote] avatar failed', err))
    }
    const gear = `${p.tube}|${p.trail}|${p.pets}`
    if (gear !== r.gear) {
      r.gear = gear
      r.tube = p.tube
      r.trail = p.trail
      r.pets = p.pets.split(',').filter((id) => Object.hasOwn(PETS, id)).map((id, i) => ({ uid: `${i}:${id}`, id }))
      r.followers.refresh()
    }
  }

  // Eases toward the newest pose, running a little ahead of it along its last velocity (poses
  // arrive ~10 times a second and a rider covers many metres between two).
  function move(r, p, dt, now) {
    const sample = `${p.x},${p.y},${p.z}`
    if (sample !== r.sample) {
      const gap = now - r.at
      const steady = r.sample && gap > 0.02 && gap < 0.5
      r.vx = steady ? (p.x - r.sx) / gap : 0
      r.vy = steady ? (p.y - r.sy) / gap : 0
      r.vz = steady ? (p.z - r.sz) / gap : 0
      r.sample = sample
      r.sx = p.x
      r.sy = p.y
      r.sz = p.z
      r.at = now
    }
    const age = now - r.at
    const lead = age < 0.3 ? age : 0
    const tx = p.x + r.vx * lead
    const ty = p.y + r.vy * lead
    const tz = p.z + r.vz * lead
    const pos = r.group.position
    // A respawn or teleport: jump there instead of gliding across the park.
    if (Math.hypot(tx - pos.x, ty - pos.y, tz - pos.z) > 15 + p.speed * 0.5) pos.set(tx, ty, tz)
    else {
      const k = 1 - Math.exp(-dt * 14)
      pos.x += (tx - pos.x) * k
      pos.y += (ty - pos.y) * k
      pos.z += (tz - pos.z) * k
    }
    const turn = Math.atan2(Math.sin(p.yaw - r.heading), Math.cos(p.yaw - r.heading))
    r.heading += turn * Math.min(1, dt * 12)
    r.group.rotation.set(0, r.heading, 0)
  }

  // Chat lines over the sender's head, matched by the Boxity id the server verified.
  onChat((message) => {
    if (message.isLocalPlayer) return
    for (const r of players.values()) {
      if (r.boxId !== message.userId) continue
      r.bubble = chatBubble(r.group, message, r.pfp ? 4.6 : 3.8)
      return
    }
  })

  return {
    count: () => players.size,
    // Everyone riding right now, near or not (the section bar).
    // The others riding world wi's slide (for its section bar).
    riders(wi = 0) {
      const list = []
      if (net.connected) {
        net.room?.state?.players?.forEach?.((p, id) => {
          if (p.mode === 2 && (p.world ?? 0) === wi && id !== net.room.sessionId) list.push({ id, s: p.run, name: p.username })
        })
      }
      return list
    },
    // viewer: the camera position; only players near it are drawn (fewer on touch devices).
    update(dt, t, viewer) {
      const roster = net.connected ? net.room?.state?.players : null
      const now = performance.now() / 1000
      const near = []
      roster?.forEach?.((p, id) => {
        if (id === net.room.sessionId) return
        const d = Math.hypot(p.x - viewer.x, p.y - viewer.y, p.z - viewer.z)
        if (d < (p.mode === 2 ? NET.rideDrawDistance : NET.drawDistance)) near.push({ id, p, d })
      })
      near.sort((a, b) => a.d - b.d)
      near.length = Math.min(near.length, COARSE_POINTER ? NET.drawMaxTouch : NET.drawMax)
      const keep = new Set(near.map((n) => n.id))
      for (const id of players.keys()) if (!keep.has(id)) remove(id)
      for (const { id, p } of near) {
        const r = players.get(id) ?? add(id, p)
        sync(r, p)
        const riding = p.mode === 2
        if (riding) {
          ride(r, p, dt, now)
          r.base.copy(r.group.position)
          r.ride.reset()
        } else {
          r.s = null
          r.group.position.copy(r.base) // the training ride only offsets the drawing
          move(r, p, dt, now)
          r.base.copy(r.group.position)
          r.ride.update(dt, p.mode === 1 ? padAt(p.x, p.z, p.y) : null, r.base)
        }
        const training = r.ride.weight > 0
        const sitting = riding || training || p.mode !== 0
        if (training) r.ride.apply(r.group, r.holder, r.heading)
        else {
          r.holder.rotation.x += ((riding ? -0.35 : 0) - r.holder.rotation.x) * Math.min(1, dt * 8)
          r.holder.position.y = 0
        }
        r.animator?.update(dt, { grounded: true, speed: sitting ? 0 : p.speed, verticalVelocity: 0, turn: 0, pose: training ? r.ride.pose : null, poseWeight: r.ride.weight })
        r.emotes.update(dt)
        followBones(r.avatar)
        r.followers.update(dt, t, { speed: p.speed, running: riding, training, heading: r.heading, home: r.base })
      }
    },
  }
}
