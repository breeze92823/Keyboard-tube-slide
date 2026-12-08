// Colyseus link to ../Keyboard-tube-slide-backend (room "world").
// Signed-in players' progress lives on the server: on join it answers with `progress` (the saved
// doc -> state.hydrate), `noProgress` (new account, guest or no database: keep the current state
// and save it) or `serverError` (the save could not be read: never overwrite it). From then on
// state.snapshot() is sent as `saveProgress` whenever it changed, at most every NET.saveEvery s,
// and when the tab hides or closes.
// Guests (not signed in to Bloxity), and everyone when no server is reachable, keep their progress
// in this browser instead (localStorage, NET.localSave); it is loaded at start. A guest who signs
// in to a NEW account brings that progress along (noProgress keeps the current state); an account
// that has a save loads it instead. Signing out goes back to the browser's guest save.
// The server also owns the Daily Reward calendar of signed-in players (`daily`, claimDaily /
// dailySkip; installed as state's daily provider), sends the hub's leaderboards and the roster
// (other players in the room = the Friend Boost, drawn by remotePlayers.js). What the others see
// of this player (setPresence) goes out as `pose` / `loadout` / `setAvatar` when it changes.
// Never throws and never blocks play: without a server the game runs on the browser save.
import { Client } from '@colyseus/sdk'
import { DEV_MODE, NET, SERVER_URL } from './config.js'
import { emit, hydrate, setDailyProvider, setFriends, setKnobs, snapshot } from './state.js'
import { authState, canResolveServer, getPfp, getToken, launchRoomId, locateRoom, reportPlayer, resolveServerEndpoint, subscribeAuth, updateRoom } from './bloxity.js'

export const net = { room: null, connected: false, hydrated: false, daily: null, leaderboard: null, localAway: 0 }
// Whether this session's progress lives on the server (offline rewards then come from there).
export const ownsProgress = () => serverOwned

// --- Identity ---------------------------------------------------------------------
// Signed-in players use their Bloxity id; everyone else a per-browser guest id (never saved on
// the server). Dev mode (no SDK) plays as a per-browser dev id so a local server with Mongo keeps
// its progress.
function storedId(key, make) {
  try {
    let id = localStorage.getItem(key)
    if (!id) localStorage.setItem(key, (id = make()))
    return id
  } catch {
    return make()
  }
}
const rand = () => Math.random().toString(36).slice(2, 8)
const GUEST = storedId(NET.guestKey, () => `guest-${rand()}`)
const DEV = DEV_MODE ? storedId(NET.devKey, () => `dev-${rand()}`) : ''

function identity() {
  if (DEV) return { userId: DEV, username: `Dev ${DEV.slice(4)}` }
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  if (!id) return { userId: GUEST, username: authState.guest?.displayName || authState.guest?.username || 'Guest' }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player') }
}
const isGuestId = (id) => id.startsWith('guest-')
// The server trusts only the token it verifies with Boxity (the userId is for a local server).
const credentials = () => ({ ...identity(), token: getToken(), pfp: getPfp() })
const identityKey = () => `${identity().userId}${getToken() ? '+token' : ''}`

// --- Browser save (guests, or no server) -------------------------------------------
export const hasServer = () => !!(SERVER_URL || canResolveServer())
function localLoad() {
  try {
    const raw = localStorage.getItem(NET.localSave)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
let lastLocal = ''
function localSave() {
  try {
    const snap = JSON.stringify(snapshot(true))
    if (snap === lastLocal) return
    lastLocal = snap
    localStorage.setItem(NET.localSave, snap)
  } catch {
    // Private mode / storage full: this session's progress lasts the page.
  }
}

// --- Saving -----------------------------------------------------------------------
let lastSaved = ''
let savedAt = 0
let sentId = ''
let sentKey = ''
let loadedId = ''
let serverOwned = false // this session's progress lives in the server account (it persists there)

function send(type, payload) {
  try {
    net.room?.send(type, payload)
  } catch (err) {
    console.warn('[net] send failed', type, err)
  }
}
function serverSave() {
  if (!net.connected || !net.hydrated || !serverOwned) return
  const snap = JSON.stringify(snapshot())
  if (snap === lastSaved) return
  lastSaved = snap
  send('saveProgress', JSON.parse(snap))
}
// Saves where the current identity's progress lives: the server account once it has loaded, the
// browser otherwise (a signed-in player's account progress never goes into the guest save).
export function saveNow() {
  savedAt = performance.now()
  if (serverOwned && net.connected && net.hydrated) serverSave()
  else if (!serverOwned) localSave()
}

// --- Daily Reward requests --------------------------------------------------------------
let clockOffset = 0
export const serverNow = () => Date.now() + clockOffset
function keepClock(msg) {
  if (typeof msg?.serverTime === 'number') clockOffset = msg.serverTime - Date.now()
}
// One request of each kind in flight; resolves with the server's answer, or { ok: false, reason }
// ('offline' | 'busy' | 'timeout') without one.
const waiting = {}
function request(type, payload, answer) {
  return new Promise((resolve) => {
    if (!net.connected || !net.hydrated) return resolve({ ok: false, reason: 'offline' })
    if (waiting[answer]) return resolve({ ok: false, reason: 'busy' })
    const timer = setTimeout(() => {
      delete waiting[answer]
      resolve({ ok: false, reason: 'timeout' })
    }, NET.requestTimeout * 1000)
    waiting[answer] = (msg) => {
      clearTimeout(timer)
      delete waiting[answer]
      resolve(msg)
    }
    send(type, payload)
  })
}
function setDaily(d) {
  keepClock(d)
  net.daily = { unlocked: d.unlocked, claimed: d.claimed, nextAt: d.nextAt }
  emit('daily')
}
// The calendar the Daily window shows while a signed-in player's server save is loaded.
let refreshAsked = 0
const serverDaily = {
  view() {
    const d = net.daily
    // Midnight (server clock) passed: ask for the new day once.
    if (serverNow() >= d.nextAt && performance.now() - refreshAsked > 5000) {
      refreshAsked = performance.now()
      send('dailyRefresh', {})
    }
    return { unlocked: d.unlocked, claimed: [...d.claimed], nextAt: d.nextAt - clockOffset, server: true }
  },
  async claim(i) {
    const r = await request('claimDaily', { day: i }, 'dailyResult')
    return r?.ok ? { ok: true } : { ok: false, reason: r?.reason ?? 'offline' }
  },
  async skip() {
    const r = await request('dailySkip', {}, 'dailySkipResult')
    return r?.ok ? { ok: true, days: r.days } : { ok: false, reason: r?.reason ?? 'offline', days: [] }
  },
}
// Only where the server stores it: otherwise (guest, no database) a reload would reset it.
const useServerDaily = () => setDailyProvider(net.daily && net.hydrated && serverOwned ? serverDaily : null)

// --- Presence ---------------------------------------------------------------------
let presence = null // () => { pose, loadout, avatar }
let sentPresence = {}
export function setPresence(fn) {
  presence = fn
}
function sendPresence() {
  if (!net.connected || !presence) return
  const now = presence()
  for (const [key, type, payload] of [
    ['pose', 'pose', now.pose],
    ['loadout', 'loadout', now.loadout],
    ['avatar', 'setAvatar', { avatar: now.avatar }],
    ['emote', 'emote', { emote: now.emote }],
  ]) {
    const json = JSON.stringify(payload)
    if (json === sentPresence[key]) continue
    sentPresence[key] = json
    send(type, payload)
  }
}
setInterval(sendPresence, NET.poseEvery * 1000)

// --- Connection -------------------------------------------------------------------
function attach(room) {
  net.room = room
  net.connected = true
  sentPresence = {}
  room.onMessage('progress', (doc) => {
    net.hydrated = true
    serverOwned = true
    lastSaved = ''
    keepClock(doc)
    // A reconnect under the same identity: this tab is newer than the save, so push it instead.
    if (loadedId !== sentId && doc) {
      loadedId = sentId
      hydrate(doc)
    }
    useServerDaily()
    saveNow()
  })
  room.onMessage('noProgress', (msg) => {
    net.hydrated = true
    keepClock(msg)
    loadedId = sentId
    // A new account takes the current progress along; with no database the browser keeps it.
    serverOwned = msg?.persist === true
    lastSaved = ''
    useServerDaily()
    saveNow()
  })
  room.onMessage('serverError', () => {
    net.hydrated = false
    console.warn('[net] server could not read the saved progress; saving is off for this session')
  })
  room.onMessage('daily', (d) => {
    setDaily(d)
    useServerDaily()
  })
  room.onMessage('dailyResult', (r) => {
    if (Array.isArray(r?.claimed)) setDaily(r)
    waiting.dailyResult?.(r)
  })
  room.onMessage('dailySkipResult', (r) => {
    if (Array.isArray(r?.claimed)) setDaily(r)
    waiting.dailySkipResult?.(r)
  })
  room.onMessage('leaderboard', (data) => {
    net.leaderboard = data
    emit('leaderboard', data)
  })
  room.onMessage('knobs', setKnobs)
  room.onMessage('adResult', (r) => waiting.adResult?.(r))
  // Offline rewards: the server measured the time away (its clock) and holds it until claimed.
  room.onMessage('offline', (m) => {
    keepClock(m)
    if (Number.isFinite(m?.seconds) && m.seconds > 0) emit('offlineOffer', { seconds: m.seconds, server: true })
  })
  room.onMessage('offlineResult', (r) => waiting.offlineResult?.(r))
  room.onLeave(() => {
    if (net.room !== room) return
    net.room = null
    net.connected = false
    net.hydrated = false
    net.daily = null
    setDailyProvider(null)
    setFriends(0)
    setKnobs(null)
    seen = null
    updateRoom('')
    setTimeout(connect, NET.rejoin * 1000)
  })
}

let launchRoom = launchRoomId()
async function joinLaunchRoom(options) {
  const id = launchRoom
  launchRoom = ''
  if (!id) return null
  try {
    if (SERVER_URL) return { room: await new Client(SERVER_URL).joinById(id.split('~').pop(), options), relay: '' }
    const at = await locateRoom(id)
    if (at) return { room: await new Client(at.endpoint).joinById(at.roomId, options), relay: at.relayRoomId }
  } catch (err) {
    console.info('[net] the invited room is gone or full; matchmaking instead', err?.message ?? err)
  }
  return null
}
async function joinAnyRoom(options) {
  if (SERVER_URL) return { room: await new Client(SERVER_URL).joinOrCreate('world', options), relay: '' }
  const { endpoint, relayRoomId } = await resolveServerEndpoint(/^(guest|dev)-/.test(options.userId) ? undefined : options.userId)
  return { room: await new Client(endpoint).joinOrCreate('world', options), relay: relayRoomId }
}

let connecting = false
let retryIn = NET.retry
async function connect() {
  if (!hasServer() || connecting || net.connected) return
  connecting = true
  try {
    const id = identity()
    sentId = id.userId
    sentKey = identityKey()
    const options = { ...credentials(), ...presence?.() } // the others see the newcomer at once
    const { room, relay } = (await joinLaunchRoom(options)) ?? (await joinAnyRoom(options))
    retryIn = NET.retry
    attach(room)
    updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
  } catch (err) {
    console.info(`[net] could not reach the server (retrying in ${retryIn}s); playing on the browser save`, err?.message ?? err)
    setTimeout(connect, retryIn * 1000)
    retryIn = Math.min(retryIn * 2, NET.retryMax)
  } finally {
    connecting = false
  }
}

// Asks the server to check a rewarded ad's token with Boxity before the reward is granted.
export const verifyAdReward = (rewardToken) => request('adReward', { rewardToken }, 'adResult')
// Claims the offline time the server offered: { ok, seconds } once stored as claimed.
export const claimOfflineServer = () => request('claimOffline', {}, 'offlineResult')

// Friend-join toasts: who was already there, then who arrives.
let seen = null
// Once a second: the Friend Boost from the roster, and a save if due.
setInterval(() => {
  let others = 0
  const players = net.room?.state?.players
  const first = !seen
  const now = new Set()
  players?.forEach?.((p, id) => {
    if (id === net.room.sessionId) return
    others++
    if (!p.username) return
    now.add(id)
    if (!seen?.has(id)) reportPlayer(p.username, first)
  })
  if (players?.size) seen = now
  setFriends(net.connected ? Math.min(NET.friendsMax, others) : 0)
  if (!document.hidden && performance.now() - savedAt >= NET.saveEvery * 1000) saveNow()
}, 1000)

export function initNet() {
  // The browser save first: a guest plays on it; a signed-in player until the server answers.
  const local = localLoad()
  if (local) hydrate(local)
  // A guest's time away comes from the browser save (the server measures everyone else's).
  net.localAway = Number.isFinite(local?.seenAt) ? Math.max(0, (Date.now() - local.seenAt) / 1000) : 0
  window.addEventListener('pagehide', saveNow)
  document.addEventListener('visibilitychange', () => document.hidden && saveNow())
  if (!hasServer()) return console.info('[net] no server configured; progress is kept in this browser')
  subscribeAuth((s) => {
    if (!s.ready) return
    if (!net.connected) return void connect()
    const id = identity()
    if (identityKey() === sentKey) return send('identify', { username: id.username, pfp: getPfp() })
    sentKey = identityKey()
    // The same player, now with a token: nothing to switch, the server just verifies it.
    if (id.userId === sentId) return send('identify', credentials())
    // Save under the OLD identity before switching (auth has already moved on).
    saveNow()
    net.hydrated = false
    setDailyProvider(null)
    // Signed out: back to this browser's guest save (the account's progress stays on the server).
    if (isGuestId(id.userId)) {
      serverOwned = false
      hydrate(localLoad())
    }
    sentId = id.userId
    send('identify', credentials())
  })
}
