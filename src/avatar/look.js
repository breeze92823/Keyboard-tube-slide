// One Bloxity look -> a drawable character, for the local player and every other player alike.
// A look is { equipped, proportions, outfitKey }: ids only, so it can travel through the server.
// In order: the player's own uploaded character, the platform character kit, then dressing the
// base rig by hand. Never throws; the default character is the last resort.
import { Matrix4 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { MeshStandardMaterial, SRGBColorSpace, TextureLoader } from 'three'
import { MATERIAL_PBR, PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import { loadBaseCharacter } from './character.js'
import { applyProportions, attachEquippedAccessories, captureRest } from './loader.js'
import { ACCESSORY_SLOTS, accessoryUrls, isEquipped, itemUrls } from './cdn.js'
import {
  accessorySlots, accessoryUrlsFor, characterAccessoryMatrix, dressWithKit, getCharacterFor, skinTextureUrlFor,
} from '../bloxity.js'

const gltfLoader = new GLTFLoader()
const objLoader = new OBJLoader()
const textureLoader = new TextureLoader()
const characters = new Map() // glbUrl -> Promise<gltf>

// Returns { root, setProportions(p), dispose() }.
export async function buildLook(look) {
  const equipped = look?.equipped ?? null
  if (equipped && isEquipped(equipped.characterId)) {
    const own = await buildCustom(equipped).catch((err) => console.warn('[look] custom character failed', err))
    if (own) return own
  }
  const root = await loadBaseCharacter()
  const kit = await dressWithKit(root, look?.outfitKey)
  if (!kit && equipped) {
    await attachEquippedAccessories(root, equipped, { skinTextureUrl: skinTextureUrlFor(equipped), slots: accessorySlots(), getUrls: accessoryUrlsFor })
  }
  applyProportions(root, look?.proportions ?? null)
  return {
    root,
    setProportions: (p) => applyProportions(root, p),
    dispose() {
      try {
        kit?.dispose()
      } catch {
        // The rig is being thrown away anyway.
      }
    },
  }
}

// An uploaded character replaces player.glb: same bones, no skin / parts / proportions; accessories
// keep their player.glb placement, fitted by the SDK.
async function buildCustom(equipped) {
  const character = await getCharacterFor(equipped)
  if (!character?.glbUrl) return null
  let pending = characters.get(character.glbUrl)
  if (!pending) characters.set(character.glbUrl, (pending = gltfLoader.loadAsync(character.glbUrl)))
  const gltf = await pending
  const root = cloneSkeleton(gltf.scene)
  root.name = 'character'
  root.animations = gltf.animations || []
  root.nodes = {}
  root.traverse((o) => {
    if (o.name) root.nodes[o.name] = o
    if (o.isMesh) {
      o.castShadow = true
      o.frustumCulled = false
    }
  })
  root.scale.setScalar(PLAYER_DIMS.height / RIG_HEIGHT)
  await wearOnCharacter(root, character, equipped)
  return { root, setProportions() {}, dispose() {} }
}

// player.glb placement of each item in model space, and its local placement on the standard rig.
const HEAD = { bone: 'Neck1', model: [0, 5.6, 0] }
const ON_CHARACTER = [
  { field: 'hatId', type: 'hats', ...HEAD },
  { field: 'hairId', type: 'hats', ...HEAD },
  { field: 'maskId', type: 'hats', ...HEAD },
  { field: 'backId', type: 'back', bone: 'Spine2', model: [0, 4.2, 0] },
]

async function wearOnCharacter(root, character, equipped) {
  // Rest transforms of the STANDARD rig: hand and shoe items are placed from them.
  const standard = captureRest(await loadBaseCharacter())
  const anchorScale = (bone) => {
    const a = character.rig?.anchors?.[bone]
    const [x, y, z] = Array.isArray(a) ? a : [a ?? 1, a ?? 1, a ?? 1]
    return new Matrix4().makeScale(Number(x) || 1, Number(y) || 1, Number(z) || 1)
  }
  const put = async (urls, bone, local) => {
    const node = root.nodes[bone]
    if (!node || !urls?.mesh) return
    try {
      const object = await objLoader.loadAsync(urls.mesh)
      const map = await textureLoader.loadAsync(urls.texture).catch(() => null)
      if (map) map.colorSpace = SRGBColorSpace
      object.traverse((o) => o.isMesh && (o.material = new MeshStandardMaterial({ ...MATERIAL_PBR.PLAYER, map })))
      object.matrixAutoUpdate = false
      object.matrix.copy(local)
      node.add(object)
    } catch (err) {
      console.warn('[look] item failed on the custom character', urls.mesh, err)
    }
  }
  const jobs = []
  // A head or torso item: the SDK's fitted matrix, else the anchor scale over the standard local.
  const fitted = (urls, bone, model) => {
    const m = characterAccessoryMatrix(character, bone)
    const placement = new Matrix4().makeTranslation(...model)
    const local = m
      ? new Matrix4().fromArray(m).multiply(placement)
      : anchorScale(bone).multiply(new Matrix4().copy(standard[bone] ?? new Matrix4()).invert().multiply(placement))
    jobs.push(put(urls, bone, local))
  }
  for (const s of ON_CHARACTER) {
    const id = equipped[s.field]
    if (isEquipped(id)) fitted(accessoryUrlsFor(s.field, id) ?? itemUrls(s, id), s.bone, s.model)
  }
  for (const slot of accessorySlots() ?? ACCESSORY_SLOTS) {
    const id = equipped[slot.field]
    if (!isEquipped(id) || ON_CHARACTER.some((s) => s.field === slot.field)) continue
    const urls = accessoryUrlsFor(slot.field, id) ?? accessoryUrls(slot, id)
    if (!slot.mirrorBone) {
      fitted(urls, slot.bone, slot.origin)
      continue
    }
    ;[slot.bone, slot.mirrorBone].forEach((bone, i) => {
      if (!standard[bone]) return
      const local = anchorScale(bone).multiply(new Matrix4().copy(standard[bone]).invert())
      if (i === 1 && !slot.mirroredFile) local.multiply(new Matrix4().makeScale(-1, 1, 1))
      jobs.push(put(urls, bone, local.multiply(new Matrix4().makeTranslation(...slot.origin))))
    })
  }
  await Promise.all(jobs)
}
