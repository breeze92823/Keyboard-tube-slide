import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderTarget, SRGBColorSpace, Box3, Vector3 } from 'three'
import { buildEgg, buildPet, buildTube } from './models.js'
import { CRATE_TUBES, TUBES } from './config.js'

// Portrait images of pets, eggs and tubes for the UI, rendered once with the game's
// own renderer into a small render target and copied to data URLs (cached).
// Silhouettes (pets not discovered yet) are the same image painted black.
const SIZE = 160
let renderer = null
let target = null
const scene = new Scene()
const cam = new PerspectiveCamera(30, 1, 0.1, 50)
scene.add(new AmbientLight('#ffffff', 1.6))
const key = new DirectionalLight('#ffffff', 2.4)
key.position.set(2, 4, 5)
scene.add(key)
const cache = new Map()

export function installThumbs(r) {
  renderer = r
}

function render(obj) {
  if (!renderer) return ''
  if (!target) {
    target = new WebGLRenderTarget(SIZE, SIZE)
    target.texture.colorSpace = SRGBColorSpace
  }
  scene.add(obj)
  const box = new Box3().setFromObject(obj)
  const size = box.getSize(new Vector3())
  const centre = box.getCenter(new Vector3())
  const r = Math.max(size.x, size.y, size.z) * 0.62
  const dist = r / Math.tan((cam.fov * Math.PI) / 360)
  cam.position.set(centre.x + dist * 0.35, centre.y + dist * 0.22, centre.z + dist)
  cam.lookAt(centre)
  const prevTarget = renderer.getRenderTarget()
  const prevTone = renderer.toneMapping
  renderer.setRenderTarget(target)
  renderer.setClearColor(0x000000, 0)
  renderer.clear()
  renderer.render(scene, cam)
  const px = new Uint8Array(SIZE * SIZE * 4)
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, px)
  renderer.setRenderTarget(prevTarget)
  renderer.toneMapping = prevTone
  scene.remove(obj)
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(SIZE, SIZE)
  // Flip rows (GL origin is bottom-left) and lift linear -> sRGB-ish.
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const s = ((SIZE - 1 - y) * SIZE + x) * 4
      const d = (y * SIZE + x) * 4
      img.data[d] = px[s]
      img.data[d + 1] = px[s + 1]
      img.data[d + 2] = px[s + 2]
      img.data[d + 3] = px[s + 3]
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function toUrl(c) {
  return c ? c.toDataURL('image/png') : ''
}

function silhouette(c) {
  const ctx = c.getContext('2d')
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = '#0d0d16'
  ctx.fillRect(0, 0, SIZE, SIZE)
}

export function petThumb(id, dark = false) {
  const k = `pet|${id}|${dark}`
  if (cache.has(k)) return cache.get(k)
  const c = render(buildPet(id))
  if (!c) return ''
  if (dark) silhouette(c)
  const url = toUrl(c)
  cache.set(k, url)
  return url
}

export function eggThumb(color) {
  const k = `egg|${color}`
  if (cache.has(k)) return cache.get(k)
  const url = toUrl(render(buildEgg(color)))
  cache.set(k, url)
  return url
}

// The black tube every trail card shows (the trail's swoosh is drawn behind it in CSS).
const TRAIL_TUBE = { id: 'trailTube', kind: 'ring', colors: ['#1d1f26', '#3a3d48'], shine: true }
// Any tube: shop (TUBES), crate (CRATE_TUBES) or 'trailTube'. `dark` = a black silhouette.
export function tubeThumb(id, dark = false) {
  const k = `tube|${id}|${dark}`
  if (cache.has(k)) return cache.get(k)
  const def = id === 'trailTube' ? TRAIL_TUBE : TUBES.find((x) => x.id === id) ?? CRATE_TUBES.find((x) => x.id === id) ?? TUBES[0]
  const t = buildTube(def)
  t.rotation.x = 0.5
  const c = render(t)
  if (!c) return ''
  if (dark) silhouette(c)
  const url = toUrl(c)
  cache.set(k, url)
  return url
}
