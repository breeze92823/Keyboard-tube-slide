// The player's progress and every rule of the economy. One plain object (`S`),
// saved to localStorage a moment after any change; the UI listens with on().
// Every purchase spends Wins (there is no premium currency in this game).
import { BEST_PET, DAILY, ECON, EGGS, GIFTS, PASS, PET_INVENTORY, PET_SLOTS, PETS, REWARD, SHOP, SLIDES, TRAILS, TUBES } from './config.js'

const fresh = () => ({
  v: 1,
  wins: 0,
  slide: 0,
  rebirths: 0,
  level: 1,
  xp: 0,
  passXp: 0,
  passClaimed: [],
  tube: 'orange',
  tubesOwned: ['orange'],
  slidesOwned: [],
  trail: 'none',
  trailsOwned: ['none'],
  passes: {},
  pets: [], // { uid, id, eq }
  nextUid: 1,
  discovered: {},
  galaxySold: 0,
  bestSold: 0,
  daily: { streak: 0, last: '' },
  giftsClaimed: [],
  rewardAt: 0, // playtime s when the Reward chest is next ready
  playtime: 0, // s, all sessions
  bestDistance: 0,
  runs: 0,
  totalWins: 0,
  autoslide: false,
  settings: { music: 0.7, sfx: 0.85 },
})

export const S = load()
export const session = { time: 0 } // s played this session (gifts)

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(ECON.saveKey) ?? 'null')
    if (raw && raw.v === 1) return { ...fresh(), ...raw, settings: { ...fresh().settings, ...raw.settings }, daily: { ...fresh().daily, ...raw.daily } }
  } catch {
    // Corrupt or blocked storage: start fresh.
  }
  const s = fresh()
  s.rewardAt = REWARD.every
  return s
}

let saveTimer = 0
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(ECON.saveKey, JSON.stringify(S))
    } catch {
      // Storage full or blocked: this session only.
    }
  }, 400)
}
window.addEventListener('pagehide', () => {
  try {
    localStorage.setItem(ECON.saveKey, JSON.stringify(S))
  } catch {
    // Ignore.
  }
})

// --- Events ---------------------------------------------------------------------------
const listeners = new Map()
export function on(kind, fn) {
  if (!listeners.has(kind)) listeners.set(kind, new Set())
  listeners.get(kind).add(fn)
  return () => listeners.get(kind).delete(fn)
}
export function emit(kind, data) {
  for (const fn of listeners.get(kind) ?? []) fn(data)
  if (kind !== 'any') for (const fn of listeners.get('any') ?? []) fn(kind, data)
  save()
}

// --- Lookups ---------------------------------------------------------------------------
export const tubeDef = (id = S.tube) => TUBES.find((t) => t.id === id) ?? TUBES[0]
export const trailDef = (id = S.trail) => TRAILS.find((t) => t.id === id) ?? TRAILS[0]
export const eggDef = (id) => EGGS.find((e) => e.id === id)
export const petSlots = () => PET_SLOTS + (S.passes.petslot ? 1 : 0)
export const equippedPets = () => S.pets.filter((p) => p.eq)

// --- Multipliers ---------------------------------------------------------------------------
export function petMultiplier() {
  let m = 1
  for (const p of equippedPets()) m += (PETS[p.id]?.mult ?? 1) - 1
  return m
}
export let friends = 0
export const friendBoost = () => friends * ECON.friendBoost
// Everything that scales slide gains (the "x4 Multiplier" on the HUD, before the pad).
export function slideMultiplier() {
  return (
    (1 + (S.level - 1) * ECON.levelBonus) *
    (1 + S.rebirths * ECON.rebirthBonus) *
    petMultiplier() *
    (S.passes.x2slide ? 2 : 1) *
    (1 + trailDef().bonus) *
    (1 + friendBoost())
  )
}
export const winsMultiplier = () => (S.passes.x2wins ? 2 : 1) * (1 + S.rebirths * 0.25) * (1 + friendBoost())
export const gainPerTick = (padMult) => Math.max(1, Math.round(tubeDef().slide * padMult * slideMultiplier()))

// --- Currency ------------------------------------------------------------------------------
export function canAfford(n) {
  return S.wins >= n
}
export function spend(n) {
  if (S.wins < n) return false
  S.wins -= n
  emit('wins', -n)
  return true
}
export function addWins(n) {
  n = Math.round(n)
  S.wins += n
  S.totalWins += n
  emit('wins', n)
}
export function addSlide(n, xp = 0) {
  S.slide += Math.round(n)
  emit('slide', n)
  if (xp) addXp(xp)
}

// --- Level xp ------------------------------------------------------------------------------
export const xpNeed = (level = S.level) => Math.round(ECON.xpBase * Math.pow(level, ECON.xpPow))
export function addXp(n) {
  S.xp += n
  S.passXp += n * PASS.xpPerTick
  let ups = 0
  while (S.xp >= xpNeed()) {
    S.xp -= xpNeed()
    S.level++
    ups++
  }
  emit('xp', n)
  if (ups) emit('levelUp', S.level)
}

// --- Rebirth ---------------------------------------------------------------------------------
export const rebirthCost = (r = S.rebirths) => Math.round(ECON.rebirthBase * Math.pow(ECON.rebirthGrowth, r))
export const rebirthProgress = () => Math.min(1, S.slide / rebirthCost())
export function rebirth() {
  if (S.slide < rebirthCost()) return false
  S.slide = 0
  S.rebirths++
  emit('rebirth', S.rebirths)
  return true
}

// --- Training slides -------------------------------------------------------------------------
export function slideUnlocked(def) {
  if (def.price) return S.slidesOwned.includes(def.id)
  return S.rebirths >= def.rebirths
}
export function buySlide(def) {
  if (!def.price || S.slidesOwned.includes(def.id) || !spend(def.price)) return false
  S.slidesOwned.push(def.id)
  emit('slides', def.id)
  return true
}
export const bestSlide = () => [...SLIDES].reverse().find(slideUnlocked)

// --- Tubes ---------------------------------------------------------------------------------
export function buyTube(def) {
  if (S.tubesOwned.includes(def.id)) return false
  if (def.limited && S.galaxySold >= def.stock) return false
  if (!spend(def.price)) return false
  S.tubesOwned.push(def.id)
  if (def.limited) S.galaxySold++
  S.tube = def.id
  emit('tubes', def.id)
  return true
}
export function equipTube(id) {
  if (!S.tubesOwned.includes(id) || S.tube === id) return false
  S.tube = id
  emit('tubes', id)
  return true
}

// --- Trails ------------------------------------------------------------------------------
export function buyTrail(def) {
  if (S.trailsOwned.includes(def.id) || !spend(def.price)) return false
  S.trailsOwned.push(def.id)
  S.trail = def.id
  emit('trails', def.id)
  return true
}
export function equipTrail(id) {
  if (!S.trailsOwned.includes(id)) return false
  S.trail = id
  emit('trails', id)
  return true
}

// --- Shop ------------------------------------------------------------------------------------
export function buyPass(def) {
  if (S.passes[def.id] || !spend(def.price)) return false
  S.passes[def.id] = true
  emit('passes', def.id)
  if (def.id === 'petslot') emit('pets')
  return true
}
export function buyPack(def) {
  if (!spend(def.price)) return false
  addSlide(def.slide)
  return true
}

// --- Pets --------------------------------------------------------------------------------------
function rollPet(egg) {
  const lucky = !!S.passes.luck
  const weights = egg.odds.map(([, w, r], i) => (lucky && i >= 2 ? w * 2 : w) * (r >= 0 ? 1 : 1))
  let x = Math.random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < egg.odds.length; i++) {
    x -= weights[i]
    if (x <= 0) return egg.odds[i]
  }
  return egg.odds[egg.odds.length - 1]
}
export function addPet(id) {
  const p = { uid: S.nextUid++, id, eq: false }
  S.pets.push(p)
  S.discovered[id] = true
  // Fill a free slot with it, or swap it in for a weaker one.
  const eq = equippedPets()
  if (eq.length < petSlots()) p.eq = true
  else {
    const worst = eq.reduce((a, b) => (PETS[a.id].mult <= PETS[b.id].mult ? a : b))
    if (PETS[worst.id].mult < PETS[id].mult) {
      worst.eq = false
      p.eq = true
    }
  }
  return p
}
export const petSpace = () => PET_INVENTORY - S.pets.length
// Buys and hatches `count` eggs. Returns [{ pet, rarity }] or a string reason.
export function hatch(eggId, count = 1) {
  const egg = eggDef(eggId)
  if (!egg) return 'No egg'
  count = Math.min(count, Math.floor(S.wins / egg.price))
  if (count < 1) return 'Not enough Wins'
  if (petSpace() < count) return 'Pet inventory full'
  spend(egg.price * count)
  const out = []
  for (let i = 0; i < count; i++) {
    const [id, , rarity] = rollPet(egg)
    addPet(id)
    out.push({ pet: id, rarity })
  }
  emit('pets', out)
  return out
}
export function freeEgg(eggId) {
  const egg = eggDef(eggId)
  if (!egg || petSpace() < 1) return null
  const [id, , rarity] = rollPet(egg)
  addPet(id)
  emit('pets')
  return { pet: id, rarity }
}
export const bestLeft = () => BEST_PET.stock - BEST_PET.sold - S.bestSold
export function buyBest() {
  if (bestLeft() <= 0 || petSpace() < 1 || !spend(BEST_PET.price)) return false
  S.bestSold++
  addPet(BEST_PET.pet)
  emit('pets', [{ pet: BEST_PET.pet, rarity: BEST_PET.rarity }])
  return true
}
export function toggleEquip(uid) {
  const p = S.pets.find((x) => x.uid === uid)
  if (!p) return false
  if (!p.eq && equippedPets().length >= petSlots()) return false
  p.eq = !p.eq
  emit('pets')
  return true
}
export function equipBest() {
  for (const p of S.pets) p.eq = false
  ;[...S.pets].sort((a, b) => PETS[b.id].mult - PETS[a.id].mult).slice(0, petSlots()).forEach((p) => (p.eq = true))
  emit('pets')
}
export function deletePet(uid) {
  const i = S.pets.findIndex((x) => x.uid === uid)
  if (i < 0) return false
  S.pets.splice(i, 1)
  emit('pets')
  return true
}

// --- Rewards (pass, daily, gifts, reward chest, golden key) --------------------------------------
// A reward is { type: 'wins' | 'slide' | 'egg', n?, egg? }; `scaled` ones grow with progress.
export function grant(r) {
  if (r.type === 'wins') addWins(r.n)
  else if (r.type === 'slide') addSlide(r.n)
  else if (r.type === 'egg') return freeEgg(r.egg)
  return null
}
export const passTier = () => Math.min(PASS.tiers, Math.floor(S.passXp / PASS.xpPerTier))
export function passReward(tier) {
  const kind = PASS.rewardCycle[(tier - 1) % PASS.rewardCycle.length]
  if (kind === 'wins') return { type: 'wins', n: Math.round(40 * Math.pow(tier, 1.6)) }
  if (kind === 'slide') return { type: 'slide', n: Math.round(1500 * Math.pow(tier, 1.8)) }
  return { type: 'egg', egg: tier >= 15 ? 'rainbow' : tier >= 9 ? 'rare' : tier >= 4 ? 'uncommon' : 'common' }
}
export function claimPass(tier) {
  if (tier > passTier() || S.passClaimed.includes(tier)) return null
  S.passClaimed.push(tier)
  const r = passReward(tier)
  const pet = grant(r)
  emit('pass', tier)
  return { ...r, pet }
}
export const unclaimedPass = () => {
  let n = 0
  for (let t = 1; t <= passTier(); t++) if (!S.passClaimed.includes(t)) n++
  return n
}

const today = () => new Date().toISOString().slice(0, 10)
export function dailyStatus() {
  const last = S.daily.last
  const t = today()
  if (last === t) return { ready: false, day: S.daily.streak }
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const streak = last === y ? S.daily.streak : 0
  return { ready: true, day: (streak % DAILY.length) + 1, streak }
}
export function claimDaily() {
  const st = dailyStatus()
  if (!st.ready) return null
  S.daily.streak = st.streak + 1
  S.daily.last = today()
  const r = DAILY[st.day - 1]
  const pet = grant(r)
  emit('daily', st.day)
  return { ...r, pet }
}

export const giftReady = (i) => !S.giftsClaimed.includes(i) && session.time >= GIFTS[i].min * 60
export const giftsReady = () => GIFTS.reduce((n, _, i) => n + (giftReady(i) ? 1 : 0), 0)
export function claimGift(i) {
  if (!giftReady(i)) return null
  S.giftsClaimed.push(i)
  const r = GIFTS[i]
  const pet = grant(r)
  emit('gifts', i)
  return { ...r, pet }
}

// Wins / slide amounts that keep up with the player (chest, golden key).
export const scaledWins = (min) => Math.round(Math.max(min, S.totalWins * 0.04 + S.bestDistance * 0.15))
export const scaledSlide = (share) => Math.round(Math.max(1000, rebirthCost() * share))
export const rewardLeft = () => Math.max(0, S.rewardAt - S.playtime)
export function claimReward() {
  if (rewardLeft() > 0) return null
  S.rewardAt = S.playtime + REWARD.every
  const r = Math.random() < 0.5 ? { type: 'wins', n: scaledWins(REWARD.winsMin) } : { type: 'slide', n: scaledSlide(REWARD.slideShare) }
  grant(r)
  emit('reward')
  return r
}

export function tickPlaytime(dt) {
  S.playtime += dt
  const before = Math.floor(session.time)
  session.time += dt
  if (Math.floor(session.time) !== before) emit('second')
}

// The lane: a finished run pays out.
export function finishRun(distance, wins) {
  S.runs++
  if (distance > S.bestDistance) S.bestDistance = distance
  S.passXp += PASS.xpPerRun
  addWins(wins)
  addXp(ECON.xpPerRun)
  emit('run', { distance, wins })
}

export function setAutoslide(on) {
  S.autoslide = on
  emit('autoslide', on)
}

export function setSetting(key, value) {
  S.settings[key] = value
  emit('settings', key)
}

export const worldUnlocked = () => S.slide >= ECON.worldUnlock

// Saves: a sanity check on load (tubes/trails/pets that no longer exist are dropped).
S.tubesOwned = S.tubesOwned.filter((id) => TUBES.some((t) => t.id === id))
if (!S.tubesOwned.includes('orange')) S.tubesOwned.unshift('orange')
if (!S.tubesOwned.includes(S.tube)) S.tube = 'orange'
S.pets = S.pets.filter((p) => PETS[p.id])
if (!TRAILS.some((t) => t.id === S.trail)) S.trail = 'none'
S.passes = Object.fromEntries(Object.entries(S.passes).filter(([k]) => SHOP.passes.some((p) => p.id === k)))
