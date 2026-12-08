import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, ShaderMaterial } from 'three'
import { S, equippedPets, on, tubeDef, trailDef } from './state.js'
import { animatePet, buildPet, buildTube } from './models.js'

// Things that follow the player: the equipped tube worn round the waist (lifted
// overhead-ish and swinging while walking, under them on the lane), the equipped
// pets trotting / flying behind in a fan, and the trail ribbon.
// `look` says what is worn: the local player's save by default (followed through state events), or
// another player's gear (remotePlayers.js), which calls refresh() when it changes.
const mine = { tube: () => tubeDef(), pets: equippedPets, trail: () => trailDef() }
export function createFollowers(scene, playerGroup, look = mine) {
  // --- Tube ---------------------------------------------------------------------------
  let tube = null
  const tubeHolder = new Group()
  playerGroup.add(tubeHolder)
  const setTube = () => {
    if (tube) tubeHolder.remove(tube)
    tube = buildTube(look.tube())
    tube.scale.setScalar(0.85)
    tubeHolder.add(tube)
  }
  setTube()

  // --- Pets ---------------------------------------------------------------------------
  const pets = [] // { uid, mesh, x, y, z, yaw }
  const syncPets = () => {
    const want = look.pets()
    for (let i = pets.length - 1; i >= 0; i--) {
      if (!want.some((p) => p.uid === pets[i].uid)) {
        scene.remove(pets[i].mesh)
        pets.splice(i, 1)
      }
    }
    for (const p of want) {
      if (pets.some((x) => x.uid === p.uid)) continue
      const mesh = buildPet(p.id)
      mesh.scale.setScalar(1.1)
      scene.add(mesh)
      const pp = playerGroup.position
      pets.push({ uid: p.uid, mesh, x: pp.x, y: pp.y, z: pp.z, yaw: 0 })
    }
  }
  syncPets()

  // --- Trail ribbon ---------------------------------------------------------------------
  const N = 40
  const pos = new Float32Array(N * 2 * 3)
  const along = new Float32Array(N * 2)
  for (let i = 0; i < N; i++) along[i * 2] = along[i * 2 + 1] = i / (N - 1)
  const idx = []
  for (let i = 0; i < N - 1; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('along', new Float32BufferAttribute(along, 1))
  geo.setIndex(idx)
  const mat = new ShaderMaterial({
    uniforms: { cA: { value: new Color('#ffffff') }, cB: { value: new Color('#ffffff') }, rainbow: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'attribute float along; varying float vA; void main(){ vA = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 cA; uniform vec3 cB; uniform float rainbow; uniform float uTime; varying float vA;
      vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); }
      void main(){
        vec3 c = mix(cA, cB, vA);
        if (rainbow > 0.5) c = hue(fract(vA * 1.2 - uTime * 0.6));
        float a = (1.0 - vA) * 0.85;
        gl_FragColor = vec4(c * 1.6, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  })
  const ribbon = new Mesh(geo, mat)
  ribbon.frustumCulled = false
  ribbon.renderOrder = 2
  scene.add(ribbon)
  const pts = Array.from({ length: N }, () => ({ x: 0, y: 0, z: 0 }))
  let trailOn = false
  const setTrail = () => {
    const t = look.trail()
    trailOn = !!t.colors
    ribbon.visible = trailOn
    if (!trailOn) return
    if (t.colors === 'rainbow') mat.uniforms.rainbow.value = 1
    else {
      mat.uniforms.rainbow.value = 0
      mat.uniforms.cA.value.set(t.colors[0])
      mat.uniforms.cB.value.set(t.colors[1])
    }
    const p = playerGroup.position
    for (const q of pts) Object.assign(q, { x: p.x, y: p.y + 1, z: p.z })
  }
  setTrail()

  const refresh = () => {
    setTube()
    syncPets()
    setTrail()
  }
  if (look === mine) {
    on('tubes', setTube)
    on('pets', syncPets)
    on('trails', setTrail)
    on('load', refresh)
  }

  return {
    refresh,
    dispose() {
      playerGroup.remove(tubeHolder)
      for (const pet of pets) scene.remove(pet.mesh)
      pets.length = 0
      scene.remove(ribbon)
      geo.dispose()
      mat.dispose()
    },
    update(dt, t, { speed, running, training, heading, home }) {
      const p = playerGroup.position
      const ground = home ?? p // pets wait below while their owner rides a training slide
      const yaw = heading ?? playerGroup.rotation.y // a tilted rider passes its heading
      // Tube: round the waist, bobbing; on the lane / pad the player sits in it.
      if (running || training) {
        tubeHolder.position.set(0, 0.35, 0)
        tubeHolder.rotation.set(0, 0, 0)
        tube.rotation.y = 0
      } else {
        tubeHolder.position.set(0, 0.95 + Math.sin(t * 9) * Math.min(0.06, speed * 0.006), 0)
        tubeHolder.rotation.set(Math.sin(t * 9) * Math.min(0.12, speed * 0.012), 0, Math.sin(t * 4.5) * Math.min(0.08, speed * 0.008))
      }

      // Pets: a fan behind the player, easing toward their spots; fliers hover higher.
      const n = pets.length
      pets.forEach((pet, i) => {
        // Off to the side and a little back, so they never block the chase camera.
        const spread = (i - (n - 1) / 2) * 2 + (n % 2 ? 2.1 : 0)
        const back = running ? 2.6 : 1.6
        const tx = ground.x - Math.sin(yaw) * back + Math.cos(yaw) * spread
        const tz = ground.z - Math.cos(yaw) * back - Math.sin(yaw) * spread
        const k = 1 - Math.exp(-dt * (running ? 14 : 6))
        pet.x += (tx - pet.x) * k
        pet.z += (tz - pet.z) * k
        const moving = Math.hypot(tx - pet.x, tz - pet.z) > 0.3 || speed > 1
        const bob = animatePet(pet.mesh, t + i, moving)
        const fly = pet.mesh.userData.flies ? 1.4 + Math.sin(t * 2 + i) * 0.25 : 0
        pet.mesh.position.set(pet.x, ground.y + Math.max(0, bob) + fly, pet.z)
        const want = Math.atan2(p.x - pet.x, p.z - pet.z)
        let d = want - pet.yaw
        d = Math.atan2(Math.sin(d), Math.cos(d))
        if (Math.hypot(p.x - pet.x, p.z - pet.z) > 0.5) pet.yaw += d * Math.min(1, dt * 8)
        pet.mesh.rotation.y = pet.yaw
      })

      // Trail: newest point at the player's back, the rest follow like a rope.
      if (trailOn) {
        mat.uniforms.uTime.value = t
        pts[0].x = p.x - Math.sin(yaw) * 0.5
        pts[0].y = p.y + (running ? 0.5 : 1.0)
        pts[0].z = p.z - Math.cos(yaw) * 0.5
        const seg = 0.28
        for (let i = 1; i < N; i++) {
          const a = pts[i - 1]
          const b = pts[i]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dz = b.z - a.z
          const d = Math.hypot(dx, dy, dz)
          if (d > seg) {
            const k = seg / d
            b.x = a.x + dx * k
            b.y = a.y + dy * k
            b.z = a.z + dz * k
          }
          b.y += (a.y - b.y) * Math.min(1, dt * 2)
        }
        const w = 0.45
        for (let i = 0; i < N; i++) {
          const a = pts[Math.max(0, i - 1)]
          const b = pts[Math.min(N - 1, i + 1)]
          let sx = -(b.z - a.z)
          let sz = b.x - a.x
          const l = Math.hypot(sx, sz) || 1
          sx = (sx / l) * w * (1 - i / N)
          sz = (sz / l) * w * (1 - i / N)
          const q = pts[i]
          pos.set([q.x + sx, q.y + 0.25, q.z + sz, q.x - sx, q.y - 0.25, q.z - sz], i * 6)
        }
        geo.attributes.position.needsUpdate = true
      }
    },
  }
}

export { S }
