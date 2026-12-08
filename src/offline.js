// Offline rewards: come back after a break and a "Welcome Back!" window pays for the time away
// (OFFLINE in config). Signed-in players' time away is measured and held by the server (net.js
// `offline` / claimOfflineServer, backend offline.ts) so it can only be claimed once; guests' comes
// from the browser save. The window counts the rewards up, shows how much of the 8 h cap was used,
// and offers x2 for a rewarded ad when Boxity has one. Closing it claims the normal amount, so
// nothing is ever lost by tapping X.
import './offline.css'
import { OFFLINE } from './config.js'
import { S, eggDef, grant, offlineReward, on } from './state.js'
import { createWindow, uiButton } from './uiWindow.js'
import { claimOfflineServer, net, ownsProgress, saveNow, verifyAdReward } from './net.js'
import { adsAvailable, showRewarded } from './bloxity.js'
import { eggThumb, tubeThumb } from './thumbs.js'
import { ICONS } from './hudIcons.js'
import { short } from './format.js'
import { burst, centre, flash } from './juice.js'
import { sfx } from './audio/index.js'
import { toast } from './feedback.js'

const MOON = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M40 6a26 26 0 1 0 18 40A22 22 0 0 1 40 6z" fill="#ffe14a" stroke="#15131c" stroke-width="5" stroke-linejoin="round"/><circle cx="22" cy="40" r="3" fill="#ffb21a"/><circle cx="30" cy="26" r="2" fill="#ffb21a"/></svg>`

// "3h 12m", "45m", "8h"
function away(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${Math.max(1, m)}m`
}

// busy(): true while something else owns the screen (intro, a run, another window, hatching).
export function createOffline({ busy }) {
  let offer = null // { seconds, server }
  let claimed = false
  let claiming = false
  let reward = null
  let retryAt = 0 // after a failed server claim, wait before offering again
  const win = createWindow({ title: 'Welcome Back!', icon: MOON, className: 'w-offline', onOpen: render, onClose: () => !claimed && claim(false) })

  function render() {
    reward = offlineReward(offer.seconds)
    const max = OFFLINE.maxHours * 3600
    const capped = offer.seconds >= max - 60
    const body = win.body
    body.innerHTML = `
      <div class="ofl-head uiw-text">You were away for <b>${away(offer.seconds)}</b></div>
      <div class="ofl-sub">Your tube kept sliding while you were gone!</div>
      <div class="ofl-cards">
        <div class="ofl-card slide"><img alt="" src="${tubeThumb(S.tube) ?? ''}"><span class="ofl-num uiw-text" data-to="${reward.slide}">+0</span><span class="ofl-lab">Slide</span></div>
        <div class="ofl-card wins"><span class="ofl-ico">${ICONS.trophy}</span><span class="ofl-num uiw-text" data-to="${reward.wins}">+0</span><span class="ofl-lab">Wins</span></div>
        ${reward.egg ? `<div class="ofl-card egg"><img alt="" src="${eggThumb(eggDef(reward.egg).color) ?? ''}"><span class="ofl-num uiw-text">+1</span><span class="ofl-lab">${eggDef(reward.egg).name}</span></div>` : ''}
      </div>
      <div class="ofl-cap"><div class="ofl-bar"><span style="width:${Math.min(100, (offer.seconds / max) * 100).toFixed(1)}%"></span></div>
        <div class="ofl-capt">${capped ? `MAX ${OFFLINE.maxHours}h reached! Come back sooner to never miss any.` : `Offline rewards build up for ${OFFLINE.maxHours}h`}</div></div>
      <div class="ofl-btns"></div>`
    const btns = body.querySelector('.ofl-btns')
    btns.append(uiButton('CLAIM', 'green', () => claim(false), 'ofl-claim'))
    if (adsAvailable()) btns.append(uiButton(`CLAIM x2 <span class="ofl-ad">▶ AD</span>`, 'green', (e) => claimDouble(e.currentTarget), 'ofl-x2'))
    countUp(body)
  }
  // Numbers roll up to their value (it reads as "earning", not a static label).
  function countUp(body) {
    const els = [...body.querySelectorAll('.ofl-num[data-to]')]
    const t0 = performance.now()
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 1100)
      const e = 1 - Math.pow(1 - k, 3)
      for (const el of els) el.textContent = `+${short(Number(el.dataset.to) * e)}`
      if (k < 1 && win.isOpen()) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    sfx.claimReward()
  }

  async function claim(double, from = null) {
    if (claimed || claiming || !offer) return
    claiming = true
    try {
      // The server owns a signed-in player's offline time: it has to agree first.
      if (offer.server) {
        const r = await claimOfflineServer()
        if (!r?.ok) {
          if (r?.reason === 'none') offer = null // already claimed elsewhere
          else {
            toast("Couldn't reach the server. Your offline rewards are kept for later!", 'bad')
            retryAt = performance.now() + 60_000
          }
          if (win.isOpen() && !offer) win.close()
          return
        }
        reward = offlineReward(r.seconds)
      }
      claimed = true
      const k = double ? 2 : 1
      const out = grant({ type: 'bundle', items: [{ type: 'slide', n: reward.slide * k }, { type: 'wins', n: reward.wins * k }, ...(reward.egg ? [{ type: 'egg', egg: reward.egg }] : [])] })
      const at = from ?? win.body.querySelector('.ofl-cards')
      if (at?.isConnected) {
        burst(...centre(at), 'coins')
        burst(...centre(at), 'big')
      }
      flash('gold')
      sfx.gift('trophy')
      toast(`Welcome back! ${out.text.join('  ')}`, 'good')
      offer = null
      saveNow() // stamps the browser save's time too, so a guest can't claim the same break twice
      if (win.isOpen()) win.close()
    } finally {
      claiming = false
    }
  }
  let watching = false
  async function claimDouble(button) {
    if (watching) return
    watching = true
    try {
      const res = await showRewarded('offline-x2')
      const ok = res.status === 'completed' && (res.rewardToken ? (await verifyAdReward(res.rewardToken))?.ok : false)
      if (!ok) return toast('No ad right now. Claiming the normal amount!', 'info'), claim(false, button)
      await claim(true, button)
    } finally {
      watching = false
    }
  }

  // Offers: from the server (signed in), or from the browser save once the save is known.
  on('offlineOffer', (o) => {
    offer = o
    claimed = false
  })
  let localChecked = false
  return {
    // Called once the save is known (main.js): guests get their browser-measured time away.
    saveKnown() {
      if (localChecked) return
      localChecked = true
      if (!ownsProgress() && !offer && net.localAway >= OFFLINE.minAway && S.introSeen) {
        offer = { seconds: Math.min(net.localAway, OFFLINE.maxHours * 3600), server: false }
        claimed = false
      }
    },
    update() {
      if (offer && !claimed && !claiming && !win.isOpen() && performance.now() > retryAt && !busy()) win.open()
    },
    pending: () => !!offer && !claimed,
  }
}
