// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'keyboard-tube-slide' // slug registered on bloxity.io
export const GAME_TITLE = 'Tube Slide'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- Server (net.js; ../Keyboard-tube-slide-backend, Colyseus room "world") ----------------
// Dev builds talk to a local server (override with VITE_SERVER_URL_DEV); production resolves the
// endpoint through the Bloxity matchmaker. Without a server the game plays on the browser save.
export const SERVER_URL = import.meta.env.DEV ? import.meta.env.VITE_SERVER_URL_DEV || 'ws://localhost:2567' : ''
// Boxity leaderboards (the server reports the scores, backend reporting.ts; same ids there).
// The first declaration creates a board: ids and settings are permanent.
export const LEADERBOARDS = [
  { id: 'slide', label: 'Slide', format: 'compact' },
  { id: 'wins', label: 'Wins Earned', format: 'compact' },
  { id: 'rebirths', label: 'Rebirths' },
  { id: 'distance', label: 'Best Run (m)', format: 'compact' },
  { id: 'playtime', label: 'Playtime', format: 'time' },
]

export const NET = {
  saveEvery: 5, // s: progress is sent at most this often (and when the tab hides or closes)
  retry: 2, // s before the first reconnect; doubles after each failed join...
  retryMax: 30, // ...up to this
  rejoin: 1, // s before joining again after the room closed
  poseEvery: 0.1, // s between presence updates (only what changed is sent)
  drawMax: 20, // other players drawn at once (nearest first)...
  drawMaxTouch: 8, // ...and on phones / tablets
  drawDistance: 220, // m from the camera
  rideDrawDistance: 700, // riders are seen further down the slide
  friendsMax: 10, // other players in the room counted for the Friend Boost
  requestTimeout: 6, // s a daily claim waits for the server's answer
  legacySave: 'tube-slide.save.v1', // old browser saves: only read, for a new account
  guestKey: 'tube-slide.guest',
  introSeenKey: 'tube-slide.intro-seen', // this browser has watched the cutscene (guests have no save)
  devKey: 'tube-slide.dev',
}

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: 0, y: 0.2, z: 18 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 140, far: 520 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#050b22',
    horizon: '#24345e',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.55,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#3a4c80',
    hemiGround: '#1a1a22',
    hemiIntensity: 0.35,
    envIntensity: 0.25,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.15,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.1,
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  music_volume: { def: '80', type: 'number', min: 0, max: 100 },
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// =====================================================================================
// Tube Slide: the hub, the economy and everything for sale.
// Prices are always Wins (never premium currency): items that were premium in the
// reference screenshots got a fair, slightly high Wins price instead.
// =====================================================================================

// --- Hub layout (metres; the hub floor is y = 0, +X east, -Z north toward the lane) ----
export const HUB = {
  minX: -64,
  maxX: 64,
  minZ: -36, // north wall (the lane leaves through a gap in it)
  maxZ: 48,
  wallHeight: 7,
  laneHalf: 10, // half-width of the gap in the north wall the slide leaves through
  cut: 60, // m the terrace walls run beside the slide before the land drops away
  terrace: 260, // m the raised grass terrace runs out beyond the walls
  plate: 4, // m per studded plate (one checker square)
  colors: {
    grassA: '#38d64a',
    grassB: '#2cc23f',
    path: '#c9c8f4',
    pathEdge: '#5d63c9',
    sand: '#ead3a4',
    sandEdge: '#a8794b',
    brick: '#c98a4e',
    brickDark: '#9c6534',
    dirt: '#8b5a32',
    leaf: ['#43d54b', '#38c843', '#4fe05a', '#2fb83c'],
    trunk: '#8a5a33',
  },
}

// Areas of the hub (all positions on the hub floor).
export const AREAS = {
  laneStart: { x: 0, z: -36 },
  training: { x0: 16, spacing: 7.6, wallZ: -35.5, padZ: -20.5, signY: 13 },
  tubes: { x0: -52, spacing: 7.2, rowZ: [-25, -15], limited: { x: -16, z: -6 }, signY: 13 },
  portal: { x: -12, z: -31 },
  eggs: { x0: 24, spacing: 8.5, z: 14, best: { x: 22, z: 27 }, plaza: { x0: 16, x1: 60, z0: 4, z1: 32 } },
  boards: { x0: 14, spacing: 11.5, z: 44 },
  pond: { x: 4, z: 36 },
  keySpots: [[-40, 30], [-24, 40], [-52, 14], [-30, 8], [10, 26], [58, -4], [-6, -24], [36, -8]],
}

// --- Economy -------------------------------------------------------------------------
export const ECON = {
  saveKey: 'tube-slide.save.v1',
  trainEvery: 0.45, // s between automatic training gains on a pad
  tapBonus: 0.6, // a key press / tap on a pad is worth this share of one tick
  tapCooldown: 0.07, // s between counted taps
  bubbleTicks: 6, // a popped click bubble pays its xN times this many training ticks
  levelBonus: 0.02, // +2% slide gain per level
  rebirthBonus: 1, // each rebirth adds x1 to the slide multiplier (x1 -> x2 -> x3 ...)
  rebirthWins: 0.25, // +25% Wins per rebirth
  // Level needed for the next rebirth: rebirthLevel + rebirthLevelStep * rebirths. A rebirth
  // resets level, xp and Slide (Wins are kept).
  rebirthLevel: 15,
  rebirthLevelStep: 6,
  // "SKIP?": rebirth now without the level, for skipBase * skipGrowth^rebirths Wins.
  rebirthSkipBase: 2000,
  rebirthSkipGrowth: 2.6,
  // Level xp: need(level) = xpBase * level^xpPow.
  xpBase: 10,
  xpPow: 1.15,
  xpPerTick: 1,
  xpPerRun: 8,
  friendBoost: 0.1, // per friend in the server (none offline)
}

// The Slide Zone (lane.js, slidePath.js): a long keyboard slide winding downhill out of
// the hub's north wall. Distance is decided at launch from Slide; the ride itself has
// real lateral physics (steer, ride up the walls in curves, bounce off the lips).
export const LANE = {
  // Cross-section: a flat floor with quarter-pipe walls (arc length a across it).
  floorHalf: 5.2, // m half-width of the flat floor
  wallRadius: 3.6, // m radius of the curved walls
  wallAngle: 1.45, // rad the walls curve up to (~83 degrees)
  // Keyboard keys covering the floor and walls.
  keyPitch: 0.95, // m between key centres
  keySize: 0.84, // m keycap width
  keyHeight: 0.42, // m keycap height
  keyPress: 0.3, // m a key sinks under the tube
  keyDraw: 360, // m ahead that 3D keys are drawn (the floor texture shows beyond)
  keyDrawTouch: 220,
  minTime: 3.5, // s
  maxTime: 20,
  timePerM: 1 / 100, // s of extra ride per metre
  launch: 0.45, // s to reach cruising speed
  // Lateral physics (m/s^2 unless noted).
  steer: 34, // steering push
  gravity: 22, // pulls the tube back down the walls
  centrifugal: 0.06, // share of v^2 * curvature pushing the tube up the outside wall
  centrifugalMax: 27,
  damping: 1.5, // 1/s
  bounce: 0.4, // share of speed kept bouncing off a lip
  // Section jumps: a kicker before each section arch throws the tube through it.
  jumpMinSpeed: 14, // m/s; slower than this just rolls over the kicker
  jumpTime: 0.85, // s of air at any speed
  jumpHeight: [2.4, 7], // m, grows with speed
  slowMo: 0.55, // time scale at the top of a jump
  // Pickups: Slide rings in patterns along the slide.
  ringEvery: 24, // m between ring patterns
  ringValue: 2, // Slide per ring = ringValue x one training gain on the red pad
  restart: 2.8, // s at the end before teleporting back
  autoDelay: 1.2, // s in the hub before Autoslide launches again
}

// The worlds: each one is a keyboard slide of its own (slidePath.js builds its centreline from
// `shape`), placed far apart so only one is ever in view. World 1 starts in the hub's north
// wall; Worlds 2 and 3 start from a small lobby platform at `origin` (with a portal home). A
// run's distance comes from Slide through `knots` ([log10(1 + Slide), metres], straight lines
// between them): tuned so the end of World 1 takes about two hours of play, quick at first and
// slower toward the end. Reaching a world's end flies the tube through its portal into the
// next world (unlocking it). `sections`: start (m), top bar, arch, key/liquid colours, landmark
// kind (slideWorld.js) and the first-reach reward (state.grant shape; { type: 'runs', n } = n x the
// Wins of a run to that point, so rewards keep pace with the player instead of flooding them). `rings`: Slide ring
// value multiplier; `winsPerM`: Wins per metre before multipliers.
export const WORLDS = [
  {
    id: 1,
    title: 'WORLD 1',
    name: 'Sugar Rush',
    shape: 'wiggle',
    length: 4200,
    origin: { x: 0, y: 0, z: -36.5 }, // the hub's north wall (HUB.minZ - 0.5)
    flat: 60, // m straight and level out of the start (the hub's terrace cut)
    theme: 'meadow',
    winsPerM: 1 / 18,
    rings: 1,
    // Fitted with an economy sim (train, ride every ~45 s, buy the next tube / trail / egg, rebirth
    // when allowed, every section / milestone reward and free egg included). A strong player (~9
    // training gains a second with taps and bubbles): Slime 1 min, Chocolate 2, Milk 5, Honey 9,
    // Soda 14, Juice 24, Lava 42, Gold 69, the World 2 portal ~2.5 h; a relaxed one (~6.5 a second)
    // ~3.5 h; a frantic one (~12) ~1.9 h.
    knots: [[0, 40], [2.36, 140], [3.44, 330], [4.08, 580], [5.25, 880], [5.9, 1260], [6.95, 1720], [7.4, 2300], [8.55, 3050], [9.4, 4160]],
    sections: [
      { id: 'water', name: 'Water', sign: 'Splash Water', start: 0, key: '#2f7bff', liquid: '#4fc4ff', alpha: 0.38, bar: ['#2f8cff', '#7fd0ff'], landmark: 'ball' },
      { id: 'slime', name: 'Slime', sign: 'Toxic Slime', start: 140, key: '#5fe21c', liquid: '#8cff2e', alpha: 0.42, bar: ['#3fd21a', '#a6ff5a'], landmark: 'barrel', reward: { type: 'runs', n: 3 } },
      { id: 'chocolate', name: 'Chocolate', sign: 'Chocolate', start: 330, key: '#b5713b', liquid: '#6e3a1a', alpha: 0.55, bar: ['#6e3a1a', '#b5713b'], landmark: 'bar', reward: { type: 'bundle', items: [{ type: 'runs', n: 3 }, { type: 'egg', egg: 'common' }] } },
      { id: 'milk', name: 'Milk', sign: 'Milk', start: 580, key: '#9aa6ff', liquid: '#fbf8ff', alpha: 0.3, bar: ['#aab4ee', '#eef0ff'], landmark: 'carton', reward: { type: 'runs', n: 4 } },
      { id: 'honey', name: 'Honey', sign: 'Honey', start: 880, key: '#ffc61a', liquid: '#ffae00', alpha: 0.5, bar: ['#ffb000', '#ffe27a'], landmark: 'jar', reward: { type: 'bundle', items: [{ type: 'runs', n: 4 }, { type: 'egg', egg: 'common' }] } },
      { id: 'soda', name: 'Soda', sign: 'Soda Pop', start: 1260, key: '#ff5fa0', liquid: '#ff8fc4', alpha: 0.42, bar: ['#ff3f8a', '#ff9ccc'], landmark: 'can', reward: { type: 'runs', n: 5 } },
      { id: 'juice', name: 'Juice', sign: 'Orange Juice', start: 1720, key: '#ff951a', liquid: '#ffb63a', alpha: 0.45, bar: ['#ff7a00', '#ffc04a'], landmark: 'box', reward: { type: 'bundle', items: [{ type: 'runs', n: 5 }, { type: 'egg', egg: 'uncommon' }] } },
      { id: 'lava', name: 'Lava', sign: 'Lava Rush', start: 2300, key: '#ff4a1f', liquid: '#ff5a00', alpha: 0.6, bar: ['#d42a00', '#ff7a1f'], landmark: 'volcano', glow: true, reward: { type: 'runs', n: 6 } },
      { id: 'gold', name: 'Gold', sign: 'Golden Run', start: 3050, key: '#ffd23a', liquid: '#ffe680', alpha: 0.45, bar: ['#d9a400', '#ffe680'], landmark: 'gold', glow: true, reward: { type: 'bundle', items: [{ type: 'runs', n: 6 }, { type: 'egg', egg: 'rare' }] } },
    ],
    // Flying through the end portal for the first time.
    endReward: { type: 'bundle', items: [{ type: 'runs', n: 10 }, { type: 'rebirths', n: 1 }] },
  },
  {
    id: 2,
    title: 'WORLD 2',
    name: 'Frost Twister',
    shape: 'spiral', // a steep corkscrew round a giant frosted tower
    length: 2600,
    origin: { x: 3600, y: 0, z: 3200 },
    flat: 34,
    radius: 74, // m, the spiral's radius
    theme: 'frost',
    winsPerM: 1 / 5,
    rings: 3,
    knots: [[8, 60], [8.6, 420], [9, 900], [9.4, 1450], [9.85, 2050], [10.3, 2560]],
    sections: [
      { id: 'snowmelt', name: 'Snowmelt', sign: 'Snowmelt', start: 0, key: '#5fb8ff', liquid: '#e8f7ff', alpha: 0.4, bar: ['#5fb8ff', '#dff4ff'], landmark: 'snowman' },
      { id: 'cocoa', name: 'Cocoa', sign: 'Hot Cocoa', start: 420, key: '#9a5a2e', liquid: '#6e3a1a', alpha: 0.6, bar: ['#6e3a1a', '#c9925c'], landmark: 'mug', reward: { type: 'runs', n: 3 } },
      { id: 'mint', name: 'Mint', sign: 'Mint Chip', start: 900, key: '#2fe0a8', liquid: '#b8ffe8', alpha: 0.42, bar: ['#1fc890', '#b8ffe8'], landmark: 'icecream', reward: { type: 'bundle', items: [{ type: 'runs', n: 4 }, { type: 'egg', egg: 'rare' }] } },
      { id: 'berry', name: 'Berry', sign: 'Frostberry', start: 1450, key: '#ff3f7a', liquid: '#ff8fb0', alpha: 0.45, bar: ['#e8235f', '#ff9cc0'], landmark: 'candycane', reward: { type: 'runs', n: 5 } },
      { id: 'aurora', name: 'Aurora', sign: 'Aurora Ice', start: 2050, key: '#7a5cff', liquid: '#9fe8ff', alpha: 0.42, bar: ['#6a3cff', '#7fe8ff'], landmark: 'crystal', glow: true, reward: { type: 'bundle', items: [{ type: 'runs', n: 6 }, { type: 'egg', egg: 'rainbow' }] } },
    ],
    endReward: { type: 'bundle', items: [{ type: 'runs', n: 10 }, { type: 'rebirths', n: 2 }] },
  },
  {
    id: 3,
    title: 'WORLD 3',
    name: 'Sandstorm Loops',
    shape: 'loops', // rolling dunes with loop-the-loops
    length: 3000,
    origin: { x: -3600, y: 0, z: 3200 },
    flat: 34,
    loops: [[300, 19], [820, 21], [1440, 23], [2100, 24], [2720, 26]], // [m where it starts, radius]
    theme: 'desert',
    winsPerM: 1 / 1.5,
    rings: 9,
    knots: [[9.8, 60], [10.3, 500], [10.8, 1100], [11.3, 1750], [11.8, 2400], [12.3, 2960]],
    sections: [
      { id: 'dune', name: 'Dunes', sign: 'Dune Dash', start: 0, key: '#ffb43a', liquid: '#ffe08a', alpha: 0.42, bar: ['#ff9a1a', '#ffe08a'], landmark: 'pyramid' },
      { id: 'cactus', name: 'Cactus', sign: 'Cactus Cooler', start: 500, key: '#4fd64a', liquid: '#a6ff7a', alpha: 0.45, bar: ['#2fb82a', '#a6ff7a'], landmark: 'cactus', reward: { type: 'runs', n: 3 } },
      { id: 'sunset', name: 'Sunset', sign: 'Sunset Soda', start: 1100, key: '#ff6a3a', liquid: '#ff9a5a', alpha: 0.45, bar: ['#ff4a1a', '#ffb07a'], landmark: 'sun', reward: { type: 'bundle', items: [{ type: 'runs', n: 4 }, { type: 'egg', egg: 'rainbow' }] } },
      { id: 'oasis', name: 'Oasis', sign: 'Oasis Splash', start: 1750, key: '#1fb8ff', liquid: '#5fd8ff', alpha: 0.4, bar: ['#1f8cff', '#7fe0ff'], landmark: 'palm', reward: { type: 'runs', n: 5 } },
      { id: 'scorch', name: 'Scorch', sign: 'Scorch Zone', start: 2400, key: '#ff3a1f', liquid: '#ff7a00', alpha: 0.6, bar: ['#c81e00', '#ffb21c'], landmark: 'obelisk', glow: true, reward: { type: 'bundle', items: [{ type: 'runs', n: 6 }, { type: 'egg', egg: 'rainbow' }] } },
    ],
    endReward: { type: 'bundle', items: [{ type: 'runs', n: 12 }, { type: 'rebirths', n: 3 }] },
  },
]
// World 1's sections (the hub's training HUD, older code).
export const SLIDE_SECTIONS = WORLDS[0].sections

// First time a run gets past every `every` m (away from a section start): `runs` x the Wins of a
// run to there (so it keeps pace with your multipliers), and an egg every `eggEvery` milestones.
export const MILESTONES = { every: 250, runs: 1.5, eggEvery: 4 }

// Offline rewards (offline.js; the server measures the time away: backend offline.ts, same
// minAway / maxHours). Away at least `minAway` s: Slide as if the best open training slide had
// ticked on its own at `slideShare` of the rate, and Wins as if a best run had been ridden every
// `runEvery` s at `winsShare`, for up to `maxHours`. Away `eggAfter` s or more adds a free egg.
// "x2" watches a rewarded ad (Boxity) for double.
export const OFFLINE = { maxHours: 8, slideShare: 0.12, winsShare: 0.08, runEvery: 60, eggAfter: 7200 }

// Boost pads: glowing chevrons on the slide. Riding over one surges the tube forward (time runs
// `surge` x faster for `time` s) and adds `wins` to the run's Wins multiplier, so steering pays.
// Later sections put them up the walls and in the curves (harder to hit).
export const BOOST = { every: 70, surge: 1.45, time: 0.7, wins: 0.1, maxBonus: 1.5 }

// The first-join cutscene (intro.js): who rides with the player and how long each shot is (s).
export const INTRO = {
  riders: [
    { name: 'TubeTitan', tube: 'unicorn', trail: 'galaxy' },
    { name: 'SplashQueen', tube: 'duck', trail: 'bubblegum' },
    { name: 'KeyClacker', tube: 'shark', trail: 'lime' },
    { name: 'SlideyMcSlide', tube: 'donut', trail: 'blueRaspberry' },
  ],
  hub: 4.5, // the fly-over before the launch
  ride: 13, // World 1, top to the portal
  world2: 7.5,
  world3: 7.5,
  home: 4,
}

// Training slides (north wall, west to east). `rebirths`: needed to use it; `price`: Wins to buy.
export const SLIDES = [
  { id: 'red', mult: 1, rebirths: 0, color: '#ff3b4f', water: '#58c8ff' },
  { id: 'orange', mult: 4, rebirths: 2, color: '#ff9b1c', water: '#58c8ff' },
  { id: 'cyan', mult: 10, rebirths: 4, color: '#14c4ff', water: '#8ee7ff' },
  { id: 'pink', mult: 20, rebirths: 6, color: '#f43fe0', water: '#8ee7ff' },
  { id: 'golden', mult: 25, price: 25000, color: '#ffc21c', water: '#ffe680', name: 'GOLDEN SLIDE', crown: true },
  { id: 'admin', mult: 100, price: 90000, color: '#e81b2a', water: '#ff3a52', name: 'ADMIN', arch: true },
  // World slides, in that world's lobby: the free one opens with the world, the other is bought.
  { id: 'frost', mult: 250, world: 2, color: '#5fc8ff', water: '#dff6ff', name: 'FROST SLIDE', side: -1 },
  { id: 'aurora', mult: 700, world: 2, price: 2500000, color: '#7a5cff', water: '#9fe8ff', name: 'AURORA SLIDE', side: 1, crown: true },
  { id: 'dune', mult: 2500, world: 3, color: '#ffb43a', water: '#ffe08a', name: 'DUNE SLIDE', side: -1 },
  { id: 'mirage', mult: 8000, world: 3, price: 60000000, color: '#ff5a1f', water: '#ffc07a', name: 'MIRAGE SLIDE', side: 1, crown: true },
]

// Tubes: the equipped one adds `slide` per training gain. Kinds are model recipes (models.js).
export const TUBES = [
  { id: 'orange', name: 'Orange Ring', slide: 1, price: 0, kind: 'ring', colors: ['#ff9a1f', '#ffd34a'] },
  { id: 'stripe', name: 'Pool Stripe', slide: 3, price: 10, kind: 'stripe', colors: ['#2ab8ff', '#ffffff'] },
  { id: 'lifesaver', name: 'Lifesaver', slide: 5, price: 20, kind: 'stripe', colors: ['#ff3043', '#ffffff'] },
  { id: 'duck', name: 'Ducky', slide: 12, price: 40, kind: 'duck', colors: ['#ffd81c', '#ff8a00'] },
  { id: 'donut', name: 'Sprinkle Donut', slide: 30, price: 150, kind: 'donut', colors: ['#ff8fd0', '#c98a4e'] },
  { id: 'melon', name: 'Watermelon', slide: 75, price: 500, kind: 'melon', colors: ['#ff4f6a', '#36c84a'] },
  { id: 'flamingo', name: 'Flamingo', slide: 180, price: 1500, kind: 'flamingo', colors: ['#ff7ad0', '#ffb3e6'] },
  { id: 'shark', name: 'Shark', slide: 450, price: 5000, kind: 'shark', colors: ['#2e9cff', '#e9f6ff'] },
  { id: 'unicorn', name: 'Unicorn', slide: 1100, price: 15000, kind: 'unicorn', colors: ['#ffffff', '#ff7ad9'] },
  { id: 'lemon', name: 'Golden Lemon', slide: 2600, price: 45000, kind: 'ring', colors: ['#ffe21c', '#fff6a0'], shine: true },
  // The limited one on its own purple tower ("BEST IN WORLD").
  { id: 'galaxy', name: 'Galaxy Tube', slide: 4400, price: 75000, kind: 'galaxy', colors: ['#7a3cff', '#28e0ff'], limited: true, stock: 999 },
]

// Pets: `mult` multiplies slide gains (equipped pets add their (mult - 1) together).
export const PETS = {
  dog: { name: 'Doggy', mult: 1.1, look: { body: '#d79a5c', ear: 'flop', accent: '#7a4a24' } },
  cat: { name: 'Kitty', mult: 1.15, look: { body: '#ffb347', ear: 'point', accent: '#ffffff' } },
  bunny: { name: 'Bunny', mult: 1.25, look: { body: '#f4f4f4', ear: 'long', accent: '#ffb6c8' } },
  bear: { name: 'Bear', mult: 1.5, look: { body: '#8a5a33', ear: 'round', accent: '#c9925c' } },
  fox: { name: 'Fox', mult: 1.6, look: { body: '#ff7a1f', ear: 'point', accent: '#ffffff' } },
  panda: { name: 'Panda', mult: 1.8, look: { body: '#ffffff', ear: 'round', accent: '#222222', patches: true } },
  piggy: { name: 'Piggy', mult: 2.1, look: { body: '#ff9ec4', ear: 'point', accent: '#ff6fa8', snout: true } },
  frog: { name: 'Froggy', mult: 2.6, look: { body: '#47d64a', ear: 'eyes', accent: '#c6ff7a' } },
  penguin: { name: 'Penguin', mult: 3, look: { body: '#2a3348', ear: 'none', accent: '#ffffff', beak: true } },
  owl: { name: 'Owl', mult: 3.5, look: { body: '#9b6a3f', ear: 'tuft', accent: '#ffe0a8', beak: true, wings: true } },
  tiger: { name: 'Tiger', mult: 4.2, look: { body: '#ff9a1f', ear: 'round', accent: '#1f1f1f', stripes: true } },
  bat: { name: 'Bat', mult: 5.5, look: { body: '#3b2a55', ear: 'point', accent: '#a56cff', wings: true } },
  unicorn: { name: 'Unicorn', mult: 7, look: { body: '#ffffff', ear: 'point', accent: '#ff7ad9', horn: true } },
  dragon: { name: 'Dragon', mult: 9, look: { body: '#2fd06a', ear: 'horns', accent: '#ffd21c', wings: true } },
  phoenix: { name: 'Phoenix', mult: 12, look: { body: '#ff4a1f', ear: 'tuft', accent: '#ffd21c', wings: true, beak: true, glow: true } },
  rainbowCat: { name: 'Rainbow Cat', mult: 18, look: { body: 'rainbow', ear: 'point', accent: '#ffffff', glow: true } },
  angel: { name: 'Angel Cube', mult: 13, look: { body: '#ffffff', ear: 'none', accent: '#bfe8ff', wings: true, cube: true, glow: true } },
  // Daily Reward exclusives (DAILY): never hatch from an egg.
  frozenShark: { name: 'Frozen Shark', mult: 6, rarity: 4, exclusive: true, look: { body: '#9fe4ff', ear: 'none', accent: '#ffffff', fin: true, glow: true } },
  fairy: { name: 'Fairy', mult: 15, rarity: 5, exclusive: true, look: { body: '#9b5cff', ear: 'point', accent: '#ff9ee8', wings: true, spikes: true, glow: true } },
}
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic']
export const RARITY_COLORS = ['#cfd6e4', '#5ee26b', '#3aa8ff', '#b05cff', '#ffc21c', '#ff4fd8']

// Eggs, west to east along the plaza. odds: [pet, chance %, rarity index].
export const EGGS = [
  { id: 'common', name: 'Common Egg', price: 50, color: '#f4f8ff', odds: [['dog', 40, 0], ['cat', 30, 0], ['bunny', 20, 1], ['bear', 10, 2]] },
  { id: 'uncommon', name: 'Uncommon Egg', price: 500, color: '#3ee04a', odds: [['fox', 40, 1], ['panda', 30, 1], ['piggy', 20, 2], ['frog', 10, 3]] },
  { id: 'rare', name: 'Rare Egg', price: 4000, color: '#1f5cff', odds: [['penguin', 40, 2], ['owl', 30, 2], ['tiger', 20, 3], ['bat', 10, 4]] },
  { id: 'rainbow', name: 'Rainbow Egg', price: 15000, color: 'rainbow', odds: [['unicorn', 50, 3], ['dragon', 30, 4], ['phoenix', 15, 4], ['rainbowCat', 5, 5]] },
]
// The "BEST IN GAME" pet on its own pedestal behind the eggs.
export const BEST_PET = { pet: 'angel', price: 250000, stock: 999, sold: 56, rarity: 5 }
export const PET_SLOTS = 3 // equipped at once (+1 with the shop's pass, + the slots bought below)
export const PET_INVENTORY = 200
// The Pets window's "+" button: each extra equip slot costs the next price (Wins).
export const PET_SLOT_PRICES = [2500, 10000, 40000, 150000, 500000]

// Trails: a ribbon behind the player; the equipped one multiplies every Win (`wins`).
// `price` in Wins; `daily` ones only come from the Daily Reward. Thumbnails: a black tube in a
// swoosh of the trail's colours.
export const TRAILS = [
  { id: 'none', name: 'No Trail', rarity: 0, wins: 1, price: 0, colors: null },
  { id: 'blueRaspberry', name: 'Blue Raspberry', rarity: 0, wins: 1.2, price: 750, colors: ['#3fd0ff', '#1f6bff'] },
  { id: 'lime', name: 'Lime', rarity: 1, wins: 1.3, price: 3000, colors: ['#d4ff3a', '#2fe05a'] },
  { id: 'bubblegum', name: 'Bubblegum', rarity: 2, wins: 1.4, price: 9000, colors: ['#ff8fd8', '#ff3fa8'] },
  { id: 'cherry', name: 'Cherry', rarity: 2, wins: 1.6, price: 20000, colors: ['#ff5a6a', '#c8102e'] },
  { id: 'peppermint', name: 'Peppermint', rarity: 3, wins: 2.5, price: 60000, colors: ['#ffffff', '#ff2a3a'] },
  { id: 'mango', name: 'Mango', rarity: 3, wins: 2, price: 0, daily: true, colors: ['#ffe03a', '#ff7a1a'] },
  { id: 'galaxy', name: 'Galaxy', rarity: 4, wins: 5, price: 250000, colors: ['#c64fff', '#3a1fff'] },
  { id: 'rainbow', name: 'Rainbow', rarity: 5, wins: 10, price: 900000, colors: 'rainbow' },
]

// Crate Tubes (Inventory "Crate Tubes"): only from Tube Crates in the Shop. Each adds `best`% of
// the best shop tube the player owns to every training gain. Model: buildTube kind 'critter'
// (a ring with an animal head; `parts` picks ears / wings / fin ...).
export const CRATE_TUBES = [
  { id: 'lilyFrog', name: 'Lily Frog Float', best: 120, kind: 'critter', colors: ['#5fe05a', '#c8ff7a'], parts: { eyesTop: true } },
  { id: 'bumbleBee', name: 'Bumble Bee Tube', best: 130, kind: 'critter', colors: ['#ffd21c', '#2a2420'], parts: { stripes: true, wings: true, antennae: true } },
  { id: 'seaTurtle', name: 'Sea Turtle Float', best: 150, kind: 'critter', colors: ['#2fc28a', '#c89a4a'], parts: { shell: true } },
  { id: 'panda', name: 'Panda Float', best: 175, kind: 'critter', colors: ['#ffffff', '#222222'], parts: { ears: 'round', patches: true } },
  { id: 'crab', name: 'Crab Float', best: 200, kind: 'critter', colors: ['#ff4a3a', '#ffb0a0'], parts: { claws: true, eyesTop: true } },
  { id: 'orca', name: 'Orca Float', best: 250, kind: 'critter', colors: ['#20242e', '#ffffff'], parts: { fin: true } },
  { id: 'snowflake', name: 'Snowflake Float', best: 300, kind: 'critter', colors: ['#bfeeff', '#ffffff'], parts: { flakes: true }, glow: true },
  { id: 'octopus', name: 'Octopus Float', best: 300, kind: 'critter', colors: ['#a04cff', '#ff8fe0'], parts: { tentacles: true } },
  { id: 'frostPegasus', name: 'Frost Pegasus', best: 400, kind: 'critter', colors: ['#dff6ff', '#7fd8ff'], parts: { ears: 'point', wings: true, mane: true }, glow: true },
  { id: 'pegasus', name: 'Pegasus Float', best: 400, kind: 'critter', colors: ['#ffffff', '#ffd84a'], parts: { ears: 'point', wings: true, mane: true } },
  { id: 'phoenix', name: 'Phoenix Float', best: 500, kind: 'critter', colors: ['#ff5a1f', '#ffd21c'], parts: { wings: true, crest: true, beak: true }, glow: true },
  { id: 'lavaDragon', name: 'Lava Dragon Float', best: 750, kind: 'critter', colors: ['#d42a00', '#ffb21c'], parts: { horns: true, wings: true }, glow: true },
  { id: 'auroraDragon', name: 'Aurora Dragon', best: 800, kind: 'critter', colors: ['#2fffc8', '#a05cff'], parts: { horns: true, wings: true }, glow: true },
  { id: 'galaxyDragon', name: 'Galaxy Dragon Float', best: 1000, kind: 'critter', colors: ['#5a2cff', '#ff4fd8'], parts: { horns: true, wings: true, stars: true }, glow: true },
]
// Tube Crates (Shop): Wins price and odds [crate tube id, weight].
export const TUBE_CRATES = [
  { id: 'beach', name: 'Beach Crate', price: 5000, color: '#3fb8ff', odds: [['lilyFrog', 40], ['bumbleBee', 30], ['seaTurtle', 20], ['panda', 8], ['crab', 2]] },
  { id: 'ocean', name: 'Ocean Crate', price: 40000, color: '#1f5cff', odds: [['panda', 30], ['crab', 28], ['orca', 22], ['snowflake', 12], ['octopus', 8]] },
  { id: 'mythic', name: 'Mythic Crate', price: 300000, color: '#c040ff', odds: [['frostPegasus', 30], ['pegasus', 30], ['phoenix', 22], ['lavaDragon', 10], ['auroraDragon', 6], ['galaxyDragon', 2]] },
]

// Shop. Passes are permanent; packs give slide at once (the three HUD buttons).
export const SHOP = {
  passes: [
    { id: 'x2slide', name: '2x Slide', desc: 'Double slide from training, forever', price: 1500 },
    { id: 'x2wins', name: '2x Wins', desc: 'Double wins from every slide', price: 5000 },
    { id: 'petslot', name: '+1 Pet Slot', desc: 'Equip one more pet', price: 8000 },
    { id: 'luck', name: 'Lucky Hatch', desc: 'Rare pets hatch twice as often', price: 12000 },
  ],
  packs: [
    { id: 'pack1', slide: 11000, price: 300, style: 'green' },
    { id: 'pack2', slide: 22000, price: 550, style: 'pink' },
    { id: 'pack3', slide: 44000, price: 1000, style: 'rainbow' },
  ],
}

// Winter Pass: tiers of free rewards, pass xp from training and runs.
export const PASS = {
  xpPerTier: 120,
  xpPerTick: 1,
  xpPerRun: 15,
  tiers: 20,
  // Reward for tier i (1-based): cycles through these kinds.
  rewardCycle: ['wins', 'slide', 'wins', 'egg', 'slide'],
}

// Daily Reward (calendar button): a 7-day calendar on the server's clock (one more day unlocks
// each new UTC day you play). Day 7 is the big card. Reward types: wins, rebirths, egg (a free
// hatch), pet (an exclusive PETS id), slot (+1 pet equip slot), trail (an exclusive TRAILS id).
// "CLAIM ALL" unlocks and claims every day left now, for skipPerDay Wins per locked day (at
// least, it grows with progress: skipShare x the player's scaled Wins).
export const DAILY = {
  days: [
    { type: 'egg', egg: 'common', title: 'Common Egg' },
    { type: 'pet', pet: 'frozenShark', title: 'Frozen Shark Pet', tag: 'OP' },
    { type: 'slot', n: 1, title: '+1 Pet Equip Slot' },
    { type: 'trail', trail: 'mango', title: 'Mango Trail' },
    { type: 'wins', n: 250, title: '+250 Wins' },
    { type: 'rebirths', n: 3, title: '+3 Rebirths' },
    { type: 'pet', pet: 'fairy', title: 'Fairy Pet', tag: '[EXCLUSIVE]', big: true },
  ],
  skipPerDay: 3000,
  skipShare: 0.6,
}

// Playtime Rewards (Gifts button): gift i opens after `min` minutes played this round (the clock
// is saved, so it carries over between sessions); once all are claimed a new round starts.
// `tag` is the ribbon, `big` the wide bottom cards (count = gift boxes drawn). "CLAIM ALL!"
// skips the timers left for perMin Wins per minute (at least; grows with progress).
export const GIFTS = {
  list: [
    { min: 1, reward: { type: 'wins', n: 40 } },
    { min: 2, reward: { type: 'slide', n: 2000 } },
    { min: 3, reward: { type: 'egg', egg: 'common' } },
    { min: 4, reward: { type: 'wins', n: 120 } },
    { min: 8, reward: { type: 'slide', n: 9000 } },
    { min: 14, reward: { type: 'egg', egg: 'uncommon' } },
    { min: 21, reward: { type: 'wins', n: 900 }, tag: 'OP!' },
    { min: 31, reward: { type: 'egg', egg: 'rare' }, tag: 'ULTRA OP!' },
    { min: 41, reward: { type: 'bundle', items: [{ type: 'wins', n: 3000 }, { type: 'slide', n: 60000 }] }, tag: 'MEGA OP!', big: 2 },
    { min: 56, reward: { type: 'bundle', items: [{ type: 'egg', egg: 'rainbow' }, { type: 'wins', n: 6000 }, { type: 'slide', n: 150000 }] }, tag: 'SUPER OP!', big: 3 },
  ],
  perMin: 60,
  skipShare: 0.08,
}

// Settings window switches (saved with the progress). FOV Shake = speed FOV + camera shake on
// the slide; Pop Ups = floating "+N" texts and info toasts; Vibration = haptics on touch devices.
export const GAME_SETTINGS = [
  { key: 'music', name: 'Music' },
  { key: 'sfx', name: 'Sound Effects' },
  { key: 'fovShake', name: 'FOV Shake' },
  { key: 'popups', name: 'Pop Ups' },
  { key: 'vibration', name: 'Vibration' },
]

// The "Reward" chest (top right): one free reward every `every` s, scaled to progress.
export const REWARD = { every: 300, winsMin: 30, slideShare: 0.15 }

// The golden key event: spawns every [min, max] s, worth `wins` x progress.
export const GOLDEN_KEY = { every: [150, 260], life: 90, winsMin: 100, slideShare: 0.25 }

// Leaderboards refresh countdown, s.
export const BOARDS = { refresh: 90, rows: 8 }

// UI juice (juice.js).
export const JUICE = { coins: 16, stars: 18, sparks: 12, big: 40, touchScale: 0.55, cascade: 28 }

// --- Audio (audio/) -------------------------------------------------------------------
export const AUDIO = {
  volume: 0.8,
  storageKey: 'tube-slide.sound',
  buses: { ui: 0.8, sfx: 0.9, amb: 0.5, engine: 0.6, music: 0.42 },
  duck: 0.55,
  maxVoices: 48,
  maxVoicesTouch: 24,
  latency: 0.04,
  latencyTouch: 0.07,
  lead: 0.02,
  reverb: { seconds: 1.6, preDelay: 0.012, early: [[17, 0.45], [29, 0.3], [43, 0.22], [67, 0.16], [91, 0.1]], decay: 1.2, tail: 0.16, darken: 1.6, send: 0.8 },
  // lookahead: s of notes queued ahead of the clock, so a busy frame (a world being built,
  // key chunks at top speed) never leaves the music with a gap.
  music: { bpm: 112, lookahead: 0.3, tick: 0.025 },
  ambience: { birdsEvery: [4, 11], gullEvery: [14, 30], jetsNear: 18, portalNear: 14 },
}

// Rewarded ad in the Shop (Boxity plays it): at least this many Wins, more for rich players.
export const AD_REWARD_WINS = 500
