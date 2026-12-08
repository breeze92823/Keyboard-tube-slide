// The other players in the room, drawn from the server roster (backend presence.ts): their Bloxity
// look, name tag, tube, pets and trail, on foot, training or riding the Slide Zone. Cosmetic only:
// nothing here collides or changes the game. Everything in the roster comes from another client,
// so ids are looked up in the local catalogs and the look is filtered before it loads anything.
import { Group } from 'three'
import { COARSE_POINTER, NET, PETS } from './config.js'
import { net } from './net.js'
import { authState, getEquippedAvatar, getProportions, getSkinTextureUrl } from './bloxity.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { createFollowers } from './follow.js'
import { trailDef, tubeDef } from './state.js'
import { label } from './propkit.js'

// --- Looks ------------------------------------------------------------------------------
// This player's look as sent to the others ('' = the default character).
export function myLook() {
  if (!authState.user) return ''
  const equipped = getEquippedAvatar()
  return equipped ? JSON.stringify({ equipped, proportions: getProportions(), skin: getSkinTextureUrl() }) : ''
}

const isBloxityUrl = (url) => {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && /(^|\.)bloxity\.io$/.test(u.hostname)
  } catch {
    return false
  }
}
// Another player's look: item ids must be plain ids and the skin a Bloxity URL, so a forged look
// can't make this browser load anything from elsewhere.
function parseLook(json) {
  try {
    const look = JSON.parse(json)
    const equipped = Object.fromEntries(Object.entries(look.equipped ?? {}).filter(([, id]) => /^[\w-]{1,64}$/.test(String(id))))
    return { equipped, proportions: look.proportions ?? null, skin: isBloxityUrl(look.skin) ? look.skin : null }
  } catch {
    return null
  }
}

// --- Players ------------------------------------------------------------------------------
export function createRemotePlayers(scene) {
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
    const look = json ? parseLook(json) : null
    const body = await loadBaseCharacter()
    if (look) await attachEquippedAccessories(body, look.equipped, { skinTextureUrl: look.skin })
    if (r.gone || mine !== r.generation) return
    applyProportions(body, look?.proportions ?? null)
    setAvatar(r, body)
  }

  function add(id, p) {
    const group = new Group()
    const holder = new Group()
    group.add(holder)
    group.position.set(p.x, p.y, p.z)
    scene.add(group)
    const r = { group, holder, avatar: null, animator: null, generation: 0, gone: false, look: null, gear: '', name: '', tag: null, tube: '', trail: '', pets: [], sample: '', sx: p.x, sy: p.y, sz: p.z, vx: 0, vy: 0, vz: 0, at: 0 }
    setAvatar(r, buildDefaultCharacter())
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

  function remove(id) {
    const r = players.get(id)
    r.gone = true
    removeTag(r)
    r.followers.dispose()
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
    const turn = Math.atan2(Math.sin(p.yaw - r.group.rotation.y), Math.cos(p.yaw - r.group.rotation.y))
    r.group.rotation.y += turn * Math.min(1, dt * 12)
  }

  return {
    count: () => players.size,
    // viewer: the camera position; only players near it are drawn (fewer on touch devices).
    update(dt, t, viewer) {
      const roster = net.connected ? net.room?.state?.players : null
      const now = performance.now() / 1000
      const near = []
      roster?.forEach?.((p, id) => {
        if (id === net.room.sessionId) return
        const d = Math.hypot(p.x - viewer.x, p.y - viewer.y, p.z - viewer.z)
        if (d < NET.drawDistance) near.push({ id, p, d })
      })
      near.sort((a, b) => a.d - b.d)
      near.length = Math.min(near.length, COARSE_POINTER ? NET.drawMaxTouch : NET.drawMax)
      const keep = new Set(near.map((n) => n.id))
      for (const id of players.keys()) if (!keep.has(id)) remove(id)
      for (const { id, p } of near) {
        const r = players.get(id) ?? add(id, p)
        sync(r, p)
        move(r, p, dt, now)
        const riding = p.mode === 2
        const sitting = p.mode !== 0
        r.holder.rotation.x += ((riding ? -0.35 : 0) - r.holder.rotation.x) * Math.min(1, dt * 8)
        r.animator?.update(dt, { grounded: true, speed: sitting ? 0 : p.speed, verticalVelocity: 0, turn: 0 })
        r.followers.update(dt, t, { speed: p.speed, running: riding, training: p.mode === 1 })
      }
    },
  }
}
