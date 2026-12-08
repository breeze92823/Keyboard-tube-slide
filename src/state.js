// The player's progress and every rule of the economy. One plain object (`S`); the UI listens
// with on(). Where it is saved is net.js's business: snapshot() is what gets saved (the server's
// PlayerDoc for signed-in players, the browser save otherwise) and hydrate() loads one back.
// Every purchase spends Wins (there is no premium currency in this game).
import {
  BEST_PET, CRATE_TUBES, DAILY, ECON, EGGS, GAME_SETTINGS, GIFTS, PASS, PET_INVENTORY, PET_SLOT_PRICES, PET_SLOTS, PETS, REWARD, SHOP, SLIDES,
  TRAILS, TUBE_CRATES, TUBES, WORLDS, OFFLINE,
} from './config.js'

const fresh = () => ({
  v: 2,
  wins: 0,
  slide: 0,
  rebirths: 0,
  level: 1,
  xp: 0,
  passXp: 0,
  passClaimed: [],
  tube: 'orange',
  tubesOwned: ['orange'], // shop tubes and crate tubes
  slidesOwned: [],
  trail: 'none',
  trailsOwned: ['none'],
  passes: {},
  pets: [], // { uid, id, eq }
  nextUid: 1,
  discovered: {},
  petSlotsBought: 0, // the Pets window's "+" button
  bonusSlots: 0, // equip slots from rewards (Daily day 3)
  galaxySold: 0,
  bestSold: 0,
  dailyLocal: { day: 0, last: -1, claimed: [] }, // the calendar when no server keeps it (guests)
  giftTime: 0, // s played this Playtime Rewards round
  giftsClaimed: [],
  rewardAt: REWARD.every, // playtime s when the Reward chest is next ready
  playtime: 0, // s, all sessions
  bestDistance: 0, // World 1's best run (the leaderboard)
  worldBest: [0, 0], // best runs in Worlds 2 and 3
  worldsUnlocked: 1, // worlds opened by flying through the end portals (1..WORLDS.length)
  reached: [0, 0, 0], // furthest section ever entered per world (first-reach rewards)
  introSeen: false, // the first-join cutscene has played
  runs: 0,
  totalWins: 0,
  autoslide: false,
  settings: Object.fromEntries(GAME_SETTINGS.map((s) => [s.key, true])),
})

export const S = fresh()
export const session = { time: 0 } // s played this session

// --- Saving ----------------------------------------------------------------------------
// The saved fields (the server's PlayerDoc, sanitize.ts in the backend).
const SAVED = [
  'wins', 'slide', 'totalWins', 'rebirths', 'level', 'xp', 'passXp', 'passClaimed', 'tube', 'tubesOwned', 'slidesOwned', 'trail', 'trailsOwned',
  'passes', 'discovered', 'pets', 'nextUid', 'petSlotsBought', 'bonusSlots', 'galaxySold', 'bestSold', 'giftTime', 'giftsClaimed', 'rewardAt',
  'playtime', 'bestDistance', 'runs', 'autoslide', 'settings', 'worldBest', 'worldsUnlocked', 'reached', 'introSeen',
]
// The browser save also keeps the local daily calendar and when it was written (offline rewards
// for guests; the server keeps both otherwise).
export function snapshot(local = false) {
  const out = { v: 2 }
  for (const k of SAVED) out[k] = S[k]
  if (local) {
    out.dailyLocal = S.dailyLocal
    out.seenAt = Date.now()
  }
  return JSON.parse(JSON.stringify(out))
}
// Loads a save (a server doc or the browser save; null = a fresh player) over the current state.
export function hydrate(doc) {
  const f = fresh()
  const d = doc && typeof doc === 'object' ? doc : {}
  for (const k of Object.keys(f)) S[k] = d[k] !== undefined && d[k] !== null ? d[k] : f[k]
  // Old browser saves (v1): numeric volume levels, slide-bonus trails.
  const st = { ...f.settings }
  for (const [k, v] of Object.entries(d.settings ?? {})) if (k in st) st[k] = typeof v === 'number' ? v > 0 : !!v
  S.settings = st
  if (!S.dailyLocal || typeof S.dailyLocal !== 'object') S.dailyLocal = f.dailyLocal
  // Saves from before the worlds: a player who has already played has seen enough of the park
  // to skip the intro, and the sections they had already passed don't pay out again.
  if (d.introSeen === undefined && (S.runs > 0 || S.playtime > 300)) S.introSeen = true
  if (d.reached === undefined && S.bestDistance > 0) S.reached = [WORLDS[0].sections.filter((x) => x.start <= S.bestDistance).length - 1, 0, 0]
  validate()
  // Everything drawn from the save refreshes (worn tube, trail, pets, slides, HUD, windows).
  for (const kind of ['load', 'tubes', 'trails', 'pets', 'slides', 'settings', 'autoslide', 'daily']) emit(kind)
}
// Drops what no longer exists (tubes, trails, pets, passes) so an old save always loads.
function validate() {
  S.tubesOwned = [...new Set(S.tubesOwned.filter((id) => allTubeDef(id)))]
  if (!S.tubesOwned.includes('orange')) S.tubesOwned.unshift('orange')
  if (!S.tubesOwned.includes(S.tube)) S.tube = 'orange'
  S.trailsOwned = [...new Set(S.trailsOwned.filter((id) => TRAILS.some((t) => t.id === id)))]
  if (!S.trailsOwned.includes('none')) S.trailsOwned.unshift('none')
  if (!S.trailsOwned.includes(S.trail)) S.trail = 'none'
  S.pets = S.pets.filter((p) => p && PETS[p.id] && Number.isInteger(p.uid))
  S.nextUid = Math.max(S.nextUid, ...S.pets.map((p) => p.uid + 1), 1)
  while (equippedPets().length > petSlots()) equippedPets().at(-1).eq = false
  S.passes = Object.fromEntries(Object.entries(S.passes).filter(([k, v]) => v && SHOP.passes.some((p) => p.id === k)))
  S.level = Math.max(1, Math.floor(S.level))
  S.worldsUnlocked = Math.min(WORLDS.length, Math.max(1, Math.floor(Number(S.worldsUnlocked) || 1)))
  S.worldBest = WORLDS.slice(1).map((_, i) => Math.max(0, Number(S.worldBest?.[i]) || 0))
  S.reached = WORLDS.map((w, i) => Math.min(w.sections.length - 1, Math.max(0, Math.floor(Number(S.reached?.[i]) || 0))))
  S.introSeen = S.introSeen === true
}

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
}

// --- Lookups ---------------------------------------------------------------------------
export const crateTubeDef = (id) => CRATE_TUBES.find((t) => t.id === id)
export const allTubeDef = (id) => TUBES.find((t) => t.id === id) ?? crateTubeDef(id)
export const tubeDef = (id = S.tube) => allTubeDef(id) ?? TUBES[0]
export const trailDef = (id = S.trail) => TRAILS.find((t) => t.id === id) ?? TRAILS[0]
export const eggDef = (id) => EGGS.find((e) => e.id === id)
export const petSlots = () => PET_SLOTS + (S.passes.petslot ? 1 : 0) + S.petSlotsBought + S.bonusSlots
export const equippedPets = () => S.pets.filter((p) => p.eq)
// A pet kind's rarity index (RARITY): from the egg that hatches it, or its own.
export function petRarity(id) {
  if (PETS[id]?.rarity != null) return PETS[id].rarity
  if (id === BEST_PET.pet) return BEST_PET.rarity
  for (const e of EGGS) for (const [p, , r] of e.odds) if (p === id) return r
  return 0
}
// Best shop tube owned: crate tubes add a share of it.
export const bestShopSlide = () => Math.max(1, ...TUBES.filter((t) => S.tubesOwned.includes(t.id)).map((t) => t.slide))
export const tubeSlide = (def = tubeDef()) => (def.best ? Math.max(1, Math.round((bestShopSlide() * def.best) / 100)) : def.slide)

// --- Multipliers ---------------------------------------------------------------------------
export function petMultiplier() {
  let m = 1
  for (const p of equippedPets()) m += (PETS[p.id]?.mult ?? 1) - 1
  return m
}
// Boxity event knobs (the server relays them, net.js): reward multipliers and movement.
export const knobs = { winsMultiplier: 1, slideMultiplier: 1, xpMultiplier: 1, moveSpeed: 1, jumpPower: 1 }
const KNOB_RANGE = { winsMultiplier: [1, 3], slideMultiplier: [1, 3], xpMultiplier: [1, 3], moveSpeed: [0.8, 1.4], jumpPower: [0.8, 1.4] }
export function setKnobs(values) {
  for (const [k, [min, max]] of Object.entries(KNOB_RANGE)) {
    const v = Number(values?.[k])
    knobs[k] = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 1
  }
  emit('knobs', knobs)
}
export let friends = 0
export function setFriends(n) {
  if (n === friends) return
  friends = n
  emit('friends', n)
}
export const friendBoost = () => friends * ECON.friendBoost
export const rebirthMult = (r = S.rebirths) => 1 + r * ECON.rebirthBonus
// Everything that scales slide gains (the "x4 Multiplier" on the HUD, before the pad).
export function slideMultiplier() {
  return (1 + (S.level - 1) * ECON.levelBonus) * rebirthMult() * petMultiplier() * (S.passes.x2slide ? 2 : 1) * (1 + friendBoost()) * knobs.slideMultiplier
}
export const winsMultiplier = () => (S.passes.x2wins ? 2 : 1) * (1 + S.rebirths * ECON.rebirthWins) * trailDef().wins * (1 + friendBoost()) * knobs.winsMultiplier
export const gainPerTick = (padMult) => Math.max(1, Math.round(tubeSlide() * padMult * slideMultiplier()))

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
  if (n > 0) S.totalWins += n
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
  n *= knobs.xpMultiplier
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
// Needs a level; resets level, xp and Slide; Wins, tubes, pets and trails stay.
export const rebirthLevel = (r = S.rebirths) => ECON.rebirthLevel + ECON.rebirthLevelStep * r
export const rebirthProgress = () => Math.min(1, S.level / rebirthLevel())
export const rebirthSkipCost = (r = S.rebirths) => Math.round(ECON.rebirthSkipBase * Math.pow(ECON.rebirthSkipGrowth, r) / 50) * 50
function doRebirth(n = 1) {
  S.slide = 0
  S.level = 1
  S.xp = 0
  S.rebirths += n
  emit('rebirth', S.rebirths)
}
export function rebirth() {
  if (S.level < rebirthLevel()) return false
  doRebirth()
  return true
}
export function skipRebirth() {
  if (!spend(rebirthSkipCost())) return false
  doRebirth()
  return true
}

// --- Training slides -------------------------------------------------------------------------
export function slideUnlocked(def) {
  if (def.world && S.worldsUnlocked < def.world) return false
  if (def.price) return S.slidesOwned.includes(def.id)
  return S.rebirths >= (def.rebirths ?? 0)
}
export function buySlide(def) {
  if (!def.price || S.slidesOwned.includes(def.id) || (def.world && S.worldsUnlocked < def.world) || !spend(def.price)) return false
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
// Equips the owned tube with the most Slide per gain.
export function equipBestTube() {
  const best = S.tubesOwned.map(allTubeDef).filter(Boolean).sort((a, b) => tubeSlide(b) - tubeSlide(a))[0]
  return best ? equipTube(best.id) : false
}

// Tube Crates: one roll per opening. A crate tube you already own pays back dupShare of the price.
export const CRATE_DUP_SHARE = 0.35
export function openCrate(crateId) {
  const crate = TUBE_CRATES.find((c) => c.id === crateId)
  if (!crate || !spend(crate.price)) return null
  let x = Math.random() * crate.odds.reduce((a, [, w]) => a + w, 0)
  let id = crate.odds.at(-1)[0]
  for (const [t, w] of crate.odds) {
    x -= w
    if (x <= 0) {
      id = t
      break
    }
  }
  const dup = S.tubesOwned.includes(id)
  if (dup) addWins(crate.price * CRATE_DUP_SHARE)
  else S.tubesOwned.push(id)
  // A better tube goes on at once.
  if (!dup && tubeSlide(crateTubeDef(id)) > tubeSlide()) S.tube = id
  emit('tubes', id)
  return { id, dup, refund: dup ? Math.round(crate.price * CRATE_DUP_SHARE) : 0 }
}

// --- Trails ------------------------------------------------------------------------------
export function buyTrail(def) {
  if (def.daily || S.trailsOwned.includes(def.id) || !spend(def.price)) return false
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
  const weights = egg.odds.map(([, w], i) => (lucky && i >= 2 ? w * 2 : w))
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
  else if (eq.length) {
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
// The "+" next to the equipped count: the next equip slot, or null when all are bought.
export const nextSlotPrice = () => PET_SLOT_PRICES[S.petSlotsBought] ?? null
export function buyPetSlot() {
  const price = nextSlotPrice()
  if (price == null || !spend(price)) return false
  S.petSlotsBought++
  emit('pets')
  return true
}

// --- Rewards (pass, daily, gifts, reward chest, golden key) --------------------------------------
// A reward: { type: 'wins' | 'slide' | 'rebirths' | 'slot', n } | { type: 'egg', egg } |
// { type: 'pet', pet } | { type: 'trail', trail } | { type: 'bundle', items: [reward...] }.
// grant() returns what the UI shows: { pets: [{ pet, rarity, egg }], text: [lines] }.
export const TRAIL_DUP_WINS = 2500
export function grant(r, out = { pets: [], text: [] }) {
  if (r.type === 'wins') {
    const n = r.n * knobs.winsMultiplier
    addWins(n)
    out.text.push(`+${fmt(n)} Wins`)
  } else if (r.type === 'slide') {
    addSlide(r.n)
    out.text.push(`+${fmt(r.n)} Slide`)
  } else if (r.type === 'rebirths') {
    S.rebirths += r.n
    emit('rebirth', S.rebirths)
    out.text.push(`+${r.n} Rebirths`)
  } else if (r.type === 'slot') {
    S.bonusSlots += r.n
    emit('pets')
    out.text.push(`+${r.n} Pet Equip Slot`)
  } else if (r.type === 'egg') {
    const p = freeEgg(r.egg)
    if (p) out.pets.push({ ...p, egg: r.egg })
    out.text.push(p ? `${PETS[p.pet].name}!` : 'Pet inventory full!')
  } else if (r.type === 'pet') {
    if (petSpace() > 0) {
      addPet(r.pet)
      emit('pets')
      out.pets.push({ pet: r.pet, rarity: petRarity(r.pet) })
      out.text.push(`${PETS[r.pet].name} Pet!`)
    } else out.text.push('Pet inventory full!')
  } else if (r.type === 'trail') {
    const def = trailDef(r.trail)
    if (S.trailsOwned.includes(def.id)) {
      addWins(TRAIL_DUP_WINS)
      out.text.push(`+${fmt(TRAIL_DUP_WINS)} Wins (trail owned)`)
    } else {
      S.trailsOwned.push(def.id)
      S.trail = def.id
      emit('trails', def.id)
      out.text.push(`${def.name} Trail!`)
    }
  } else if (r.type === 'bundle') for (const it of r.items) grant(it, out)
  return out
}
const fmt = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : String(Math.round(n)))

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
  const out = grant(passReward(tier))
  emit('pass', tier)
  return out
}
export const unclaimedPass = () => {
  let n = 0
  for (let t = 1; t <= passTier(); t++) if (!S.passClaimed.includes(t)) n++
  return n
}

// --- Daily Reward ----------------------------------------------------------------------------
// The calendar lives on the server for signed-in players (net.js installs a provider); without
// one it runs here on this device's clock with the same rules (backend daily.ts): each new UTC
// day unlocks one more day (up to 7); once all 7 are claimed the next day starts over at day 1.
// view() -> { unlocked, claimed: [0-based], nextAt (ms), server }
// claim(i) -> Promise<{ ok, reason? }>; skip() -> Promise<{ ok, days: [i...] }>
const DAY_MS = 86_400_000
const DAYS = DAILY.days.length
const utcDay = (ms = Date.now()) => Math.floor(ms / DAY_MS)
function rollLocal() {
  const s = S.dailyLocal
  const today = utcDay()
  if (s.last >= today) return
  if (s.day === 0 || s.claimed.length >= DAYS) {
    s.day = 1
    s.claimed = []
  } else s.day = Math.min(DAYS, s.day + 1)
  s.last = today
}
const localDaily = {
  view() {
    rollLocal()
    return { unlocked: S.dailyLocal.day, claimed: [...S.dailyLocal.claimed], nextAt: (utcDay() + 1) * DAY_MS, server: false }
  },
  async claim(i) {
    rollLocal()
    const s = S.dailyLocal
    if (i >= s.day || s.claimed.includes(i)) return { ok: false, reason: 'locked' }
    s.claimed.push(i)
    return { ok: true }
  },
  async skip() {
    const s = S.dailyLocal
    const days = []
    for (let i = 0; i < DAYS; i++) if (!s.claimed.includes(i)) days.push(i)
    s.day = DAYS
    s.claimed = [...s.claimed, ...days].sort((a, b) => a - b)
    return { ok: days.length > 0, days }
  },
}
let dailyProvider = localDaily
export function setDailyProvider(p) {
  dailyProvider = p ?? localDaily
  emit('daily')
}
export const dailyView = () => dailyProvider.view()
export const dailyReady = () => {
  const v = dailyView()
  return v.unlocked > v.claimed.length
}
// Locked days left this cycle (the Claim All price counts these).
export const dailyLocked = () => {
  const v = dailyView()
  return DAYS - v.unlocked
}
export const dailySkipCost = () => {
  const locked = DAYS - dailyView().claimed.length
  if (!locked) return 0
  const per = Math.max(DAILY.skipPerDay, scaledWins(0) * DAILY.skipShare)
  return Math.round((dailyLocked() * per) / 50) * 50
}
export async function claimDaily(i) {
  const res = await dailyProvider.claim(i)
  if (!res.ok) return { ok: false, reason: res.reason }
  const out = grant(DAILY.days[i])
  emit('daily', i)
  return { ok: true, ...out }
}
// Pays for the locked days, then claims every day left (refunds if the server says no).
export async function skipDaily() {
  const cost = dailySkipCost()
  if (!spend(cost)) return { ok: false, reason: 'wins', cost }
  const res = await dailyProvider.skip()
  if (!res.ok) {
    addWins(cost)
    S.totalWins -= cost
    return { ok: false, reason: res.reason ?? 'none' }
  }
  const out = { pets: [], text: [] }
  for (const i of res.days) grant(DAILY.days[i], out)
  emit('daily')
  return { ok: true, ...out }
}

// --- Playtime Rewards (gifts) ------------------------------------------------------------------
export const giftLeft = (i) => Math.max(0, GIFTS.list[i].min * 60 - S.giftTime)
export const giftReady = (i) => !S.giftsClaimed.includes(i) && giftLeft(i) <= 0
export const giftsReady = () => GIFTS.list.reduce((n, _, i) => n + (giftReady(i) ? 1 : 0), 0)
function endRoundIfDone() {
  if (S.giftsClaimed.length < GIFTS.list.length) return
  S.giftsClaimed = []
  S.giftTime = 0
}
export function claimGift(i) {
  if (!giftReady(i)) return null
  S.giftsClaimed.push(i)
  const out = grant(GIFTS.list[i].reward)
  endRoundIfDone()
  emit('gifts', i)
  return out
}
// "CLAIM ALL!": free when every gift left is ready, else the minutes left are paid in Wins.
export function giftSkipCost() {
  let mins = 0
  GIFTS.list.forEach((_, i) => {
    if (!S.giftsClaimed.includes(i)) mins += Math.ceil(giftLeft(i) / 60)
  })
  if (!mins) return 0
  const per = Math.max(GIFTS.perMin, scaledWins(0) * GIFTS.skipShare)
  return Math.round((mins * per) / 10) * 10
}
export function claimAllGifts() {
  const cost = giftSkipCost()
  const left = GIFTS.list.map((_, i) => i).filter((i) => !S.giftsClaimed.includes(i))
  if (!left.length || !spend(cost)) return null
  const out = { pets: [], text: [] }
  for (const i of left) {
    S.giftsClaimed.push(i)
    grant(GIFTS.list[i].reward, out)
  }
  endRoundIfDone()
  emit('gifts')
  return out
}

// Wins / slide amounts that keep up with the player (chest, golden key, skip prices).
export const scaledWins = (min) => Math.round(Math.max(min, S.totalWins * 0.04 + S.bestDistance * 0.15))
export const scaledSlide = (share) => Math.round(Math.max(1000, xpNeed(Math.max(S.level, 5)) * 60 * share * rebirthMult()))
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
  S.giftTime += dt
  const before = Math.floor(session.time)
  session.time += dt
  if (Math.floor(session.time) !== before) emit('second')
}

// --- Worlds -------------------------------------------------------------------------------------
// Best run in world wi (0-based; World 1's is bestDistance, the leaderboard's).
export const bestIn = (wi = 0) => (wi === 0 ? S.bestDistance : S.worldBest[wi - 1] ?? 0)
// Furthest section ever entered in world wi.
export const reachedIn = (wi = 0) => S.reached[wi] ?? 0
export function markReached(wi, i) {
  if (i <= reachedIn(wi)) return
  S.reached[wi] = i
  emit('reached', { wi, i })
}
// Opens world n (1-based). True the first time.
export function unlockWorld(n) {
  if (n > WORLDS.length || S.worldsUnlocked >= n) return false
  S.worldsUnlocked = n
  emit('worlds', n)
  emit('slides') // the world's training slides open with it
  return true
}
export function markIntroSeen() {
  if (S.introSeen) return
  S.introSeen = true
  emit('intro')
}

// --- Offline rewards ------------------------------------------------------------------------------
// What `seconds` away are worth (OFFLINE): Slide from the best open training slide, Wins from the
// best run in any open world, an egg after a long break. Scales with the player, like everything.
export function offlineReward(seconds) {
  const s = Math.min(seconds, OFFLINE.maxHours * 3600)
  const pad = bestSlide()?.mult ?? 1
  const slide = Math.round((s / ECON.trainEvery) * gainPerTick(pad) * OFFLINE.slideShare)
  let run = 0
  for (let i = 0; i < Math.min(S.worldsUnlocked, WORLDS.length); i++) run = Math.max(run, WORLDS[i].winsPerM * bestIn(i) * winsMultiplier())
  const wins = Math.max(Math.round(s / 60), Math.round((s / OFFLINE.runEvery) * run * OFFLINE.winsShare))
  const egg = s >= OFFLINE.eggAfter ? (S.worldsUnlocked > 1 ? 'rainbow' : S.bestDistance >= 2300 ? 'rare' : S.bestDistance >= 880 ? 'uncommon' : 'common') : null
  return { seconds: s, slide, wins, egg }
}

// The lane: a finished run pays out (wi: the world it was in).
export function finishRun(distance, wins, wi = 0) {
  S.runs++
  if (wi === 0) {
    if (distance > S.bestDistance) S.bestDistance = distance
  } else if (distance > (S.worldBest[wi - 1] ?? 0)) S.worldBest[wi - 1] = distance
  S.passXp += PASS.xpPerRun
  addWins(wins)
  addXp(ECON.xpPerRun)
  emit('run', { distance, wins, wi })
}

export function setAutoslide(on) {
  S.autoslide = on
  emit('autoslide', on)
}

export function setSetting(key, value) {
  S.settings[key] = value
  emit('settings', key)
}
export const setting = (key) => S.settings[key] !== false

export const worldUnlocked = (n = 2) => S.worldsUnlocked >= n
