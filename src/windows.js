import './windows.css'
import { DAILY, EGGS, GIFTS, PASS, PET_INVENTORY, PETS, RARITY_COLORS, SHOP, TRAILS, TUBES } from './config.js'
import { createWindow, replay } from './uiWindow.js'
import { ICONS } from './hudIcons.js'
import {
  S, buyPack, buyPass, buyTrail, claimDaily, claimGift, claimPass, dailyStatus, deletePet, equipBest, equipTrail, equipTube,
  giftReady, on, passReward, passTier, petSlots, rebirth, rebirthCost, rebirthProgress, session, setSetting, toggleEquip, equippedPets,
  slideMultiplier,
} from './state.js'
import { clock, mult, short } from './format.js'
import { petThumb, tubeThumb, eggThumb } from './thumbs.js'
import { bought, claimed, denied, toast } from './feedback.js'
import { sfx } from './audio/index.js'
import { burst, centre, flash } from './juice.js'
import { playHatch } from './hatch.js'

// Every menu window, built on the shared uiWindow shell. Each has a render() that
// redraws its body from the state; an open window re-renders when the state changes.
const wins = {}
let settingsHooks = {}
export function setSettingsHooks(h) {
  settingsHooks = h
}

const card = (cls, html) => `<div class="wc ${cls}" role="button" tabindex="0">${html}</div>`
const rewardText = (r) => (r.type === 'wins' ? `${short(r.n)} Wins` : r.type === 'slide' ? `${short(r.n)} Slide` : `${EGGS.find((e) => e.id === r.egg).name}`)
const rewardIcon = (r) => (r.type === 'wins' ? ICONS.trophy : r.type === 'slide' ? `<img alt="" src="${tubeThumb(S.tube)}">` : `<img alt="" src="${eggThumb(EGGS.find((e) => e.id === r.egg).color)}">`)
function afterGrant(res, el) {
  if (res?.pet) playHatch([res.pet], EGGS.find((e) => e.id === res.egg)?.color ?? '#ffffff')
  claimed(el, `+${rewardText(res)}!`)
}

const DEFS = {
  shop: {
    title: 'Shop',
    icon: ICONS.shop,
    render(body) {
      body.innerHTML = `<div class="ws-head uiw-text">Passes <small>forever, paid in Wins</small></div>
        <div class="uiw-grid g4">${SHOP.passes
          .map((p) =>
            card(`pass ${S.passes[p.id] ? 'owned' : ''}`, `<div class="wc-ico">${p.id === 'x2wins' ? ICONS.trophy : p.id === 'petslot' ? `<img alt="" src="${petThumb('cat')}">` : p.id === 'luck' ? ICONS.star : `<img alt="" src="${tubeThumb('stripe')}">`}</div>
              <div class="wc-name uiw-text">${p.name}</div><div class="wc-desc">${p.desc}</div>
              <button type="button" class="wc-buy ${S.passes[p.id] ? 'done' : ''}" data-pass="${p.id}">${S.passes[p.id] ? 'OWNED' : short(p.price) + ' Wins'}</button>`),
          )
          .join('')}</div>
        <div class="ws-head uiw-text">Slide Packs</div>
        <div class="uiw-grid g3">${SHOP.packs
          .map((p) => card(`pack ${p.style}`, `<div class="wc-ico"><img alt="" src="${tubeThumb(S.tube)}"></div><div class="wc-name uiw-text">+${short(p.slide)} Slide</div><button type="button" class="wc-buy" data-pack="${p.id}">${short(p.price)} Wins</button>`))
          .join('')}</div>`
    },
    click(b) {
      if (b.dataset.pass) {
        const def = SHOP.passes.find((p) => p.id === b.dataset.pass)
        if (S.passes[def.id]) return
        if (buyPass(def)) bought(b, null, `${def.name} unlocked forever!`)
        else denied(b, `Need ${short(def.price - S.wins)} more Wins`)
      } else if (b.dataset.pack) {
        const def = SHOP.packs.find((p) => p.id === b.dataset.pack)
        if (buyPack(def)) bought(b, null, `+${short(def.slide)} Slide!`)
        else denied(b, `Need ${short(def.price - S.wins)} more Wins`)
      }
    },
  },
  rebirth: {
    title: 'Rebirth',
    icon: ICONS.rebirth,
    className: 'w-rebirth',
    render(body) {
      const cost = rebirthCost()
      const pct = rebirthProgress()
      body.innerHTML = `<div class="uiw-heading uiw-text">You Need:</div>
        <div class="rb-bar uiw-box"><div class="rb-fill" style="width:${pct * 100}%"></div><span class="uiw-text">${short(S.slide)} / ${short(cost)} Slide</span></div>
        <div class="uiw-heading uiw-text">You Receive:</div>
        <div class="rb-gets">
          <div class="rb-get uiw-box"><div class="wc-ico">${ICONS.rebirth}</div><b class="uiw-text">+1 Rebirth</b></div>
          <div class="rb-get uiw-box"><div class="wc-ico"><img alt="" src="${tubeThumb(S.tube)}"></div><b class="uiw-text">+50% Slide</b></div>
          <div class="rb-get uiw-box"><div class="wc-ico">${ICONS.trophy}</div><b class="uiw-text">+25% Wins</b></div>
        </div>
        <p class="rb-note">Rebirthing resets your Slide. Rebirths open new training slides. Now: ${S.rebirths} Rebirths.</p>
        <div class="uiw-btns"><button type="button" class="uiw-btn uiw-text green" data-act="rebirth">Rebirth</button><button type="button" class="uiw-btn uiw-text red" data-act="close">Cancel</button></div>`
    },
    click(b, win) {
      if (b.dataset.act === 'close') return win.close()
      if (b.dataset.act === 'rebirth') {
        if (!rebirth()) return denied(b, `Need ${short(rebirthCost() - S.slide)} more Slide`)
        sfx.rebirth()
        flash('gold')
        burst(...centre(b), 'big')
        toast(`REBIRTH ${S.rebirths}!  Slide x${mult(slideMultiplier())}`, 'gold')
        win.close()
      }
    },
  },
  pets: {
    title: 'Pets',
    icon: '',
    className: 'w-pets',
    deleting: false,
    render(body) {
      const pets = [...S.pets].sort((a, b) => b.eq - a.eq || PETS[b.id].mult - PETS[a.id].mult)
      body.innerHTML = `<div class="pt-top"><span class="uiw-text">Equipped ${equippedPets().length}/${petSlots()}</span><span class="uiw-text">Storage ${S.pets.length}/${PET_INVENTORY}</span></div>
        <div class="uiw-grid g6 scroll">${pets.length ? pets
          .map((p) => {
            const rar = Math.min(5, Math.floor(Math.log2(PETS[p.id].mult) * 1.4))
            return card(`pet ${p.eq ? 'eq' : ''}`, `<img alt="" src="${petThumb(p.id)}"><span class="wc-mult uiw-text">x${PETS[p.id].mult}</span>${p.eq ? '<span class="wc-check">✓</span>' : ''}<span class="wc-pname">${PETS[p.id].name}</span>`).replace('class="wc', `data-uid="${p.uid}" style="--rc:${RARITY_COLORS[rar]}" class="wc`)
          })
          .join('') : '<p class="empty">No pets yet. Hatch eggs at the egg plaza!</p>'}</div>
        <div class="uiw-btns"><button type="button" class="uiw-btn uiw-text green small-text" data-act="best">Equip Best</button><button type="button" class="uiw-btn uiw-text red small-text ${this.deleting ? 'on' : ''}" data-act="del">${this.deleting ? 'Done Deleting' : 'Delete Mode'}</button></div>`
    },
    click(b) {
      if (b.dataset.act === 'best') {
        equipBest()
        sfx.equip()
        return
      }
      if (b.dataset.act === 'del') {
        this.deleting = !this.deleting
        return rerender('pets')
      }
      const uid = Number(b.dataset.uid)
      if (!uid) return
      if (this.deleting) {
        deletePet(uid)
        sfx.trash()
      } else if (!toggleEquip(uid)) denied(b, `Only ${petSlots()} pets can be equipped`)
      else sfx.pop(true)
    },
  },
  trails: {
    title: 'Trails',
    icon: '',
    render(body) {
      body.innerHTML = `<div class="uiw-grid g4 scroll">${TRAILS.map((t) => {
        const owned = S.trailsOwned.includes(t.id)
        const eq = S.trail === t.id
        const sw = t.colors === 'rainbow' ? 'linear-gradient(90deg,#ff3b3b,#ff9a1f,#ffe14a,#3ee04a,#29b6ff,#7a3cff,#ff4fd8)' : t.colors ? `linear-gradient(90deg,${t.colors[0]},${t.colors[1]})` : '#dfe5ee'
        return card(`trail ${eq ? 'eq' : ''}`, `<div class="tr-sw" style="background:${sw}"></div><div class="wc-name uiw-text">${t.name}</div><div class="wc-desc">${t.bonus ? `+${Math.round(t.bonus * 100)}% Slide` : 'No bonus'}</div>
          <button type="button" class="wc-buy ${eq ? 'done' : owned ? 'own' : ''}" data-trail="${t.id}">${eq ? 'EQUIPPED' : owned ? 'EQUIP' : short(t.price) + ' Wins'}</button>`)
      }).join('')}</div>`
    },
    click(b) {
      const def = TRAILS.find((t) => t.id === b.dataset.trail)
      if (!def || S.trail === def.id) return
      if (S.trailsOwned.includes(def.id)) {
        equipTrail(def.id)
        sfx.equip()
      } else if (buyTrail(def)) bought(b, null, `${def.name} trail equipped!`)
      else denied(b, `Need ${short(def.price - S.wins)} more Wins`)
    },
  },
  inventory: {
    title: 'Inventory',
    icon: ICONS.inventory,
    render(body) {
      body.innerHTML = `<div class="ws-head uiw-text">Tubes <small>buy more at the tube shop</small></div><div class="uiw-grid g5 scroll">${TUBES.filter((t) => S.tubesOwned.includes(t.id))
        .map((t) => card(`tube ${S.tube === t.id ? 'eq' : ''}`, `<img alt="" src="${tubeThumb(t.id)}"><div class="wc-name uiw-text">+${short(t.slide)} Slide</div><button type="button" class="wc-buy ${S.tube === t.id ? 'done' : 'own'}" data-tube="${t.id}">${S.tube === t.id ? 'EQUIPPED' : 'EQUIP'}</button>`))
        .join('')}</div>`
    },
    click(b) {
      if (b.dataset.tube && equipTube(b.dataset.tube)) sfx.equip()
    },
  },
  gifts: {
    title: 'Gifts',
    icon: ICONS.gift,
    render(body) {
      body.innerHTML = `<div class="uiw-grid g3">${GIFTS.map((g, i) => {
        const done = S.giftsClaimed.includes(i)
        const ready = giftReady(i)
        const left = g.min * 60 - session.time
        return card(`gift ${ready ? 'ready' : ''} ${done ? 'done' : ''}`, `<div class="wc-ico">${rewardIcon(g)}</div><div class="wc-name uiw-text">${rewardText(g)}</div>
          <button type="button" class="wc-buy ${done ? 'done' : ready ? '' : 'wait'}" data-gift="${i}">${done ? 'CLAIMED' : ready ? 'CLAIM!' : clock(left)}</button>`)
      }).join('')}</div><p class="rb-note">Gifts unlock the longer you play this session.</p>`
    },
    tick: true,
    click(b) {
      if (b.dataset.gift == null) return
      const res = claimGift(Number(b.dataset.gift))
      if (!res) return denied(b, S.giftsClaimed.includes(Number(b.dataset.gift)) ? 'Already claimed' : 'Not ready yet')
      afterGrant(res, b)
    },
  },
  pass: {
    title: 'Winter Pass',
    icon: ICONS.star,
    className: 'w-pass',
    render(body) {
      const tier = passTier()
      const into = tier >= PASS.tiers ? PASS.xpPerTier : S.passXp % PASS.xpPerTier
      body.innerHTML = `<div class="ps-top"><span class="uiw-text">Tier ${tier}/${PASS.tiers}</span><div class="rb-bar uiw-box"><div class="rb-fill" style="width:${(into / PASS.xpPerTier) * 100}%"></div><span class="uiw-text">${into}/${PASS.xpPerTier} XP</span></div></div>
        <p class="rb-note">Earn pass XP by training and sliding. Every tier is free!</p>
        <div class="ps-row">${Array.from({ length: PASS.tiers }, (_, i) => {
          const t = i + 1
          const r = passReward(t)
          const done = S.passClaimed.includes(t)
          const ready = t <= tier && !done
          return card(`tier ${ready ? 'ready' : ''} ${done ? 'done' : ''} ${t > tier ? 'locked' : ''}`, `<div class="ps-num uiw-text">${t}</div><div class="wc-ico">${rewardIcon(r)}</div><div class="wc-name uiw-text">${rewardText(r)}</div>
            <button type="button" class="wc-buy ${done ? 'done' : ready ? '' : 'wait'}" data-tier="${t}">${done ? '✓' : ready ? 'CLAIM' : '🔒'}</button>`)
        }).join('')}</div>`
      const first = body.querySelector('.tier.ready') ?? body.querySelector('.tier.locked')
      if (first) requestAnimationFrame(() => first.scrollIntoView({ inline: 'center', block: 'nearest' }))
    },
    click(b) {
      if (!b.dataset.tier) return
      const res = claimPass(Number(b.dataset.tier))
      if (!res) return denied(b, 'Keep training to unlock this tier')
      afterGrant(res, b)
    },
  },
  daily: {
    title: 'Daily Rewards',
    icon: ICONS.calendar,
    render(body) {
      const st = dailyStatus()
      const today = st.ready ? st.day : S.daily.streak % DAILY.length || DAILY.length
      body.innerHTML = `<div class="uiw-grid g7">${DAILY.map((r, i) => {
        const day = i + 1
        const ready = st.ready && day === st.day
        const done = st.ready ? day < st.day : day <= today
        return card(`day ${ready ? 'ready' : ''} ${done ? 'done' : ''}`, `<div class="ps-num uiw-text">Day ${day}</div><div class="wc-ico">${rewardIcon(r)}</div><div class="wc-name uiw-text">${rewardText(r)}</div>
          <button type="button" class="wc-buy ${done ? 'done' : ready ? '' : 'wait'}" data-day="${day}">${done ? '✓' : ready ? 'CLAIM' : '—'}</button>`)
      }).join('')}</div><p class="rb-note">${st.ready ? 'Your daily reward is ready!' : 'Come back tomorrow for the next reward. Miss a day and the streak restarts.'}</p>`
    },
    click(b) {
      if (!b.dataset.day) return
      const res = claimDaily()
      if (!res) return denied(b, 'Come back tomorrow!')
      afterGrant(res, b)
    },
  },
  settings: {
    title: 'Settings',
    icon: ICONS.gear,
    className: 'w-settings',
    render(body) {
      const q = settingsHooks.quality?.() ?? 'High'
      body.innerHTML = `<label class="st-row"><span class="uiw-text">Music</span><input type="range" min="0" max="1" step="0.05" value="${S.settings.music}" data-set="music"></label>
        <label class="st-row"><span class="uiw-text">Sound Effects</span><input type="range" min="0" max="1" step="0.05" value="${S.settings.sfx}" data-set="sfx"></label>
        <div class="st-row"><span class="uiw-text">Graphics</span><div class="st-seg">${['Low', 'Medium', 'High', 'Ultra'].map((n) => `<button type="button" class="${n === q ? 'on' : ''}" data-q="${n}">${n}</button>`).join('')}</div></div>
        <div class="uiw-btns" style="margin:8px 0"><button type="button" class="uiw-btn uiw-text green small-text" data-act="respawn">Respawn</button></div>
        <p class="rb-note">Controls: WASD / joystick to move, Space jump, Shift run, drag to look. On a training pad, press any key or tap to slide faster. E / R / T at eggs.</p>`
      for (const input of body.querySelectorAll('input[type=range]')) {
        input.addEventListener('input', () => {
          setSetting(input.dataset.set, Number(input.value))
          settingsHooks.audio?.()
        })
      }
    },
    click(b, win) {
      if (b.dataset.act === 'respawn') {
        settingsHooks.respawn?.()
        return win.close()
      }
      if (b.dataset.q) {
        settingsHooks.setQuality?.(b.dataset.q)
        rerender('settings')
      }
    },
  },
}

function rerender(id) {
  const w = wins[id]
  if (w?.win.isOpen()) DEFS[id].render.call(DEFS[id], w.win.body)
}

function build(id) {
  const def = DEFS[id]
  const win = createWindow({ title: def.title, icon: def.icon || (id === 'pets' ? `<img alt="" src="${petThumb('dog')}">` : id === 'trails' ? `<img alt="" src="${tubeThumb('unicorn')}">` : ''), className: `w-${id} ${def.className ?? ''}`, onOpen: () => def.render.call(def, win.body) })
  win.body.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-uid]')
    if (!b) return
    def.click?.call(def, b, win)
  })
  wins[id] = { win }
  return wins[id]
}

export function openWindow(id) {
  if (!DEFS[id]) return
  ;(wins[id] ?? build(id)).win.open()
}

// Open windows follow the state.
on('any', (kind) => {
  if (kind === 'slide' || kind === 'xp') {
    if (wins.rebirth?.win.isOpen()) rerender('rebirth')
    return
  }
  if (kind === 'second') {
    if (wins.gifts?.win.isOpen()) rerender('gifts')
    return
  }
  for (const id of Object.keys(wins)) if (id !== 'settings') rerender(id)
})

export { replay }
