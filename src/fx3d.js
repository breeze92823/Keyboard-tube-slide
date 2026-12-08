import { AdditiveBlending, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, NormalBlending, Points, ShaderMaterial, SRGBColorSpace } from 'three'
import { paintSoftDot, paintSparkle } from './textures.js'

// One-shot 3D particle bursts (sparkles on a purchase, splashes, confetti, egg
// shards). A fixed pool in two Points objects (glowing additive + solid confetti);
// the CPU integrates the live ones each frame. No allocation per burst.
const MAX = 700
function makePool(sprite, additive) {
  const pos = new Float32Array(MAX * 3)
  const col = new Float32Array(MAX * 3)
  const size = new Float32Array(MAX)
  const alpha = new Float32Array(MAX)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(col, 3))
  geo.setAttribute('size', new Float32BufferAttribute(size, 1))
  geo.setAttribute('alpha', new Float32BufferAttribute(alpha, 1))
  const tex = new CanvasTexture(sprite)
  tex.colorSpace = SRGBColorSpace
  const mat = new ShaderMaterial({
    uniforms: { map: { value: tex }, uScale: { value: 800 }, uBoost: { value: additive ? 2.2 : 1 } },
    vertexShader: `
      attribute float size; attribute float alpha; attribute vec3 color;
      varying vec3 vColor; varying float vAlpha; uniform float uScale;
      void main() {
        vColor = color; vAlpha = alpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * projectionMatrix[1][1] * 0.5 * uScale / max(-mv.z, 0.1);
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float uBoost; varying vec3 vColor; varying float vAlpha;
      void main() {
        vec4 t = texture2D(map, gl_PointCoord);
        if (t.a * vAlpha < 0.01) discard;
        gl_FragColor = vec4(vColor * t.rgb * uBoost, t.a * vAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  })
  const points = new Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 3
  const p = { points, geo, pos, col, size, alpha, vel: new Float32Array(MAX * 3), life: new Float32Array(MAX), max: new Float32Array(MAX), base: new Float32Array(MAX), grav: new Float32Array(MAX), drag: new Float32Array(MAX), next: 0, live: 0 }
  return p
}

function paintSquare() {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(6, 9, 20, 14)
  return c
}

let glow = null
let confetti = null
const tmp = new Color()
export function installFx(scene) {
  glow = makePool(paintSparkle(64), true)
  confetti = makePool(paintSquare(), false)
  scene.add(glow.points, confetti.points)
  void paintSoftDot
}

const rnd = (a, b) => a + Math.random() * (b - a)
// opts: { n, colors[], speed [lo, hi], up (extra upward), gravity, life [lo, hi], size [lo, hi],
//         spread (spawn radius), drag, kind: 'glow' | 'confetti', dir: [x,y,z] bias }
export function burst3d(x, y, z, o = {}) {
  const pool = o.kind === 'confetti' ? confetti : glow
  if (!pool) return
  const n = o.n ?? 20
  const colors = o.colors ?? ['#ffffff']
  const [s0, s1] = o.speed ?? [2, 6]
  const [l0, l1] = o.life ?? [0.5, 1]
  const [z0, z1] = o.size ?? [0.3, 0.6]
  const spread = o.spread ?? 0.2
  const dir = o.dir ?? [0, 0, 0]
  for (let k = 0; k < n; k++) {
    const i = pool.next
    pool.next = (pool.next + 1) % MAX
    const a = Math.random() * Math.PI * 2
    const u = Math.random() * 2 - 1
    const r = Math.sqrt(1 - u * u)
    const sp = rnd(s0, s1)
    pool.pos[i * 3] = x + rnd(-spread, spread)
    pool.pos[i * 3 + 1] = y + rnd(-spread, spread)
    pool.pos[i * 3 + 2] = z + rnd(-spread, spread)
    pool.vel[i * 3] = Math.cos(a) * r * sp + dir[0]
    pool.vel[i * 3 + 1] = Math.abs(u) * sp * 0.8 + (o.up ?? 2) + dir[1]
    pool.vel[i * 3 + 2] = Math.sin(a) * r * sp + dir[2]
    tmp.set(colors[k % colors.length])
    pool.col[i * 3] = tmp.r
    pool.col[i * 3 + 1] = tmp.g
    pool.col[i * 3 + 2] = tmp.b
    pool.max[i] = pool.life[i] = rnd(l0, l1)
    pool.base[i] = rnd(z0, z1)
    pool.grav[i] = o.gravity ?? 9
    pool.drag[i] = o.drag ?? 0.6
  }
}

function step(pool, dt) {
  let live = 0
  for (let i = 0; i < MAX; i++) {
    if (pool.life[i] <= 0) {
      if (pool.alpha[i] !== 0) pool.alpha[i] = 0
      continue
    }
    live++
    pool.life[i] -= dt
    const k = Math.max(0, pool.life[i] / pool.max[i])
    const d = Math.exp(-pool.drag[i] * dt)
    pool.vel[i * 3] *= d
    pool.vel[i * 3 + 2] *= d
    pool.vel[i * 3 + 1] -= pool.grav[i] * dt
    pool.pos[i * 3] += pool.vel[i * 3] * dt
    pool.pos[i * 3 + 1] += pool.vel[i * 3 + 1] * dt
    pool.pos[i * 3 + 2] += pool.vel[i * 3 + 2] * dt
    pool.alpha[i] = Math.min(1, k * 2.5)
    pool.size[i] = pool.base[i] * (0.4 + 0.6 * Math.min(1, (1 - k) * 6)) * (0.6 + 0.4 * k)
  }
  if (live || pool.live) {
    pool.geo.attributes.position.needsUpdate = true
    pool.geo.attributes.color.needsUpdate = true
    pool.geo.attributes.size.needsUpdate = true
    pool.geo.attributes.alpha.needsUpdate = true
  }
  pool.live = live
}

export function updateFx(dt, viewportHeight) {
  if (!glow) return
  glow.points.material.uniforms.uScale.value = viewportHeight
  confetti.points.material.uniforms.uScale.value = viewportHeight
  step(glow, dt)
  step(confetti, dt)
}

export const RAINBOW = ['#ff3b3b', '#ff9a1f', '#ffe14a', '#3ee04a', '#29b6ff', '#7a3cff', '#ff4fd8']
