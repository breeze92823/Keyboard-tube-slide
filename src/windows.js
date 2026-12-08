import './windows.css'
import { CRATE_TUBES, DAILY, EGGS, GAME_SETTINGS, GIFTS, PASS, PET_INVENTORY, PETS, RARITY, RARITY_COLORS, SHOP, TRAILS, TUBE_CRATES, TUBES, AD_REWARD_WINS } from './config.js'
import { createWindow, replay } from './uiWindow.js'
import { adsAvailable, showRewarded } from './bloxity.js'
import { verifyAdReward } from './net.js'
import { ICONS } from './hudIcons.js'
import {
  S, buyPack, buyPass, buyPetSlot, buyTrail, claimAllGifts, claimDaily, claimGift, claimPass, dailySkipCost, dailyView, deletePet, equipBest,
  equipTrail, equipTube, giftLeft, giftReady, giftSkipCost, nextSlotPrice, on, openCrate, passReward, passTier, petRarity, petSlots, rebirth,
  rebirthLevel, rebirthMult, rebirthSkipCost, setSetting, skipDaily, skipRebirth, toggleEquip, equippedPets, tubeSlide,
  grant, scaledWins,
  crateTubeDef,
} from './state.js'
import { clock, mult, short } from './format.js'
import { petThumb, tubeThumb, eggThumb } from './thumbs.js'
import { bought, claimed, denied, toast, vibrate } from './feedback.js'
import { sfx } from './audio/index.js'
import { burst, centre, flash } from './juice.js'
import { playHatch } from './hatch.js'

// Every menu window, laid out like the reference screens: a coloured studded title bar with
// the icon, title and red X, over a dark studded panel. Each window has a render() that redraws
// its body from the state (open windows re-render when the state changes) and, for countdowns,
// a tick() that only updates the timers each second. Every price is Wins.
const wins = {}
let settingsHooks = {}
export function setSettingsHooks(h) {
  settingsHooks = h
}

// Rewarded ad (Boxity plays it): Wins only once it was watched and the server checked its token.
const adReward = () => scaledWins(AD_REWARD_WINS)
let watching = false
async function watchAd(button) {
  if (watching) return
  watching = true
  try {
    const res = await showRewarded('free-wins')
    const ok = res.status === 'completed' && (res.rewardToken ? (await verifyAdReward(res.rewardToken))?.ok : false)
    if (!ok) return denied(button, 'No reward this time, try again later')
    const out = grant({ type: 'wins', n: adReward() })
    bought(button, null, out.text.join(' '))
  } finally {
    watching = false
  }
}

// --- Shared bits ------------------------------------------------------------------------------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const PAW = `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="#1d1a22"><ellipse cx="32" cy="42" rx="15" ry="13"/><circle cx="14" cy="26" r="7"/><circle cx="25" cy="14" r="7"/><circle cx="39" cy="14" r="7"/><circle cx="50" cy="26" r="7"/></g></svg>`
const TRASH = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 18h36l-4 38H18z" fill="#bfe3ff" stroke="#1d1a22" stroke-width="4" stroke-linejoin="round"/><path d="M10 14h44M26 8h12" stroke="#1d1a22" stroke-width="5" stroke-linecap="round"/><path d="M25 26v22M32 26v22M39 26v22" stroke="#5d8db8" stroke-width="3.5" stroke-linecap="round"/></svg>`
const CHECK = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M8 34l16 16L56 14" fill="none" stroke="#1d1a22" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 34l16 16L56 14" fill="none" stroke="#3ee04a" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const ARROW = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M16 8l40 24-40 24z" fill="#fff" stroke="#1d1a22" stroke-width="5" stroke-linejoin="round"/></svg>`
// Playtime timers read like the reference: 03:09 (h:mm:ss past an hour).
const mmss = (sec) => {
  sec = Math.max(0, Math.ceil(sec))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const p2 = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${p2(m)}:${p2(sec % 60)}` : `${p2(m)}:${p2(sec % 60)}`
}
const price = (n) => `<span class="pr"><span class="pr-ico">${ICONS.trophy}</span><span>${short(n)}</span></span>`
const rarityName = (r) => RARITY[r] ?? RARITY[0]
const RAINBOW = 'linear-gradient(135deg,#ff3b3b,#ff9a1f,#ffe14a,#3ee04a,#29b6ff,#7a3cff,#ff4fd8)'
const trailColors = (t) => (t.colors === 'rainbow' ? ['#ff3b3b', '#ffe14a', '#3ee04a', '#29b6ff', '#ff4fd8'] : t.colors ?? ['#ffffff', '#dfe5ee'])

// The trail art: a comet swoosh in the trail's colours behind a black tube.
function swoosh(t) {
  const c = trailColors(t)
  const id = `sw${t.id}`
  const stops = c.map((col, i) => `<stop offset="${(i / (c.length - 1)) * 100}%" stop-color="${col}"/>`).join('')
  return `<svg class="tr-swoosh" viewBox="0 0 200 160" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0">${stops}</linearGradient></defs>
    <g fill="none" stroke="url(#${id})" stroke-linecap="round">
      <path d="M12 120 C40 60 90 30 150 40" stroke-width="22" opacity="0.9"/>
      <path d="M8 90 C40 40 100 20 165 60" stroke-width="12" opacity="0.8"/>
      <path d="M30 150 C70 110 120 120 180 90" stroke-width="16" opacity="0.85"/>
      <path d="M22 60 C60 22 110 12 160 26" stroke-width="7" opacity="0.7"/>
    </g>
    <g fill="${c[0]}"><circle cx="20" cy="40" r="6"/><circle cx="8" cy="70" r="4"/><circle cx="14" cy="140" r="5"/><circle cx="40" cy="20" r="3"/></g></svg>
    <img alt="" src="${tubeThumb('trailTube')}">`
}

// What a reward card / toast says, and its picture.
function rewardArt(r) {
  if (r.type === 'egg') return `<img alt="" src="${eggThumb(EGGS.find((e) => e.id === r.egg).color)}">`
  if (r.type === 'pet') return `<img alt="" src="${petThumb(r.pet)}">`
  if (r.type === 'trail') return `<div class="tr-art">${swoosh(TRAILS.find((t) => t.id === r.trail))}</div>`
  if (r.type === 'slot') return `<img alt="" src="${petThumb('dog')}">`
  if (r.type === 'rebirths') return ICONS.rebirth
  if (r.type === 'slide') return `<img alt="" src="${tubeThumb(S.tube)}">`
  return ICONS.trophy
}
const rewardText = (r) => {
  if (r.type === 'wins') return `${short(r.n)} Wins`
  if (r.type === 'slide') return `${short(r.n)} Slide`
  if (r.type === 'egg') return EGGS.find((e) => e.id === r.egg).name
  if (r.type === 'pet') return `${PETS[r.pet].name} Pet`
  if (r.type === 'trail') return `${TRAILS.find((t) => t.id === r.trail).name} Trail`
  if (r.type === 'slot') return `+${r.n} Pet Slot`
  if (r.type === 'rebirths') return `+${r.n} Rebirths`
  if (r.type === 'bundle') return r.items.map(rewardText).join(' + ')
  return ''
}
// After a claim: the hatch show for any pets, sparkles and a toast.
function afterGrant(out, el, big = false) {
  if (out?.pets?.length) {
    const egg = out.pets.find((p) => p.egg)?.egg
    playHatch(out.pets.map(({ pet, rarity }) => ({ pet, rarity })), EGGS.find((e) => e.id === egg)?.color ?? '#ffffff')
  }
  claimed(el, out?.text?.length ? out.text.join('  ') : null, big)
}
const denyWins = (el, cost) => denied(el, `Need ${short(cost - S.wins)} more Wins`)

// --- Windows ---------------------------------------------------------------------------------
const DEFS = {
  // ---------------------------------------------------------------- Shop
  shop: {
    title: 'Shop',
    icon: () => ICONS.shop,
    render(body) {
      const ad = adsAvailable()
        ? `<div class="ws-head ot">Free Reward <small>watch a short ad</small></div>
        <button type="button" class="rb-btn green ws-ad" data-act="ad"><span class="ot">WATCH AD: +${short(adReward())} Wins</span></button>`
        : ''
      body.innerHTML = `<div class="ws-scroll">${ad}
        <div class="ws-head ot">Tube Crates <small>Crate Tubes add % of your best tube!</small></div>
        <div class="ws-grid g3">${TUBE_CRATES.map((c) => `<div class="sc-card crate" style="--cc:${c.color}">
            <div class="sc-name ot">${c.name}</div>
            <div class="sc-art">${c.odds.slice(-3).map(([id]) => `<img alt="" src="${tubeThumb(id, !S.tubesOwned.includes(id))}">`).join('')}</div>
            <div class="sc-odds">${c.odds.map(([id, w]) => `<span class="${S.tubesOwned.includes(id) ? 'own' : ''}">${esc(crateTubeDef(id).name.replace(/ (Float|Tube)$/, ''))} ${w}%</span>`).join('')}</div>
            <button type="button" class="rb-btn red sc-buy" data-crate="${c.id}">${price(c.price)}</button>
          </div>`).join('')}</div>
        <div class="ws-head ot">Passes <small>forever, paid in Wins</small></div>
        <div class="ws-grid g4">${SHOP.passes.map((p) => `<div class="sc-card pass ${S.passes[p.id] ? 'owned' : ''}">
            <div class="sc-ico">${p.id === 'x2wins' ? ICONS.trophy : p.id === 'petslot' ? `<img alt="" src="${petThumb('cat')}">` : p.id === 'luck' ? ICONS.star : `<img alt="" src="${tubeThumb('stripe')}">`}</div>
            <div class="sc-name ot">${p.name}</div><div class="sc-desc">${p.desc}</div>
            <button type="button" class="rb-btn ${S.passes[p.id] ? 'grey' : 'red'} sc-buy" data-pass="${p.id}">${S.passes[p.id] ? 'OWNED' : price(p.price)}</button>
          </div>`).join('')}</div>
        <div class="ws-head ot">Slide Packs</div>
        <div class="ws-grid g3">${SHOP.packs.map((p) => `<div class="sc-card pack ${p.style}">
            <div class="sc-ico"><img alt="" src="${tubeThumb(S.tube)}"></div><div class="sc-name ot">+${short(p.slide)} Slide</div>
            <button type="button" class="rb-btn red sc-buy" data-pack="${p.id}">${price(p.price)}</button></div>`).join('')}</div>
      </div><div class="crate-reveal" hidden></div>`
    },
    click(b, win) {
      if (b.dataset.act === 'ad') return watchAd(b)
      if (b.dataset.crate) {
        const crate = TUBE_CRATES.find((c) => c.id === b.dataset.crate)
        const res = openCrate(crate.id)
        if (!res) return denyWins(b, crate.price)
        const def = crateTubeDef(res.id)
        bought(b, null, res.dup ? `${def.name} again: +${short(res.refund)} Wins back` : `NEW! ${def.name} (${def.best}% Best)`)
        vibrate([20, 40, 60])
        const rv = win.body.querySelector('.crate-reveal')
        rv.innerHTML = `<div class="cr-card"><div class="cr-rays"></div><img alt="" src="${tubeThumb(def.id)}"><div class="cr-name ot">${def.name}</div><div class="cr-sub ot">${res.dup ? `Duplicate: +${short(res.refund)} Wins` : `NEW! +${short(tubeSlide(def))} Slide (${def.best}% Best)`}</div></div>`
        rv.hidden = false
        replay(rv.firstElementChild, 'pop')
        clearTimeout(this.rvT)
        this.rvT = setTimeout(() => (rv.hidden = true), 2600)
        rv.onclick = () => (rv.hidden = true)
      } else if (b.dataset.pass) {
        const def = SHOP.passes.find((p) => p.id === b.dataset.pass)
        if (S.passes[def.id]) return
        if (buyPass(def)) bought(b, null, `${def.name} unlocked forever!`)
        else denyWins(b, def.price)
      } else if (b.dataset.pack) {
        const def = SHOP.packs.find((p) => p.id === b.dataset.pack)
        if (buyPack(def)) bought(b, null, `+${short(def.slide)} Slide!`)
        else denyWins(b, def.price)
      }
    },
  },

  // ---------------------------------------------------------------- Rebirth
  rebirth: {
    title: 'Rebirth',
    icon: () => ICONS.rebirth,
    render(body) {
      const need = rebirthLevel()
      const pct = Math.min(1, S.level / need)
      body.innerHTML = `<div class="rb-wrap">
        <div class="rb-num ot">Rebirth ${S.rebirths + 1}</div>
        <div class="rb-row">
          <div class="rb-box"><img alt="" src="${tubeThumb(S.tube)}"><span class="ot">x${mult(rebirthMult())} Slide</span></div>
          <div class="rb-arrow">${ARROW}</div>
          <div class="rb-box"><img alt="" src="${tubeThumb(S.tube)}"><span class="ot">x${mult(rebirthMult(S.rebirths + 1))} Slide</span></div>
        </div>
        <div class="rb-warn ot">Resets your level and Slide!</div>
        <div class="rb-bar"><div class="rb-fill" style="width:${pct * 100}%"></div><span class="ot">Level ${S.level} / Level ${need}</span></div>
        <div class="rb-btns">
          <button type="button" class="rb-btn green big" data-act="rebirth"><span class="ot">Rebirth</span></button>
          <button type="button" class="rb-btn magenta big" data-act="skip"><span class="ot">SKIP?</span><span class="rb-cost">${price(rebirthSkipCost())}</span></button>
        </div></div>`
    },
    click(b, win) {
      const act = b.dataset.act
      if (act !== 'rebirth' && act !== 'skip') return
      if (act === 'rebirth' && !rebirth()) return denied(b, `Reach Level ${rebirthLevel()} first (or SKIP)`)
      if (act === 'skip' && !skipRebirth()) return denyWins(b, rebirthSkipCost())
      sfx.rebirth()
      flash('gold')
      vibrate([30, 50, 90])
      burst(...centre(b), 'big')
      toast(`REBIRTH ${S.rebirths}!  Slide x${mult(rebirthMult())}`, 'gold')
      win.close()
    },
  },

  // ---------------------------------------------------------------- Trails
  trails: {
    title: 'Trails',
    icon: () => `<div class="tr-art icon">${swoosh(TRAILS.at(-1))}</div>`,
    render(body) {
      const list = TRAILS.filter((t) => t.id !== 'none')
      body.innerHTML = `<div class="tr-row">${list.map((t) => {
        const owned = S.trailsOwned.includes(t.id)
        const eq = S.trail === t.id
        const btn = eq ? `<button type="button" class="rb-btn green" data-trail="${t.id}"><span class="ot">EQUIPPED</span></button>`
          : owned ? `<button type="button" class="rb-btn blue" data-trail="${t.id}"><span class="ot">EQUIP</span></button>`
          : t.daily ? `<button type="button" class="rb-btn grey" data-trail="${t.id}"><span class="ot">DAILY REWARD</span></button>`
          : `<button type="button" class="rb-btn red" data-trail="${t.id}">${price(t.price)}</button>`
        return `<div class="tr-card r${t.rarity} ${eq ? 'eq' : ''}" data-card="${t.id}">
          <div class="tr-name ot ${t.name.length > 11 ? 'long' : ''}">${t.name}</div>
          <div class="tr-rar ot" style="color:${RARITY_COLORS[t.rarity]}">${rarityName(t.rarity)}</div>
          <div class="tr-art">${swoosh(t)}</div>
          <div class="tr-boost ot">x${mult(t.wins)} Wins Boost</div>
          ${btn}
          ${eq ? `<span class="eq-check">${CHECK}</span>` : ''}
        </div>`
      }).join('')}</div>`
      const eqCard = body.querySelector('.tr-card.eq')
      if (eqCard) requestAnimationFrame(() => eqCard.scrollIntoView({ inline: 'nearest', block: 'nearest' }))
    },
    click(b) {
      const def = TRAILS.find((t) => t.id === b.dataset.trail)
      if (!def) return
      if (S.trail === def.id) {
        equipTrail('none')
        sfx.equip()
        return toast(`${def.name} trail unequipped`, 'info')
      }
      if (S.trailsOwned.includes(def.id)) {
        equipTrail(def.id)
        sfx.equip()
        vibrate(15)
        toast(`${def.name} trail: x${mult(def.wins)} Wins!`, 'good')
      } else if (def.daily) denied(b, 'Claim it from the Daily Rewards (Day 4)!')
      else if (buyTrail(def)) bought(b, null, `${def.name} trail equipped! x${mult(def.wins)} Wins`)
      else denyWins(b, def.price)
    },
  },

  // ---------------------------------------------------------------- Inventory (Tubes | Pets)
  inventory: {
    title: 'Inventory',
    icon: () => ICONS.inventory,
    tab: 'tubes',
    selected: 0, // pet uid shown in the side panel
    deleting: false,
    render(body, win) {
      const pets = this.tab === 'pets'
      win.setTitle(pets ? 'Pets' : 'Inventory', pets ? `<img alt="" src="${petThumb('dog')}">` : ICONS.inventory)
      win.overlay.classList.toggle('t-pets', pets)
      const extra = win.dialog.querySelector('.head-extra')
      extra.innerHTML = pets
        ? `<span class="hx">${ICONS.inventory}<b class="ot">${S.pets.length}/${PET_INVENTORY}</b></span><span class="hx">${PAW}<b class="ot">${equippedPets().length}/${petSlots()}</b></span>${nextSlotPrice() != null ? `<button type="button" class="hx-plus ot" data-act="slot" aria-label="Buy a pet slot">+</button>` : ''}`
        : ''
      win.dialog.querySelector('.side-tabs').innerHTML = `<button type="button" class="side-tab ${pets ? '' : 'on'}" data-tab="tubes"><img alt="" src="${tubeThumb('stripe')}"><span class="ot">Tubes</span></button>
        <button type="button" class="side-tab ${pets ? 'on' : ''}" data-tab="pets"><img alt="" src="${petThumb('dog')}"><span class="ot">Pets</span></button>`
      body.innerHTML = pets ? this.petsHtml() : this.tubesHtml()
    },
    tubesHtml() {
      const shop = TUBES.filter((t) => S.tubesOwned.includes(t.id))
      return `<div class="iv-scroll">
        <div class="iv-grid">${shop.map((t) => `<div class="iv-card ${S.tube === t.id ? 'eq' : ''}" data-tube="${t.id}" role="button" tabindex="0">
          <div class="iv-name ot">${t.name}</div><img alt="" src="${tubeThumb(t.id)}"><div class="iv-val ot">+${short(t.slide)} Slide</div>${S.tube === t.id ? `<span class="eq-check">${CHECK}</span>` : ''}</div>`).join('')}</div>
        <div class="iv-divider"><span class="iv-h ot">Crate Tubes</span><span class="iv-sub ot">from Tube Crates in the Shop!</span></div>
        <div class="iv-grid">${CRATE_TUBES.map((t) => {
          const own = S.tubesOwned.includes(t.id)
          return `<div class="iv-card crate ${own ? '' : 'dark'} ${S.tube === t.id ? 'eq' : ''}" data-tube="${t.id}" role="button" tabindex="0">
            <div class="iv-name ot small">${t.name}</div><img alt="" src="${tubeThumb(t.id, !own)}"><div class="iv-val ot small">${own ? `+${short(tubeSlide(t))} Slide` : `${t.best}% Best | Crates`}</div>${S.tube === t.id ? `<span class="eq-check">${CHECK}</span>` : ''}</div>`
        }).join('')}</div></div>`
    },
    petsHtml() {
      const pets = [...S.pets].sort((a, b) => b.eq - a.eq || PETS[b.id].mult - PETS[a.id].mult)
      if (!pets.some((p) => p.uid === this.selected)) this.selected = pets[0]?.uid ?? 0
      const sel = S.pets.find((p) => p.uid === this.selected)
      const r = sel ? petRarity(sel.id) : 0
      const side = sel
        ? `<div class="pt-side"><div class="pt-sname ot">${PETS[sel.id].name}</div><img alt="" src="${petThumb(sel.id)}">
            <div class="pt-smult ot">x${mult(PETS[sel.id].mult)} Slide</div><div class="pt-srar ot" style="color:${RARITY_COLORS[r]}">${rarityName(r)}</div>
            <button type="button" class="rb-btn green" data-act="equip"><span class="ot">${sel.eq ? 'Unequip' : 'Equip'}</span></button>
            <button type="button" class="rb-btn red" data-act="delete"><span class="ot">Delete</span></button></div>`
        : `<div class="pt-side empty"><div class="pt-sname ot">No pets yet</div><p>Hatch eggs at the egg plaza, or claim them from the Daily and Playtime rewards!</p></div>`
      return `<div class="pt-wrap">${side}
        <div class="pt-grid-wrap"><div class="pt-grid">${pets.map((p) => {
          const rr = petRarity(p.id)
          return `<div class="pt-card ${p.eq ? 'eq' : ''} ${p.uid === this.selected ? 'sel' : ''} ${this.deleting && !p.eq ? 'del' : ''}" data-uid="${p.uid}" role="button" tabindex="0" style="--rc:${RARITY_COLORS[rr]}">
            <div class="pt-rar ot">${rarityName(rr)}</div><img alt="" src="${petThumb(p.id)}"><div class="pt-mult ot">x${mult(PETS[p.id].mult)} Slide</div>${p.eq ? `<span class="eq-check">${CHECK}</span>` : ''}</div>`
        }).join('')}</div></div></div>
        <div class="pt-bottom"><button type="button" class="rb-btn green" data-act="best"><span class="ot">EQUIP BEST</span></button>
          <button type="button" class="pt-trash ${this.deleting ? 'on' : ''}" data-act="trash" aria-label="Delete mode">${TRASH}</button></div>`
    },
    click(b, win) {
      if (b.dataset.tab) {
        this.tab = b.dataset.tab
        this.deleting = false
        sfx.pop(true)
        return rerender('inventory')
      }
      if (b.dataset.tube) {
        const id = b.dataset.tube
        if (!S.tubesOwned.includes(id)) return denied(b, 'Open Tube Crates in the Shop to get it!')
        if (equipTube(id)) {
          sfx.equip()
          vibrate(15)
        }
        return
      }
      const act = b.dataset.act
      if (act === 'slot') {
        const p = nextSlotPrice()
        if (buyPetSlot()) bought(b, null, `+1 Pet Equip Slot! (${petSlots()} now)`)
        else denyWins(b, p)
        return
      }
      if (act === 'best') {
        equipBest()
        sfx.equip()
        return toast('Best pets equipped!', 'good')
      }
      if (act === 'trash') {
        this.deleting = !this.deleting
        if (this.deleting) toast('Delete mode: tap pets to delete them (equipped pets are safe)', 'info')
        return rerender('inventory')
      }
      if (act === 'equip') {
        if (!toggleEquip(this.selected)) denied(b, `Only ${petSlots()} pets can be equipped. Press + for more slots!`)
        else sfx.pop(true)
        return
      }
      if (act === 'delete') {
        deletePet(this.selected)
        sfx.trash()
        return
      }
      const uid = Number(b.dataset.uid)
      if (!uid) return
      if (this.deleting) {
        const p = S.pets.find((x) => x.uid === uid)
        if (p?.eq) return denied(b, 'Unequip it first')
        deletePet(uid)
        sfx.trash()
        return
      }
      this.selected = uid
      sfx.click?.()
      rerender('inventory')
      void win
    },
  },

  // ---------------------------------------------------------------- Playtime Rewards
  gifts: {
    title: 'Playtime Rewards',
    icon: () => ICONS.gift,
    sig: '',
    render(body) {
      this.sig = this.signature()
      const cost = giftSkipCost()
      const left = GIFTS.list.length - S.giftsClaimed.length
      body.innerHTML = `<div class="gf-grid">${GIFTS.list.map((g, i) => {
        const done = S.giftsClaimed.includes(i)
        const ready = giftReady(i)
        const boxes = Array.from({ length: g.big ?? 1 }, () => `<span class="gf-box">${ICONS.gift}</span>`).join('')
        const cls = g.big === 3 ? 'super' : g.big ? 'mega' : g.tag ? 'op' : ''
        return `<div class="gf-card ${cls} ${ready ? 'ready' : ''} ${done ? 'done' : ''} ${g.big ? 'big' : ''}" data-gift="${i}" role="button" tabindex="0" aria-label="${esc(rewardText(g.reward))}">
          ${g.tag ? `<span class="gf-tag ot">${g.tag}</span>` : ''}
          <div class="gf-boxes">${boxes}</div>
          <div class="gf-btn ot ${ready ? 'claim' : done ? 'claimed' : ''}" data-left="${i}">${done ? 'CLAIMED' : ready ? 'CLAIM!' : mmss(giftLeft(i))}</div>
        </div>`
      }).join('')}</div>
      ${left ? `<button type="button" class="claim-all rb-btn green" data-act="all">${cost ? `<span class="ca-cost">${price(cost)}!</span>` : ''}<span class="ot">CLAIM ALL!</span></button>` : ''}`
    },
    signature: () => GIFTS.list.map((_, i) => (S.giftsClaimed.includes(i) ? 'c' : giftReady(i) ? 'r' : 'w')).join('') + Math.ceil(giftSkipCost() / 10),
    tick(body) {
      if (this.signature() !== this.sig) return this.render(body)
      for (const el of body.querySelectorAll('[data-left]')) {
        const i = Number(el.dataset.left)
        if (!giftReady(i) && !S.giftsClaimed.includes(i)) el.textContent = mmss(giftLeft(i))
      }
    },
    click(b) {
      if (b.dataset.act === 'all') {
        const cost = giftSkipCost()
        const out = claimAllGifts()
        if (!out) return denyWins(b, cost)
        vibrate([20, 40, 80])
        return afterGrant(out, b, true)
      }
      if (b.dataset.gift == null) return
      const i = Number(b.dataset.gift)
      const out = claimGift(i)
      if (!out) return denied(b, S.giftsClaimed.includes(i) ? 'Already claimed' : `Opens in ${clock(giftLeft(i))}`)
      vibrate(25)
      afterGrant(out, b, !!GIFTS.list[i].big)
    },
  },

  // ---------------------------------------------------------------- Daily Rewards
  daily: {
    title: 'Daily Rewards',
    icon: () => ICONS.calendar,
    sig: '',
    busy: false,
    render(body) {
      const v = dailyView()
      this.sig = this.signature(v)
      const cost = dailySkipCost()
      const anyLeft = v.claimed.length < DAILY.days.length
      body.innerHTML = `<div class="dy-grid">${DAILY.days.map((r, i) => {
        const done = v.claimed.includes(i)
        const ready = !done && i < v.unlocked
        const next = !done && i === v.unlocked
        const state = done ? '' : ready ? '<span class="dy-st claim ot">CLAIM!</span>' : next ? `<span class="dy-st time ot" data-next>${mmss((v.nextAt - Date.now()) / 1000)}</span>` : '<span class="dy-st locked ot">Locked</span>'
        return `<div class="dy-card ${r.big ? 'big' : ''} ${ready ? 'ready' : ''} ${done ? 'done' : ''} ${r.big ? '' : `c${i % 3}`}" data-day="${i}" role="button" tabindex="0">
          <div class="dy-day ot">Day ${i + 1}</div>
          ${r.tag ? `<span class="dy-tag ot">${r.tag}</span>` : ''}
          <div class="dy-art">${rewardArt(r)}</div>
          <div class="dy-title ot">${esc(r.title)}</div>
          ${state}
          ${done ? `<span class="dy-done">${CHECK}</span>` : ''}
        </div>`
      }).join('')}</div>
      ${anyLeft ? `<button type="button" class="claim-all rb-btn green" data-act="all">${cost ? `<span class="ca-cost">${price(cost)}!</span>` : ''}<span class="ot">CLAIM ALL</span></button>` : ''}
      ${v.server ? '' : '<p class="dy-note">Sign in to keep your Daily Rewards streak on every device.</p>'}`
    },
    signature: (v) => `${v.unlocked}|${v.claimed.join(',')}|${Math.ceil(dailySkipCost() / 50)}`,
    tick(body) {
      const v = dailyView()
      if (this.signature(v) !== this.sig) return this.render(body)
      const el = body.querySelector('[data-next]')
      if (el) el.textContent = mmss((v.nextAt - Date.now()) / 1000)
    },
    async click(b) {
      if (this.busy) return
      if (b.dataset.act === 'all') {
        const v = dailyView()
        const cost = dailySkipCost()
        this.busy = true
        try {
          if (!cost) {
            // Nothing locked: claim every unlocked day for free.
            const out = { pets: [], text: [] }
            for (let i = 0; i < v.unlocked; i++) {
              if (v.claimed.includes(i)) continue
              const r = await claimDaily(i)
              if (r.ok) out.pets.push(...r.pets), out.text.push(...r.text)
            }
            if (!out.text.length) return denied(b, 'Nothing to claim yet')
            return afterGrant(out, b, true)
          }
          const res = await skipDaily()
          if (!res.ok) return res.reason === 'wins' ? denyWins(b, cost) : denied(b, 'Could not reach the server, try again')
          vibrate([20, 40, 80])
          afterGrant(res, b, true)
        } finally {
          this.busy = false
        }
        return
      }
      if (b.dataset.day == null) return
      const i = Number(b.dataset.day)
      const v = dailyView()
      if (v.claimed.includes(i)) return denied(b, 'Already claimed')
      if (i >= v.unlocked) return denied(b, i === v.unlocked ? `Unlocks in ${clock(Math.max(0, (v.nextAt - Date.now()) / 1000))}` : 'Come back on the next days!')
      this.busy = true
      try {
        const res = await claimDaily(i)
        if (!res.ok) return denied(b, res.reason === 'offline' || res.reason === 'timeout' ? 'Could not reach the server, try again' : 'Not ready yet')
        vibrate(25)
        afterGrant(res, b, !!DAILY.days[i].big)
      } finally {
        this.busy = false
      }
    },
  },

  // ---------------------------------------------------------------- Winter Pass
  pass: {
    title: 'Winter Pass',
    icon: () => ICONS.star,
    render(body) {
      const tier = passTier()
      const into = tier >= PASS.tiers ? PASS.xpPerTier : S.passXp % PASS.xpPerTier
      body.innerHTML = `<div class="ps-top"><span class="ot">Tier ${tier}/${PASS.tiers}</span><div class="rb-bar"><div class="rb-fill" style="width:${(into / PASS.xpPerTier) * 100}%"></div><span class="ot">${into}/${PASS.xpPerTier} XP</span></div></div>
        <p class="dy-note">Earn pass XP by training and sliding. Every tier is free!</p>
        <div class="ps-row">${Array.from({ length: PASS.tiers }, (_, i) => {
          const t = i + 1
          const r = passReward(t)
          const done = S.passClaimed.includes(t)
          const ready = t <= tier && !done
          return `<div class="ps-card ${ready ? 'ready' : ''} ${done ? 'done' : ''} ${t > tier ? 'locked' : ''}" data-tier="${t}" role="button" tabindex="0">
            <div class="ps-num ot">${t}</div><div class="ps-art">${rewardArt(r)}</div><div class="ps-name ot">${esc(rewardText(r))}</div>
            <div class="gf-btn ot ${ready ? 'claim' : done ? 'claimed' : ''}">${done ? 'CLAIMED' : ready ? 'CLAIM!' : 'Locked'}</div></div>`
        }).join('')}</div>`
      const first = body.querySelector('.ps-card.ready') ?? body.querySelector('.ps-card.locked')
      if (first) requestAnimationFrame(() => first.scrollIntoView({ inline: 'center', block: 'nearest' }))
    },
    click(b) {
      if (!b.dataset.tier) return
      const out = claimPass(Number(b.dataset.tier))
      if (!out) return denied(b, S.passClaimed.includes(Number(b.dataset.tier)) ? 'Already claimed' : 'Keep training to unlock this tier')
      afterGrant(out, b)
    },
  },

  // ---------------------------------------------------------------- Settings
  settings: {
    title: 'Settings',
    icon: () => ICONS.gear,
    render(body) {
      const q = settingsHooks.quality?.() ?? 'High'
      body.innerHTML = `<div class="st-list">${GAME_SETTINGS.map((s) => {
        const onv = S.settings[s.key] !== false
        return `<div class="st-row"><span class="ot">${s.name}</span><button type="button" class="st-tog ${onv ? 'on' : 'off'}" data-set="${s.key}" aria-pressed="${onv}"><span class="ot">${onv ? 'ON' : 'OFF'}</span></button></div>`
      }).join('')}
        <div class="st-row"><span class="ot">Graphics</span><button type="button" class="st-tog blue" data-act="quality"><span class="ot">${q.toUpperCase()}</span></button></div>
        <div class="st-row"><span class="ot">Respawn</span><button type="button" class="st-tog blue" data-act="respawn"><span class="ot">GO</span></button></div>
      </div>`
    },
    click(b, win) {
      if (b.dataset.set) {
        const k = b.dataset.set
        const v = S.settings[k] === false
        setSetting(k, v)
        settingsHooks.apply?.(k)
        sfx.toggle?.(v)
        if (k === 'vibration' && v) vibrate(40)
        return rerender('settings')
      }
      if (b.dataset.act === 'respawn') {
        settingsHooks.respawn?.()
        return win.close()
      }
      if (b.dataset.act === 'quality') {
        const all = ['Low', 'Medium', 'High', 'Ultra']
        const q = settingsHooks.quality?.() ?? 'High'
        settingsHooks.setQuality?.(all[(all.indexOf(q) + 1) % all.length])
        sfx.toggle?.(true)
        rerender('settings')
      }
    },
  },
}
// The HUD's Pets tile opens the Inventory on its Pets tab.
const ALIASES = { pets: ['inventory', 'pets'], inventory: ['inventory', 'tubes'] }

function rerender(id) {
  const w = wins[id]
  if (w?.win.isOpen()) DEFS[id].render.call(DEFS[id], w.win.body, w.win)
}

function build(id) {
  const def = DEFS[id]
  const win = createWindow({ title: def.title, icon: def.icon(), className: `w-${id}`, onOpen: () => def.render.call(def, win.body, win) })
  // Title bar extras (the Pets counters) and the Inventory's side tabs.
  const head = win.dialog.querySelector('.uiw-title')
  head.insertAdjacentHTML('beforeend', '<div class="head-extra"></div>')
  if (id === 'inventory') win.dialog.insertAdjacentHTML('afterbegin', '<div class="side-tabs"></div>')
  win.setTitle = (title, icon) => {
    head.querySelector('h2').textContent = title
    head.querySelector('.uiw-title-icon').innerHTML = icon
    win.dialog.setAttribute('aria-label', title)
  }
  win.dialog.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-uid], [data-tube], [data-gift], [data-day], [data-tier]')
    if (!b || !win.dialog.contains(b)) return
    def.click?.call(def, b, win)
  })
  // Keyboard: Enter / Space on a focused card presses it.
  win.dialog.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) {
      e.preventDefault()
      e.target.click()
    }
  })
  wins[id] = { win }
  return wins[id]
}

export function openWindow(id) {
  const [real, tab] = ALIASES[id] ?? [id]
  if (!DEFS[real]) return
  if (tab) {
    DEFS[real].tab = tab
    DEFS[real].deleting = false
    if (wins[real]?.win.isOpen()) return rerender(real)
  }
  ;(wins[real] ?? build(real)).win.open()
}

// Open windows follow the state.
on('any', (kind) => {
  if (kind === 'second') {
    for (const id of ['gifts', 'daily']) if (wins[id]?.win.isOpen()) DEFS[id].tick.call(DEFS[id], wins[id].win.body)
    return
  }
  if (kind === 'slide' || kind === 'xp' || kind === 'friends' || kind === 'leaderboard') {
    if (wins.rebirth?.win.isOpen() && kind === 'xp') rerender('rebirth')
    return
  }
  for (const id of Object.keys(wins)) if (id !== 'settings' || kind === 'settings' || kind === 'load') rerender(id)
})

export { replay }
