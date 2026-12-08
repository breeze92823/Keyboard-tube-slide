// Boxity emotes on the standard rig (docs.bloxity.io > Emotes): the portal owns the picker and only
// sends the id; the clips come from the public catalogue, so new emotes work without a release.
// Values are degree deltas over the bind pose, euler XYZ right-multiplied onto the bind quaternion,
// smoothstep between keys. Runs after the animator each frame. An unknown id does nothing.
import { Euler, Quaternion } from 'three'
import { boxityEnv } from '../boxityEnv.js'
import { DEV_MODE } from '../config.js'

const DEG = Math.PI / 180
const BLEND = 0.1 // s to ease in
const BONES = ['Rig1', 'Spine1', 'Spine2', 'ArmR_Offset', 'ArmR1', 'ArmR2', 'ArmL_Offset', 'ArmL1', 'ArmL2', 'Neck_Offset', 'Neck1', 'LegR_Offset', 'LegR1', 'LegR2', 'LegL_Offset', 'LegL1', 'LegL2']

let catalogue = null
export function loadEmotes() {
  if (DEV_MODE) return Promise.resolve(new Map())
  catalogue ??= fetch(`${boxityEnv().apiUrl}/v1/avatar/emotes`)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((data) => new Map((data?.emotes ?? data ?? []).map((e) => [String(e.id), e])))
    .catch((err) => {
      console.warn('[emotes] catalogue unavailable', err)
      catalogue = null // try again on the next emote
      return new Map()
    })
  return catalogue
}

function sample(keys, t) {
  if (t <= keys[0][0]) return keys[0]
  const last = keys[keys.length - 1]
  if (t >= last[0]) return last
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t < a[0] || t > b[0]) continue
    let s = (t - a[0]) / (b[0] - a[0] || 1)
    s = s * s * (3 - 2 * s)
    return [t, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s]
  }
  return null
}

const q = new Quaternion()
const delta = new Quaternion()
const euler = new Euler()

// One per character. setRoot() must get the rig in its bind pose (before its first animation).
export function createEmotePlayer() {
  let bind = []
  let clip = null
  let time = 0
  let wanted = ''
  const stop = () => {
    wanted = ''
    // Bones the animator does not drive would otherwise keep the emote's last pose.
    if (clip) for (const b of bind) if (clip.tracks[b.name]) b.bone.quaternion.copy(b.rest)
    clip = null
  }
  return {
    setRoot(root) {
      bind = BONES.map((name) => ({ name, bone: root?.nodes?.[name] }))
        .filter((b) => b.bone)
        .map((b) => ({ ...b, rest: b.bone.quaternion.clone() }))
    },
    play(id) {
      stop()
      if (!id) return
      wanted = id
      loadEmotes().then((all) => {
        const next = all.get(id)?.clip
        if (wanted !== id || !next?.tracks || !(next.len > 0)) return
        clip = next
        time = 0
      })
    },
    stop,
    playing: () => !!wanted,
    update(dt) {
      if (!clip) return
      time += dt
      if (!clip.loop && time >= clip.len) return stop()
      const t = clip.loop ? time % clip.len : time
      const weight = Math.min(1, time / BLEND)
      for (const b of bind) {
        const keys = clip.tracks[b.name]
        const v = keys?.length ? sample(keys, t) : null
        if (!v) continue
        q.copy(b.rest).multiply(delta.setFromEuler(euler.set(v[1] * DEG, v[2] * DEG, v[3] * DEG, 'XYZ')))
        // Bones the animator doesn't pose each frame start from bind, so the blend never compounds.
        if (weight >= 1) b.bone.quaternion.copy(q)
        else b.bone.quaternion.slerp(q, weight)
      }
    },
  }
}
