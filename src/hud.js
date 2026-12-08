import './hud.css'
import { ECON, PASS, SHOP } from './config.js'
import { ICONS } from './hudIcons.js'
import { S, buyPack, buyPass, claimReward, dailyReady, giftsReady, on, passTier, rebirthProgress, rewardLeft, setAutoslide, slideMultiplier, unclaimedPass, xpNeed, friendBoost } from './state.js'
import { clock, mult, short } from './format.js'
import { petThumb, tubeThumb } from './thumbs.js'
import { openWindow } from './windows.js'
import { bought, claimed, denied, toast } from './feedback.js'
import { replay } from './uiWindow.js'
import { sfx } from './audio/index.js'
import * as bloxity from './bloxity.js'
import { setWindowReserved } from './uiWindow.js'

// The heads-up display, laid out like the reference: rebirths + Wins and the six menu
// tiles on the left, the pass bar top centre, daily + settings top right, the Reward
// chest, two offers and the Autoslide switch on the right, Slide + level + the three
// slide packs at the bottom, and the friend boost bottom left. Every price is Wins.
const h = (html) => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

// Portrait phones fold the six menu tiles behind this button (hud.css), so the screen stays
// free for the joystick and camera drag.
const MENU_ICON = `<svg viewBox="0 0 100 100"><g fill="#fff" stroke="#15131c" stroke-width="7"><rect x="12" y="12" width="32" height="32" rx="8"/><rect x="56" y="12" width="32" height="32" rx="8"/><rect x="12" y="56" width="32" height="32" rx="8"/><rect x="56" y="56" width="32" height="32" rx="8"/></g></svg>`

let root = null
const el = {}
let padMult = 0

export function buildHud() {
  const p1 = SHOP.packs
  root = h(`<div class="hud">
    <div class="hud-left">
      <div class="hud-stats">
        <div class="hud-stat rebirths">${ICONS.rebirth}<span class="stat-num ot">0</span></div>
        <div class="hud-stat wins">${ICONS.trophy}<span class="stat-num ot">0</span></div>
      </div>
      <button type="button" class="hud-menu" aria-label="Menu" aria-expanded="false"><span class="tile-art">${MENU_ICON}</span><span class="tile-label ot">Menu</span><span class="badge ot" data-badge="menu" hidden>!</span></button>
      <div class="hud-grid">
        <button type="button" class="hud-tile shop" data-win="shop"><span class="tile-art">${ICONS.shop}</span><span class="tile-label ot">Shop</span><span class="badge ot" data-badge="shop">!</span></button>
        <button type="button" class="hud-tile rebirth" data-win="rebirth"><span class="tile-art">${ICONS.rebirth}</span><span class="tile-label ot">Rebirth</span><span class="badge pct ot" data-badge="rebirth">0%</span></button>
        <button type="button" class="hud-tile pets" data-win="pets"><span class="tile-art"><img alt="" data-thumb="pet"></span><span class="tile-label ot">Pets</span></button>
        <button type="button" class="hud-tile trails" data-win="trails"><span class="tile-art"><img alt="" data-thumb="trail"></span><span class="tile-label ot">Trails</span></button>
        <button type="button" class="hud-tile inventory" data-win="inventory"><span class="tile-art">${ICONS.inventory}</span><span class="tile-label ot">Inventory</span></button>
        <button type="button" class="hud-tile gifts" data-win="gifts"><span class="tile-art">${ICONS.gift}</span><span class="tile-label ot">Gifts</span><span class="badge ot" data-badge="gifts" hidden>0</span></button>
      </div>
    </div>
    <button type="button" class="hud-pass" data-win="pass" aria-label="Winter Pass">
      <span class="pass-level">0</span><span class="pass-title ot">WINTER PASS</span>
      <span class="pass-bar"><span class="pass-fill"></span></span>
      <span class="badge ot pass-dot" data-badge="pass" hidden>!</span>
    </button>
    <div class="hud-tr">
      <button type="button" class="round-btn" data-win="daily" aria-label="Daily rewards">${ICONS.calendar}<span class="badge ot" data-badge="daily" hidden>!</span></button>
      <button type="button" class="round-btn" data-win="settings" aria-label="Settings">${ICONS.gear}</button>
    </div>
    <div class="hud-right">
      <button type="button" class="hud-reward" aria-label="Reward">${ICONS.bigGift}<span class="rw-label ot">Reward</span></button>
      <button type="button" class="hud-offer slide2x hud-big" data-pass="x2slide"><img class="of-icon" alt="" data-thumb="tube"><span class="of-title ot">2x Slide</span><span class="of-price ot"></span></button>
      <button type="button" class="hud-offer wins2x hud-big" data-pass="x2wins"><span class="of-title ot">2x Wins</span><span class="of-price ot"></span></button>
      <button type="button" class="hud-toggle ot">Autoslide: OFF</button>
    </div>
    <div class="hud-banner ot" hidden></div>
    <div class="hud-bottom">
      <div class="slide-row"><span class="slide-val ot"><img alt="" data-thumb="tube"><span>0 Slide</span></span><span class="mult ot">x1 Multiplier</span></div>
      <div class="level-bar"><div class="level-fill"></div><span class="lv ot">Level 1</span><span class="xp ot">0/10</span></div>
      <div class="packs">
        ${p1.map((p) => `<button type="button" class="pack ${p.style} hud-big" data-pack="${p.id}"><img alt="" data-thumb="tube"><span class="pk-val ot">+${short(p.slide)}</span><span class="pk-price ot">${short(p.price)} Wins</span></button>`).join('')}
      </div>
    </div>
    <div class="hud-friend"><span>${ICONS.friends}</span><span class="ot fb">Friend Boost: +0%</span></div>
  </div>`)
  document.body.append(root)
  const q = (s) => root.querySelector(s)
  Object.assign(el, {
    rebirths: q('.rebirths .stat-num'),
    wins: q('.wins .stat-num'),
    winsStat: q('.hud-stat.wins'),
    rebirthPct: q('[data-badge="rebirth"]'),
    giftsBadge: q('[data-badge="gifts"]'),
    passBadge: q('[data-badge="pass"]'),
    dailyBadge: q('[data-badge="daily"]'),
    passLevel: q('.pass-level'),
    passFill: q('.pass-fill'),
    reward: q('.hud-reward'),
    rewardLabel: q('.rw-label'),
    auto: q('.hud-toggle'),
    slideVal: q('.slide-val'),
    slideNum: q('.slide-val > span'),
    mult: q('.mult'),
    levelBar: q('.level-bar'),
    levelFill: q('.level-fill'),
    lv: q('.lv'),
    xp: q('.xp'),
    banner: q('.hud-banner'),
    fb: q('.fb'),
    bottom: q('.hud-bottom'),
    menu: q('.hud-menu'),
    menuBadge: q('[data-badge="menu"]'),
  })
  const setMenu = (open) => {
    root.classList.toggle('menu-open', open)
    el.menu.setAttribute('aria-expanded', String(open))
  }
  el.menu.addEventListener('click', () => setMenu(!root.classList.contains('menu-open')))
  // A tap anywhere outside the open menu folds it again.
  window.addEventListener('pointerdown', (e) => {
    if (root.classList.contains('menu-open') && !e.target.closest?.('.hud-left')) setMenu(false)
  }, true)

  // Thumbnails rendered by the game's own renderer.
  const thumbs = () => {
    for (const img of root.querySelectorAll('[data-thumb="tube"]')) img.src = tubeThumb(S.tube)
    q('[data-thumb="pet"]').src = petThumb('dog')
    q('[data-thumb="trail"]').src = tubeThumb('unicorn')
  }
  thumbs()
  on('tubes', thumbs)

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.win) {
      root.classList.remove('menu-open')
      el.menu.setAttribute('aria-expanded', 'false')
      openWindow(b.dataset.win)
    }
    else if (b.dataset.pass) offer(b)
    else if (b.dataset.pack) pack(b)
  })
  el.auto.addEventListener('click', () => {
    setAutoslide(!S.autoslide)
    toast(S.autoslide ? 'Autoslide ON: you will slide again and again!' : 'Autoslide OFF', S.autoslide ? 'good' : 'info')
  })
  el.reward.addEventListener('click', () => {
    const r = claimReward()
    if (!r) return denied(el.reward, `Next reward in ${clock(rewardLeft())}`)
    claimed(el.reward, `+${short(r.n)} ${r.type === 'wins' ? 'Wins' : 'Slide'}!`, true)
  })

  // Boxity's toolbar + chat corner: the left column and windows keep clear of it.
  bloxity.onReservedAreas((areas) => {
    const chat = areas.find((a) => a.id === 'chat')
    const bar = areas.find((a) => a.id === 'toolbar')
    const bottom = Math.max(chat ? chat.top + chat.height : 0, bar ? bar.top + bar.height : 0)
    root.style.setProperty('--rsv-bottom', `${bottom}px`)
    root.style.setProperty('--rsv-top-bottom', `${bar && bar.width >= window.innerWidth * 0.9 ? bar.top + bar.height : 0}px`)
    setWindowReserved(areas)
  })

  on('any', refresh)
  on('levelUp', (lv) => {
    replay(el.levelBar, 'up')
    sfx.levelUp()
    toast(`LEVEL UP! Level ${lv}  (+${Math.round(ECON.levelBonus * 100)}% Slide)`, 'gold')
  })
  on('wins', (n) => {
    const cls = n >= 0 ? 'gain' : 'spend'
    el.winsStat.classList.remove('gain', 'spend')
    void el.winsStat.offsetWidth
    el.winsStat.classList.add(cls)
  })
  on('slide', () => {
    el.slideVal.classList.remove('gain')
    void el.slideVal.offsetWidth
    el.slideVal.classList.add('gain')
  })
  refresh()
  window.addEventListener('resize', layoutTouch)
  layoutTouch()
}

function offer(b) {
  const def = SHOP.passes.find((p) => p.id === b.dataset.pass)
  if (S.passes[def.id]) return toast(`${def.name} is already yours!`, 'info')
  if (buyPass(def)) bought(b, null, `${def.name} unlocked forever!`)
  else denied(b, `Need ${short(def.price - S.wins)} more Wins`)
}
function pack(b) {
  const def = SHOP.packs.find((p) => p.id === b.dataset.pack)
  if (buyPack(def)) bought(b, null, `+${short(def.slide)} Slide!`)
  else denied(b, `Need ${short(def.price - S.wins)} more Wins`)
}

// Portrait phones: the touch controls sit above the bottom bar.
function layoutTouch() {
  const portrait = window.innerHeight > window.innerWidth && window.innerWidth <= 700
  const hgt = portrait ? el.bottom.offsetHeight + 12 : 0
  document.body.style.setProperty('--hud-bottom', `${hgt}px`)
}

let shownWins = 0
let shownSlide = 0
function refresh() {
  if (!root) return
  el.rebirths.textContent = short(S.rebirths)
  const prog = rebirthProgress()
  el.rebirthPct.textContent = prog >= 1 ? '100%!' : `${Math.floor(prog * 100)}%`
  el.rebirthPct.classList.toggle('full', prog >= 1)
  const g = giftsReady()
  el.giftsBadge.hidden = !g
  el.giftsBadge.textContent = g
  el.menuBadge.hidden = !(g || prog >= 1)
  const pu = unclaimedPass()
  el.passBadge.hidden = !pu
  el.dailyBadge.hidden = !dailyReady()
  const tier = passTier()
  el.passLevel.textContent = tier
  el.passFill.style.width = tier >= PASS.tiers ? '100%' : `${((S.passXp % PASS.xpPerTier) / PASS.xpPerTier) * 100}%`
  el.auto.innerHTML = `<span class="as-k">Autoslide</span><span class="as-sep">: </span><span class="as-v">${S.autoslide ? 'ON' : 'OFF'}</span>`
  el.auto.classList.toggle('on', S.autoslide)
  for (const b of root.querySelectorAll('[data-pass]')) {
    const def = SHOP.passes.find((p) => p.id === b.dataset.pass)
    const owned = !!S.passes[def.id]
    b.classList.toggle('owned', owned)
    b.querySelector('.of-price').textContent = owned ? 'OWNED' : `ONLY ${short(def.price)} Wins`
  }
  el.lv.textContent = `Level ${S.level}`
  el.xp.textContent = `${short(S.xp)}/${short(xpNeed())}`
  el.levelFill.style.width = `${Math.min(100, (S.xp / xpNeed()) * 100)}%`
  el.fb.textContent = `Friend Boost: +${Math.round(friendBoost() * 100)}%`
  refreshMult()
}
function refreshMult() {
  const m = slideMultiplier() * (padMult || 1)
  el.mult.textContent = `x${mult(m)} Multiplier`
  el.mult.classList.toggle('pad', padMult > 0)
}

// Per frame: counters roll toward their values, the reward timer, the training hint.
export function updateHud(dt, { pad }) {
  if (!root) return
  const k = 1 - Math.exp(-dt * 10)
  shownWins += (S.wins - shownWins) * k
  if (Math.abs(S.wins - shownWins) < 1) shownWins = S.wins
  shownSlide += (S.slide - shownSlide) * k
  if (Math.abs(S.slide - shownSlide) < 1) shownSlide = S.slide
  el.wins.textContent = short(shownWins)
  el.slideNum.textContent = `${short(shownSlide)} Slide`
  const left = rewardLeft()
  el.reward.classList.toggle('ready', left <= 0)
  el.rewardLabel.textContent = left <= 0 ? 'Reward' : clock(left)
  const pm = pad ? pad.def.mult : 0
  if (pm !== padMult) {
    padMult = pm
    refreshMult()
  }
}

export function showBanner(text, seconds = 5) {
  el.banner.textContent = text
  el.banner.hidden = false
  el.banner.classList.add('ot')
  clearTimeout(showBanner.t)
  showBanner.t = setTimeout(() => (el.banner.hidden = true), seconds * 1000)
}

// The screen point of the Wins / Slide counters (rewards fly there).
export function counterPoint(which) {
  const e = which === 'wins' ? el.wins : el.slideNum
  const r = e.getBoundingClientRect()
  return [r.left + r.width / 2, r.top + r.height / 2]
}

export { ECON }
