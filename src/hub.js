import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { AREAS, BOARDS, ECON, HUB } from './config.js'
import { legoBox, legoMat, studMaps, STUD_TILE } from './lego.js'
import { dynLabel, label, put, solidBox, solidPole } from './propkit.js'
import { RAPIER, addFixed } from './physics.js'
import { mulberry32, paintLaneWater, toTexture } from './textures.js'
import { makeClouds } from './world.js'
import { createEmitter } from './particles.js'
import { clock, short } from './format.js'
import { S, on } from './state.js'
import { register } from './interact.js'

// The hub: a walled toy-brick park. The floor is one merged mesh of studded 4 m
// plates (grass checker, raised lavender paths, a sand plaza for the eggs), brick
// walls topped by a grass terrace with voxel trees and mushrooms, clouds and gulls
// overhead, the leaderboards, a pond with the feedback mailbox, and the World 1
// portal. The interactive set pieces (training, tubes, eggs, lane) live in their
// own modules and are placed with AREAS from config.
const C = HUB.colors
const PATH_TOP = 0.16

// Raised regions: [x0, x1, z0, z1, kind].
const RAISED = [
  [-8, 8, -36, 48, 'path'],
  [-64, 64, -4, 8, 'path'],
  [12, 64, -36, -12, 'path'],
  [-64, -12, -36, -8, 'path'],
  [AREAS.eggs.plaza.x0, AREAS.eggs.plaza.x1, AREAS.eggs.plaza.z0 + 4, AREAS.eggs.plaza.z1, 'sand'],
  [10, 64, 36, 48, 'path'],
]
function regionAt(x, z) {
  let kind = 'grass'
  for (const [x0, x1, z0, z1, k] of RAISED) if (x >= x0 && x < x1 && z >= z0 && z < z1) kind = k
  return kind
}

// --- Floor: merged studded plates with world-space UVs + vertex colours -------------------
function buildFloor(root) {
  const P = HUB.plate
  const geos = []
  const grass = new Color(C.grassA)
  const tints = { grass, path: new Color(C.path), sand: new Color(C.sand) }
  const tmp = new Color()
  for (let x = HUB.minX; x < HUB.maxX; x += P) {
    for (let z = HUB.minZ; z < HUB.maxZ; z += P) {
      const kind = regionAt(x + P / 2, z + P / 2)
      const top = kind === 'grass' ? 0 : PATH_TOP
      const h = 1 + top
      const g = new BoxGeometry(P - 0.06, h, P - 0.06)
      g.translate(x + P / 2, top - h / 2, z + P / 2)
      // World UVs: top = (x, z), sides = (x or z, y).
      const pos = g.attributes.position
      const nrm = g.attributes.normal
      const uv = g.attributes.uv
      const col = []
      for (let i = 0; i < pos.count; i++) {
        const nx = nrm.getX(i)
        const ny = nrm.getY(i)
        const px = pos.getX(i)
        const py = pos.getY(i)
        const pz = pos.getZ(i)
        if (Math.abs(ny) > 0.5) uv.setXY(i, px, -pz)
        else if (Math.abs(nx) > 0.5) uv.setXY(i, pz, py)
        else uv.setXY(i, px, py)
        tmp.copy(tints[kind])
        if (Math.abs(ny) < 0.5) tmp.multiplyScalar(kind === 'path' ? 0.55 : 0.7) // darker plate sides
        col.push(tmp.r, tmp.g, tmp.b)
      }
      g.setAttribute('color', new Float32BufferAttribute(col, 3))
      geos.push(g)
    }
  }
  const { color, normal } = studMaps()
  const mat = new MeshStandardMaterial({ map: color, normalMap: normal, normalScale: new Vector2(0.9, 0.9), vertexColors: true, roughness: 0.55 })
  const floor = new Mesh(mergeGeometries(geos), mat)
  for (const g of geos) g.dispose()
  floor.receiveShadow = true
  root.add(floor)

  // Colliders: the grass slab + one box per raised region.
  const cx = (HUB.minX + HUB.maxX) / 2
  const cz = (HUB.minZ + HUB.maxZ) / 2
  solidBox((HUB.maxX - HUB.minX) / 2, 0.5, (HUB.maxZ - HUB.minZ) / 2, cx, -0.5, cz)
  for (const [x0, x1, z0, z1] of RAISED) solidBox((x1 - x0) / 2, PATH_TOP / 2, (z1 - z0) / 2, (x0 + x1) / 2, PATH_TOP / 2, (z0 + z1) / 2)
}

// --- Walls + terrace ---------------------------------------------------------------------
// The hub sits in a pit: brick walls rise to a wide grass terrace all round.
function terraceBox(root, x0, x1, z0, z1) {
  const H = HUB.wallHeight
  const w = x1 - x0
  const d = z1 - z0
  const brick = legoMat(C.brick)
  const grass = legoMat(C.grassA)
  const g = legoBox(w, H, d)
  const m = new Mesh(g, [brick, brick, grass, brick, brick, brick])
  m.position.set((x0 + x1) / 2, H / 2, (z0 + z1) / 2)
  m.receiveShadow = true
  m.castShadow = w < 200 && d < 200
  root.add(m)
  solidBox(w / 2, H / 2, d / 2, m.position.x, m.position.y, m.position.z)
}
// A green lip along the top edge of a wall, overhanging into the hub.
function lip(root, x0, x1, z0, z1) {
  const g = legoBox(x1 - x0, 0.7, z1 - z0)
  const m = new Mesh(g, legoMat(C.grassB))
  m.position.set((x0 + x1) / 2, HUB.wallHeight + 0.1, (z0 + z1) / 2)
  m.castShadow = true
  m.receiveShadow = true
  root.add(m)
  // A darker dirt band under it.
  const band = new Mesh(legoBox(x1 - x0, 0.5, z1 - z0), legoMat(C.dirt))
  band.position.set(m.position.x, HUB.wallHeight - 0.5, m.position.z)
  root.add(band)
}
function buildWalls(root) {
  const { minX, maxX, minZ, maxZ, terrace: T, laneHalf: L } = HUB
  const north = minZ - HUB.cut // the terrace walls run beside the slide, then the land drops away
  terraceBox(root, minX - T, -L, north, minZ) // north-west
  terraceBox(root, L, maxX + T, north, minZ) // north-east
  terraceBox(root, minX - T, maxX + T, maxZ, maxZ + T) // south
  terraceBox(root, minX - T, minX, minZ, maxZ) // west
  terraceBox(root, maxX, maxX + T, minZ, maxZ) // east
  lip(root, minX - 0.4, -L, minZ - 0.6, minZ + 0.4)
  lip(root, L, maxX + 0.4, minZ - 0.6, minZ + 0.4)
  lip(root, minX - 0.4, maxX + 0.4, maxZ - 0.4, maxZ + 0.6)
  lip(root, minX - 0.4, minX + 0.4, minZ, maxZ)
  lip(root, maxX - 0.4, maxX + 0.4, minZ, maxZ)
  // Invisible caps so nobody jumps onto the terrace.
  solidBox((maxX - minX) / 2, 4, 0.5, 0, HUB.wallHeight + 4, maxZ)
}

// --- Trees, mushrooms --------------------------------------------------------------------
function leafMaterial() {
  const { color, normal } = studMaps()
  const map = color.clone()
  const nmap = normal.clone()
  map.repeat.set(0.5, 0.5)
  nmap.repeat.set(0.5, 0.5)
  map.needsUpdate = nmap.needsUpdate = true
  return new MeshStandardMaterial({ map, normalMap: nmap, roughness: 0.6, color: '#ffffff' })
}
function buildTrees(root, spots, solid) {
  const rand = mulberry32(31)
  const box = legoBox(1, 1, 1)
  const trunks = new InstancedMesh(box, legoMat(C.trunk), spots.length)
  const leaves = new InstancedMesh(box, leafMaterial(), spots.length * 3)
  const m = new Matrix4()
  const o = new Object3D()
  const col = new Color()
  spots.forEach(([x, y, z, s], i) => {
    o.position.set(x, y + 2.4 * s, z)
    o.rotation.set(0, 0, 0)
    o.scale.set(1.3 * s, 4.8 * s, 1.3 * s)
    o.updateMatrix()
    trunks.setMatrixAt(i, o.matrix)
    const tiers = [
      [5.6, 3.2, 5.6, 5.4],
      [4, 2.4, 4, 8.1],
      [2.4, 1.6, 2.4, 10],
    ]
    tiers.forEach(([w, h, d, ty], k) => {
      o.position.set(x, y + ty * s, z)
      o.rotation.y = rand() * 0.3
      o.scale.set(w * s, h * s, d * s)
      o.updateMatrix()
      leaves.setMatrixAt(i * 3 + k, o.matrix)
      col.set(C.leaf[Math.floor(rand() * C.leaf.length)])
      leaves.setColorAt(i * 3 + k, col)
    })
    if (solid) solidPole(0.8 * s, 6 * s, x, z)
  })
  trunks.castShadow = leaves.castShadow = true
  trunks.receiveShadow = leaves.receiveShadow = true
  root.add(trunks, leaves)
  void m
}
function buildMushrooms(root, spots) {
  const capTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#ff2f3a'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#ffffff'
    for (const [x, y, r] of [[30, 30, 12], [90, 20, 9], [64, 70, 14], [20, 95, 10], [105, 90, 11]]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  })()
  const caps = new InstancedMesh(new SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ map: capTex, roughness: 0.45 }), spots.length)
  const stems = new InstancedMesh(new CylinderGeometry(0.4, 0.5, 1, 10), new MeshStandardMaterial({ color: '#fff4e4', roughness: 0.7 }), spots.length)
  const o = new Object3D()
  spots.forEach(([x, z, s], i) => {
    o.position.set(x, HUB.wallHeight + 0.45 + 0.5 * s, z)
    o.scale.set(s, s, s)
    o.updateMatrix()
    stems.setMatrixAt(i, o.matrix)
    o.position.y = HUB.wallHeight + 0.45 + 0.95 * s
    o.scale.set(0.95 * s, 0.7 * s, 0.95 * s)
    o.updateMatrix()
    caps.setMatrixAt(i, o.matrix)
  })
  caps.castShadow = stems.castShadow = true
  root.add(caps, stems)
}

// --- Gulls --------------------------------------------------------------------------------
function buildGulls(root) {
  const birds = []
  const white = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 })
  const grey = new MeshStandardMaterial({ color: '#8c97a8', roughness: 0.7 })
  const beak = new MeshStandardMaterial({ color: '#ffb21c' })
  for (let i = 0; i < 6; i++) {
    const b = new Group()
    const body = new Mesh(new SphereGeometry(0.5, 10, 8), white)
    body.scale.set(0.7, 0.6, 1.6)
    b.add(body)
    const head = new Mesh(new SphereGeometry(0.32, 10, 8), white)
    head.position.set(0, 0.2, -0.85)
    b.add(head)
    const bk = new Mesh(new BoxGeometry(0.12, 0.1, 0.4), beak)
    bk.position.set(0, 0.15, -1.2)
    b.add(bk)
    const wings = []
    for (const s of [-1, 1]) {
      const pivot = new Group()
      pivot.position.set(s * 0.3, 0.1, 0)
      const w = new Mesh(new BoxGeometry(2.2, 0.06, 0.8), white)
      w.position.x = s * 1.1
      const tip = new Mesh(new BoxGeometry(0.7, 0.07, 0.6), grey)
      tip.position.x = s * 2.4
      pivot.add(w, tip)
      pivot.userData.s = s
      b.add(pivot)
      wings.push(pivot)
    }
    b.userData = { wings, r: 40 + i * 14, h: 34 + (i % 3) * 8, speed: 0.12 + (i % 4) * 0.03, phase: i * 1.7, cx: (i % 2 ? -20 : 20), cz: i * 6 - 10 }
    b.scale.setScalar(1.4)
    root.add(b)
    birds.push(b)
  }
  return (t) => {
    for (const b of birds) {
      const u = b.userData
      const a = u.phase + t * u.speed
      b.position.set(u.cx + Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.phase) * 2, u.cz + Math.sin(a) * u.r)
      b.rotation.y = -a + Math.PI // tangent to the circle
      b.rotation.z = 0.25
      const flap = Math.sin(t * 6 + u.phase) * 0.5
      for (const w of u.wings) w.rotation.z = w.userData.s * flap
    }
  }
}

// --- Leaderboards ------------------------------------------------------------------------------
const RIVALS = ['SlideKing', 'TubeMaster', 'Splashy', 'WaveRider', 'NoodleNinja', 'FloatyBoi', 'AquaAce', 'DuckDuke', 'Rapids', 'PoolPro', 'Bubbles', 'Sk8rTube']
function boardCanvas(title, rows) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 640
  const ctx = c.getContext('2d')
  // Light blue studded background.
  ctx.fillStyle = '#cfe6ff'
  ctx.fillRect(0, 0, 512, 640)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  for (let y = 12; y < 640; y += 26) for (let x = 12; x < 512; x += 26) {
    ctx.beginPath()
    ctx.arc(x, y, 7, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.font = '700 40px Fredoka, Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.lineWidth = 8
  ctx.strokeStyle = '#1b2a6b'
  ctx.fillStyle = '#ffffff'
  ctx.strokeText(title, 256, 50)
  ctx.fillText(title, 256, 50)
  const rowH = (640 - 90) / Math.max(rows.length, BOARDS.rows)
  rows.forEach((r, i) => {
    const y = 90 + i * rowH
    ctx.fillStyle = r.me ? 'rgba(255,215,60,0.85)' : i % 2 ? 'rgba(255,255,255,0.65)' : 'rgba(225,238,255,0.8)'
    ctx.fillRect(14, y + 4, 484, rowH - 8)
    ctx.textAlign = 'left'
    ctx.font = '700 30px Fredoka, Arial, sans-serif'
    ctx.fillStyle = i === 0 ? '#e8a800' : i === 1 ? '#8a98b0' : i === 2 ? '#c06a2a' : '#2c3a66'
    ctx.fillText(`#${i + 1}`, 24, y + rowH / 2 + 10)
    // Avatar dot.
    ctx.fillStyle = ['#ff7a59', '#59b4ff', '#ffd23f', '#7ee07e', '#c58cff'][i % 5]
    ctx.beginPath()
    ctx.arc(108, y + rowH / 2, rowH * 0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#20305e'
    ctx.font = '600 26px Fredoka, Arial, sans-serif'
    ctx.fillText(r.name.slice(0, 13), 132, y + rowH / 2 + 9)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#1aa33a'
    ctx.font = '700 28px Fredoka, Arial, sans-serif'
    ctx.fillText(r.value, 490, y + rowH / 2 + 10)
  })
  return c
}

function buildBoards(root) {
  const defs = [
    { title: 'TOP SLIDE', colors: ['#ffffff', '#2fa8ff'], key: 'slide', fmt: short, base: 4.2e6 },
    { title: 'TOP WINS', colors: ['#ffe21c'], key: 'totalWins', fmt: short, base: 9.5e4 },
    { title: 'TOP REBIRTHS', colors: ['#ff4fd8'], key: 'rebirths', fmt: (v) => String(Math.floor(v)), base: 140 },
    { title: 'TOP PLAYTIME', colors: ['#ffe21c'], key: 'playtime', fmt: (v) => clock(v), base: 3.6e5 },
  ]
  const boards = []
  const frame = legoMat('#1d2a78')
  defs.forEach((d, i) => {
    const x = AREAS.boards.x0 + i * AREAS.boards.spacing
    const z = AREAS.boards.z
    const g = new Group()
    g.position.set(x, PATH_TOP, z)
    put(g, legoBox(9.6, 11, 0.8), frame, 0, 6.6, 0)
    put(g, legoBox(0.8, 1.6, 0.8), frame, -3.6, 0.8, 0)
    put(g, legoBox(0.8, 1.6, 0.8), frame, 3.6, 0.8, 0)
    const tex = new CanvasTexture(boardCanvas(d.title, []))
    tex.colorSpace = SRGBColorSpace
    const screen = new Mesh(new PlaneGeometry(8.6, 10), new MeshBasicMaterial({ map: tex, toneMapped: false }))
    screen.position.set(0, 6.6, -0.42)
    screen.rotation.y = Math.PI
    g.add(screen)
    const title = label(d.title.replace(' ', '\n'), 3.6, { colors: d.title.startsWith('TOP SLIDE') ? ['#ffffff', '#3ab0ff'] : [d.colors[0], d.colors[0]], outline: '#1b2559', outlineWidth: 16 })
    title.position.set(0, 14.4, 0)
    g.add(title)
    root.add(g)
    solidBox(4.8, 6, 0.6, x, 6, z)
    boards.push({ d, tex, x })
  })
  const timer = dynLabel(1.6, { color: '#ffffff', outline: '#1b2559', outlineWidth: 12 })
  timer.sprite.position.set(AREAS.boards.x0 + AREAS.boards.spacing * 1.5, 19.5, AREAS.boards.z)
  root.add(timer.sprite)

  const rand = mulberry32(99)
  const rivalScale = RIVALS.map(() => 0.25 + rand() * 0.75)
  // The server's boards (net.js `leaderboard`: saved players, ranks) once connected; until then
  // local rivals + you.
  let server = null
  on('leaderboard', (data) => {
    server = data
    refresh()
  })
  const refresh = () => {
    for (const { d, tex } of boards) {
      const me = S[d.key] ?? 0
      let top
      const list = server?.boards?.[d.key]
      if (list?.length) {
        const rank = server.ranks?.[d.key] ?? null
        top = list.slice(0, BOARDS.rows).map((r, i) => ({ name: r.name, v: i + 1 === rank ? Math.max(r.value, me) : r.value, me: i + 1 === rank }))
        if (!top.some((r) => r.me)) top[Math.min(top.length, BOARDS.rows - 1)] = { name: rank ? `You (#${rank})` : 'You', v: me, me: true }
      } else {
        const rows = RIVALS.map((name, i) => ({ name, v: d.base * rivalScale[i] * (1 - i * 0.05) }))
        rows.push({ name: 'You', v: me, me: true })
        rows.sort((a, b) => b.v - a.v)
        top = rows.slice(0, BOARDS.rows)
        if (!top.some((r) => r.me)) top[BOARDS.rows - 1] = rows.find((r) => r.me)
      }
      const c = boardCanvas(d.title, top.map((r) => ({ name: r.name, value: d.fmt(r.v), me: r.me })))
      tex.image = c
      tex.needsUpdate = true
    }
  }
  let next = BOARDS.refresh
  return {
    refresh,
    update(dt) {
      next -= dt
      if (next <= 0) {
        next = BOARDS.refresh
        refresh()
      }
      timer.set(`Leaderboards Update\nIn: ${clock(next)}`)
    },
  }
}

// --- Pond + mailbox -------------------------------------------------------------------------
function buildPond(root) {
  const { x, z } = AREAS.pond
  const water = new Mesh(new CircleGeometry(5, 40), new MeshStandardMaterial({ color: '#19c6ff', roughness: 0.15, metalness: 0.1, emissive: '#0a6a9a', emissiveIntensity: 0.25 }))
  water.rotation.x = -Math.PI / 2
  water.position.set(x, 0.05, z)
  water.scale.set(1.3, 1, 1)
  root.add(water)
  const dash = new Mesh(new RingGeometry(4.2, 4.5, 40, 1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }))
  dash.rotation.x = -Math.PI / 2
  dash.position.set(x, 0.07, z)
  dash.scale.set(1.3, 1, 1)
  root.add(dash)
  // Mailbox on a post.
  const mb = new Group()
  mb.position.set(x + 7.5, PATH_TOP, z - 1)
  put(mb, legoBox(0.5, 2.6, 0.5), legoMat('#c8c8ff'), 0, 1.3, 0)
  put(mb, new BoxGeometry(1.6, 1, 1), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }), 0, 3, 0)
  put(mb, new CylinderGeometry(0.5, 0.5, 1.6, 16, 1, false, 0, Math.PI), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }), 0, 3.5, 0).rotation.z = Math.PI / 2
  put(mb, new BoxGeometry(0.1, 1, 0.2), new MeshStandardMaterial({ color: '#ff2a2a' }), 0.85, 3.6, 0.3)
  root.add(mb)
  solidPole(0.6, 4, mb.position.x, mb.position.z)
  const sign = label('Feedback!', 1.4, { colors: ['#5fe0ff'], outline: '#123a7a' })
  sign.position.set(mb.position.x, 5.6, mb.position.z)
  root.add(sign)
}

// --- World portal -----------------------------------------------------------------------------
// Walk up and press E (or tap the prompt): the world picker (worlds.js sets the action).
let portalAction = null
export function setHubPortalAction(fn) {
  portalAction = fn
}
function buildPortal(root) {
  const { x, z } = AREAS.portal
  const g = new Group()
  g.position.set(x, PATH_TOP, z)
  const dark = legoMat('#24127a')
  const purple = legoMat('#7a2cff', { emissive: '#4a0fbf', emissiveIntensity: 0.25 })
  put(g, legoBox(1.6, 10, 2.4), dark, -4.4, 5, 0)
  put(g, legoBox(1.6, 10, 2.4), dark, 4.4, 5, 0)
  put(g, legoBox(10.4, 1.8, 2.4), dark, 0, 10.6, 0)
  put(g, legoBox(12, 0.8, 4), purple, 0, 0.4, 0)
  for (let i = 0; i < 5; i++) put(g, legoBox(1.4, 0.7, 2.6), purple, -3.6 + i * 1.8, 11.8, 0)
  const swirl = new ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    side: DoubleSide,
    transparent: true,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0; p.x *= 0.85;
        float r = length(p); float a = atan(p.y, p.x);
        float s = sin(a * 4.0 + r * 9.0 - uTime * 3.0) * 0.5 + 0.5;
        vec3 col = mix(vec3(0.35, 0.05, 0.9), vec3(0.95, 0.35, 1.0), s);
        col += vec3(1.0, 0.8, 1.0) * smoothstep(0.35, 0.0, r) * 0.7;
        gl_FragColor = vec4(col * 1.4, 0.92);
        #include <colorspace_fragment>
      }`,
  })
  const plane = new Mesh(new PlaneGeometry(7.2, 9.6), swirl)
  plane.position.set(0, 5.6, 0)
  g.add(plane)
  root.add(g)
  solidBox(0.8, 5, 1.2, x - 4.4, 5, z)
  solidBox(0.8, 5, 1.2, x + 4.4, 5, z)
  solidBox(3.6, 5, 0.3, x, 5, z) // you travel with the prompt, not by walking through
  register({
    x,
    z: z + 2.4,
    radius: 5,
    title: () => (S.worldsUnlocked > 1 ? 'Travel to another World' : 'Worlds'),
    sub: () => (S.worldsUnlocked > 1 ? `${S.worldsUnlocked} worlds open` : 'Reach the portal at the end of the Slide Zone'),
    tone: () => (S.worldsUnlocked > 1 ? 'buy' : 'locked'),
    action: () => portalAction?.(),
  })
  const title = label('WORLDS', 2.6, { color: '#d58cff', outline: '#2a0a66', outlineWidth: 16 })
  title.position.set(x, 16.4, z)
  root.add(title)
  const state = dynLabel(1.4, { colors: ['#ff3b3b', '#ffffff'], outline: '#2a0a66' })
  state.sprite.position.set(x, 14, z)
  root.add(state.sprite)
  createEmitter(root, {
    boxes: [{ x, y: 5.8, z: z + 0.6, sx: 3.2, sy: 4.4, sz: 0.3 }],
    count: 60,
    life: 2.2,
    velocity: [0, 0.6, 1.2],
    spread: [0.6, 0.4, 0.5],
    size: 0.35,
    color: '#e07aff',
    intensity: 2.2,
    sprite: 'sparkle',
    twinkle: 6,
    seed: 77,
  })
  return (t) => {
    swirl.uniforms.uTime.value = t
    state.set(S.worldsUnlocked > 1 ? `${S.worldsUnlocked} WORLDS OPEN\nTRAVEL HERE` : 'WORLD 2 LOCKED\nREACH THE END OF\nTHE SLIDE ZONE')
  }
}

// --- Big area signs ----------------------------------------------------------------------------
function signs(root) {
  const yellow = { color: '#ffe21c', outline: '#3a2a00', outlineWidth: 18 }
  const t = label('TRAINING', 4.2, yellow)
  t.position.set(AREAS.training.x0 + AREAS.training.spacing * 2.5, AREAS.training.signY + 4, AREAS.training.wallZ + 2)
  const tb = label('TUBES', 4.6, yellow)
  tb.position.set(AREAS.tubes.x0 + AREAS.tubes.spacing * 2, AREAS.tubes.signY, AREAS.tubes.rowZ[0] - 6)
  const eg = label('EGGS', 5.6, yellow)
  eg.position.set(AREAS.eggs.x0 + AREAS.eggs.spacing * 1.5, 12, AREAS.eggs.z - 5)
  root.add(t, tb, eg)
}

export function buildHub(scene) {
  const root = new Group()
  scene.add(root)
  buildFloor(root)
  buildWalls(root)

  // Trees on the terrace all round, a few inside the park.
  const rand = mulberry32(7)
  const spots = []
  const ringTree = (x, z) => spots.push([x, HUB.wallHeight, z, 0.9 + rand() * 0.5])
  for (let x = HUB.minX - 6; x <= HUB.maxX + 6; x += 9 + rand() * 6) {
    if (Math.abs(x) > HUB.laneHalf + 5) ringTree(x, HUB.minZ - 8 - rand() * 14)
    ringTree(x, HUB.maxZ + 8 + rand() * 16)
  }
  for (let z = HUB.minZ; z <= HUB.maxZ; z += 9 + rand() * 6) {
    ringTree(HUB.minX - 8 - rand() * 14, z)
    ringTree(HUB.maxX + 8 + rand() * 14, z)
  }
  // A row each side of the slide's cut through the north terrace.
  for (let z = HUB.minZ - 14; z > HUB.minZ - HUB.cut + 6; z -= 14 + rand() * 8) {
    ringTree(-HUB.laneHalf - 6 - rand() * 12, z)
    ringTree(HUB.laneHalf + 6 + rand() * 12, z)
  }
  buildTrees(root, spots, false)
  buildTrees(root, [[-56, 0, 40, 1], [-44, 0, 22, 0.9], [-58, 0, 26, 1.1], [-30, 0, 44, 1], [-20, 0, 26, 0.85], [60, 0, 2.5, 0.8]], true)
  const shrooms = []
  for (let x = HUB.minX; x < HUB.maxX; x += 3 + rand() * 5) {
    if (Math.abs(x) > HUB.laneHalf + 1) shrooms.push([x, HUB.minZ - 1.5, 0.35 + rand() * 0.35])
    shrooms.push([x, HUB.maxZ + 1.5, 0.35 + rand() * 0.35])
  }
  for (let z = HUB.minZ; z < HUB.maxZ; z += 4 + rand() * 6) {
    shrooms.push([HUB.minX - 1.5, z, 0.3 + rand() * 0.3])
    shrooms.push([HUB.maxX + 1.5, z, 0.3 + rand() * 0.3])
  }
  buildMushrooms(root, shrooms)

  scene.add(makeClouds())
  const gulls = buildGulls(scene)
  const boards = buildBoards(root)
  buildPond(root)
  const portal = buildPortal(root)
  signs(root)
  // Soft sparkle motes drifting over the park.
  createEmitter(root, {
    boxes: [{ x: 0, y: 6, z: 6, sx: 60, sy: 5, sz: 40 }],
    count: 140,
    life: 6,
    velocity: [0.2, 0.25, 0],
    spread: [0.3, 0.15, 0.3],
    size: 0.22,
    color: '#fff8c8',
    intensity: 1.4,
    sprite: 'sparkle',
    twinkle: 3,
    seed: 5,
  })
  fontsThenBoards(boards)

  return {
    update(dt, t) {
      gulls(t)
      boards.update(dt)
      portal(t)
    },
    refreshBoards: boards.refresh,
  }
}

function fontsThenBoards(boards) {
  boards.refresh()
  document.fonts?.load?.('700 40px Fredoka').then(() => boards.refresh()).catch(() => {})
}

// Shared lane water texture (lane.js, training.js).
let laneWater = null
export function waterTexture() {
  if (!laneWater) laneWater = toTexture(paintLaneWater('#1a8cff'), { repeat: 1, srgb: true })
  return laneWater
}
export { PATH_TOP, STUD_TILE, TorusGeometry, addFixed, RAPIER }

// What the floor is made of at (x, z), for footsteps.
export function surfaceAt(x, z) {
  const k = regionAt(x, z)
  return k === 'grass' ? 'grass' : k === 'sand' ? 'sand' : 'stud'
}
