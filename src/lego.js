import { BoxGeometry, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, CanvasTexture, Vector2 } from 'three'
import { heightToNormal } from './textures.js'

// The toy-brick look shared by the whole hub: one greyscale studded-plate texture
// (with a soft checker between neighbouring plates) plus its normal map, tinted per
// material. Boxes get world-scaled UVs, so studs are the same size on every face.
// One texture set for everything keeps memory and texture binds low on phones.
export const STUD_TILE = 8 // m covered by one texture repeat (2 x 2 plates)

let maps = null
function paintStudMaps() {
  const size = 512
  const plate = size / 2
  const studs = 9 // per plate side
  const cell = plate / studs
  const heights = new Float32Array(size * size)
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const r = cell * 0.28
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const px = x % plate
      const py = y % plate
      const checker = (Math.floor(x / plate) + Math.floor(y / plate)) % 2 === 0
      const edge = Math.min(px, py, plate - 1 - px, plate - 1 - py)
      const cx = (px % cell) - cell / 2
      const cy = (py % cell) - cell / 2
      const d = Math.hypot(cx, cy)
      let h = 0.3
      let shade = checker ? 1 : 0.84
      if (edge < 2) {
        h = 0.05
        shade *= 0.62
      } else if (edge < 5) {
        h = 0.2
        shade *= 0.9
      }
      if (d < r && edge >= 5) {
        // Stud: flat top, bright rim on the upper-left, darker lower-right.
        h = 0.95
        const k = 1 - d / r
        shade *= 1.02 + (k < 0.2 ? (-cx - cy) / (r * 2) * 0.25 : 0.04)
      } else if (d < r + 3 && edge >= 5) {
        shade *= 0.82 + (d - r) * 0.04 // contact shadow round the stud
      }
      heights[i] = h
      const v = Math.max(0, Math.min(255, 255 * shade))
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
      img.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const color = new CanvasTexture(c)
  color.colorSpace = SRGBColorSpace
  const normal = new CanvasTexture(heightToNormal(heights, size, 3.2))
  for (const t of [color, normal]) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(1 / STUD_TILE, 1 / STUD_TILE)
    t.anisotropy = 8
  }
  return { color, normal }
}

export function studMaps() {
  if (!maps) maps = paintStudMaps()
  return maps
}

const cache = new Map()
// A studded material tinted `color` (cached by colour + options).
export function legoMat(color, { roughness = 0.55, emissive = null, emissiveIntensity = 1, plain = false } = {}) {
  const key = `${color}|${roughness}|${emissive}|${emissiveIntensity}|${plain}`
  let m = cache.get(key)
  if (m) return m
  const { color: map, normal } = studMaps()
  m = new MeshStandardMaterial({
    color,
    map: plain ? null : map,
    normalMap: plain ? null : normal,
    normalScale: new Vector2(0.9, 0.9),
    roughness,
    metalness: 0,
  })
  if (emissive) {
    m.emissive.set(emissive)
    m.emissiveIntensity = emissiveIntensity
  }
  cache.set(key, m)
  return m
}

// Box whose UVs are in metres on every face (texture repeat 1/STUD_TILE does the rest).
// Faces: +x, -x, +y, -y, +z, -z, four vertices each.
export function legoBox(w, h, d) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  const dims = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ]
  for (let f = 0; f < 6; f++) {
    const [su, sv] = dims[f]
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
    }
  }
  return g
}
