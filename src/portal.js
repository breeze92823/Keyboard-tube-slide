import { AdditiveBlending, CircleGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, ShaderMaterial, TorusGeometry } from 'three'

// A round swirling portal: a spinning spiral disc in a glowing studded ring. Used at the end of
// each world's slide (the way to the next world) and in the world lobbies (the way home).
// colors: [deep, bright, rim]. Returns { group, update(t), setOpen(open) }.
export function buildSwirlPortal(radius, colors = ['#2a0bd6', '#3fd0ff', '#7a3cff']) {
  const group = new Group()
  const swirl = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uA: { value: new Color(colors[0]) }, uB: { value: new Color(colors[1]) }, uOpen: { value: 1 } },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uOpen; varying vec2 vUv;
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p); float a = atan(p.y, p.x);
        float s = sin(a * 3.0 + r * 11.0 - uTime * 4.0) * 0.5 + 0.5;
        float s2 = sin(a * 5.0 - r * 7.0 + uTime * 2.3) * 0.5 + 0.5;
        vec3 col = mix(uA, uB, s * 0.75 + s2 * 0.25);
        col += vec3(1.0) * smoothstep(0.45, 0.0, r) * (0.55 + 0.25 * sin(uTime * 5.0));
        float grey = dot(col, vec3(0.33));
        col = mix(vec3(grey) * 0.55, col, uOpen);
        gl_FragColor = vec4(col * 1.35, 0.94 * smoothstep(1.0, 0.92, r));
        #include <colorspace_fragment>
      }`,
  })
  const disc = new Mesh(new CircleGeometry(radius, 48), swirl)
  disc.renderOrder = 4
  group.add(disc)
  // Studded ring: a fat torus with blocky bumps.
  const ringMat = new MeshStandardMaterial({ color: colors[2], roughness: 0.35, emissive: colors[2], emissiveIntensity: 0.55 })
  const ring = new Mesh(new TorusGeometry(radius + 0.6, Math.max(0.7, radius * 0.1), 12, 56), ringMat)
  ring.castShadow = true
  group.add(ring)
  const halo = new Mesh(
    new TorusGeometry(radius + 1.6, radius * 0.16, 8, 48),
    new MeshStandardMaterial({ color: colors[1], emissive: colors[1], emissiveIntensity: 1.2, transparent: true, opacity: 0.35, depthWrite: false, blending: AdditiveBlending }),
  )
  group.add(halo)
  let open = 1
  return {
    group,
    disc,
    update(t) {
      swirl.uniforms.uTime.value = t
      swirl.uniforms.uOpen.value += (open - swirl.uniforms.uOpen.value) * 0.08
      halo.rotation.z = t * 0.6
      halo.scale.setScalar(1 + Math.sin(t * 3) * 0.04)
      ringMat.emissiveIntensity = (0.35 + Math.sin(t * 4) * 0.2) * (0.4 + 0.6 * open)
    },
    setOpen(v) {
      open = v ? 1 : 0
    },
  }
}
