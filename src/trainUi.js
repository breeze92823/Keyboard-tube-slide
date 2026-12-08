// The training-pad overlay, as in the reference: while the player sits on a pad an
// AUTO switch and a Stop button float above the Slide counter, big round "click me"
// bubbles (cursor icon + xN) pop up around the screen, and every gain pops a tube
// icon "+N" out of the player; some of them fly down into the Slide counter.
//  - bubble tiers: x1.5 green, x2 purple, x3 gold, x20 rainbow (rare)
//  - AUTO: free auto-tapping that also pops bubbles by itself
//  - Stop: steps the player off the pad
// Pure DOM + WAAPI (transforms / opacity only), element counts capped, fewer on phones.
import './trainUi.css'
import { COARSE_POINTER } from './config.js'
import { ICONS } from './hudIcons.js'
import { S, on, setting } from './state.js'
import { tubeThumb } from './thumbs.js'
import { counterPoint } from './hud.js'
import { burst } from './juice.js'
import { sfx } from './audio/index.js'

export const BUBBLES = [
  { mult: 1.5, cls: 'green', weight: 55, colors: ['#b8ff5a', '#ffffff', '#3ee04a'] },
  { mult: 2, cls: 'purple', weight: 25, colors: ['#c58cff', '#ffffff', '#8a3cff'] },
  { mult: 3, cls: 'gold', weight: 15, colors: ['#ffe14a', '#ffffff', '#ffb21a'] },
  { mult: 20, cls: 'rainbow', weight: 5, colors: ['#ff4fd8', '#ffe14a', '#5fe8ff', '#5dff6a', '#ffffff'] },
]
const EVERY = [2.2, 4.2] // s between bubbles
const LIFE = 3.6 // s a bubble stays
const AUTO_TAP = 0.18 // s between auto taps
const AUTO_POP = 0.7 // s before AUTO pops a bubble
const MAX_POPS = COARSE_POINTER ? 10 : 18
const MAX_FLY = COARSE_POINTER ? 6 : 12
const AUTO_KEY = 'tube-slide.autoTrain'

const CURSOR = `<svg viewBox="0 0 100 100"><path d="M30 14l46 40-22 3 13 26-11 5-13-26-15 15z" fill="#fff" stroke="#15131c" stroke-width="6" stroke-linejoin="round"/><path d="M36 28v36l8-8" fill="none" stroke="#d6dcea" stroke-width="5" stroke-linecap="round"/></svg>`
const fmt = (m) => `x${m}`
const rnd = (a, b) => a + Math.random() * (b - a)
const h = (html) => {
  const t = document.createElement('template')
  t.innerHTML = html.trim()
  return t.content.firstElementChild
}

// hooks: { tap(), bubble(def, x, y), stop() }
export function createTrainUi(hooks) {
  const root = h(`<div class="trn" hidden>
    <div class="trn-hint ot">${COARSE_POINTER ? 'Tap to slide faster!' : 'Press any key or click to slide faster!'}</div>
    <div class="trn-panel">
      <button type="button" class="trn-auto" aria-pressed="false" aria-label="Auto train">
        <span class="trn-ico">${ICONS.rebirth}</span><span class="ot">AUTO</span><span class="trn-sw"><span></span></span>
      </button>
      <button type="button" class="trn-stop ot">Stop</button>
    </div>
  </div>`)
  const layer = h('<div class="trn-fx"></div>')
  document.body.append(root, layer)
  const autoBtn = root.querySelector('.trn-auto')
  const stopBtn = root.querySelector('.trn-stop')

  let tubeSrc = tubeThumb(S.tube)
  on('tubes', () => (tubeSrc = tubeThumb(S.tube)))

  let auto = localStorage.getItem(AUTO_KEY) === '1'
  const showAuto = () => {
    autoBtn.classList.toggle('on', auto)
    autoBtn.setAttribute('aria-pressed', String(auto))
  }
  showAuto()
  autoBtn.addEventListener('click', () => {
    auto = !auto
    localStorage.setItem(AUTO_KEY, auto ? '1' : '0')
    showAuto()
    sfx.toggle(auto)
  })
  stopBtn.addEventListener('click', () => {
    sfx.padLeave()
    hooks.stop()
  })
  // Presses on the overlay never also count as a training tap on the canvas below.
  for (const b of [autoBtn, stopBtn]) b.addEventListener('pointerdown', (e) => e.stopPropagation())

  // --- Click bubbles ----------------------------------------------------------------------
  let bubble = null // { el, def, age, popped }
  let nextIn = 1.2
  const pick = () => {
    let r = Math.random() * BUBBLES.reduce((a, b) => a + b.weight, 0)
    for (const b of BUBBLES) if ((r -= b.weight) < 0) return b
    return BUBBLES[0]
  }
  function spawn() {
    const def = pick()
    const tier = BUBBLES.indexOf(def)
    const el = h(`<button type="button" class="trn-bubble ${def.cls}" aria-label="Bonus ${fmt(def.mult)}"><span class="trn-bin">${CURSOR}</span><span class="trn-bx ot">${fmt(def.mult)}</span></button>`)
    // Somewhere round the middle, clear of the side columns and the bottom bar.
    // Between the HUD's left and right columns, under the pass bar, above the panel.
    const w = window.innerWidth
    const hh = window.innerHeight
    const rect = (s) => document.querySelector(s)?.getBoundingClientRect()
    const r = Math.max(44, Math.min(w, hh) * 0.09) + 8
    const x0 = (rect('.hud-left')?.right ?? w * 0.25) + r
    const x1 = (rect('.hud-right')?.left ?? w * 0.75) - r
    const y0 = (rect('.hud-pass')?.bottom ?? hh * 0.12) + r
    const y1 = (root.querySelector('.trn-hint')?.getBoundingClientRect().top || hh * 0.55) - r
    const x = x1 > x0 ? rnd(x0, x1) : w / 2
    const y = y1 > y0 ? rnd(y0, y1) : hh * 0.35
    el.style.left = `${x}px`
    el.style.top = `${y}px`
    const b = { el, def, tier, age: 0, popped: false, x, y }
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      e.preventDefault()
      pop(b)
    })
    layer.append(el)
    el.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.18)', opacity: 1, offset: 0.6 },
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      ],
      { duration: 320, easing: 'cubic-bezier(.3,1.5,.5,1)' },
    )
    sfx.bubbleSpawn(tier)
    bubble = b
  }
  function despawn(b, popped) {
    if (bubble === b) bubble = null
    b.popped = true
    const a = b.el.animate(
      popped
        ? [
            { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
            { transform: 'translate(-50%,-50%) scale(1.45)', opacity: 0 },
          ]
        : [
            { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
            { transform: 'translate(-50%,-50%) scale(0)', opacity: 0 },
          ],
      { duration: popped ? 180 : 260, easing: 'ease-in', fill: 'forwards' },
    )
    a.onfinish = () => b.el.remove()
  }
  function pop(b) {
    if (b.popped) return
    despawn(b, true)
    const r = b.el.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    burst(cx, cy, b.tier >= 3 ? 'big' : 'stars', b.def.colors, b.tier >= 3 ? 34 : 16)
    ring(cx, cy, b.def.cls)
    bigText(cx, cy, fmt(b.def.mult), b.def.cls)
    sfx.bubblePop(b.tier)
    nextIn = rnd(...EVERY)
    hooks.bubble(b.def, cx, cy)
  }
  function ring(x, y, cls) {
    const e = h(`<span class="trn-ring ${cls}"></span>`)
    e.style.left = `${x}px`
    e.style.top = `${y}px`
    layer.append(e)
    const a = e.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0.4)', opacity: 1 },
        { transform: 'translate(-50%,-50%) scale(2.2)', opacity: 0 },
      ],
      { duration: 450, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
    a.onfinish = () => e.remove()
  }
  function bigText(x, y, text, cls) {
    const e = h(`<span class="trn-big ot ${cls}">${text}</span>`)
    e.style.left = `${x}px`
    e.style.top = `${y}px`
    layer.append(e)
    const a = e.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0.3) rotate(-12deg)', opacity: 0 },
        { transform: 'translate(-50%,-80%) scale(1.3) rotate(4deg)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-50%,-110%) scale(1) rotate(0deg)', opacity: 1, offset: 0.7 },
        { transform: 'translate(-50%,-170%) scale(0.9)', opacity: 0 },
      ],
      { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
    a.onfinish = () => e.remove()
  }

  // --- "+N" tube pops and icons flying into the counter -------------------------------------
  let pops = 0
  let flying = 0
  let landed = 0
  // A tube icon + "+N" rising from screen point (x, y). kind: 'tick' | 'tap' | 'bonus'.
  function gainPop(x, y, text, kind = 'tick') {
    if (pops >= MAX_POPS || !setting('popups')) return
    pops++
    const e = h(`<span class="trn-pop ${kind}"><img alt="" src="${tubeSrc}"><span class="ot">${text}</span></span>`)
    const jx = rnd(-70, 70)
    const jy = rnd(-30, 20)
    e.style.left = `${x + jx}px`
    e.style.top = `${y + jy}px`
    layer.append(e)
    const rise = kind === 'bonus' ? 140 : 90
    const a = e.animate(
      [
        { transform: 'translate(-50%,-50%) scale(0.2)', opacity: 0 },
        { transform: 'translate(-50%,-60%) scale(1.2)', opacity: 1, offset: 0.15 },
        { transform: `translate(-50%,calc(-50% - ${rise * 0.5}px)) scale(1)`, opacity: 1, offset: 0.65 },
        { transform: `translate(-50%,calc(-50% - ${rise}px)) scale(0.8)`, opacity: 0 },
      ],
      { duration: kind === 'bonus' ? 1200 : 950, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
    a.onfinish = a.oncancel = () => {
      e.remove()
      pops--
    }
  }
  // A tube icon arcing from (x, y) into the Slide counter.
  function fly(x, y, delay = 0) {
    if (flying >= MAX_FLY) return
    flying++
    const [tx, ty] = counterPoint('slide')
    const e = h(`<img class="trn-fly" alt="" src="${tubeSrc}">`)
    layer.append(e)
    const sx = x + rnd(-40, 40)
    const sy = y + rnd(-30, 30)
    const mx = (sx + tx) / 2 + rnd(-120, 120)
    const my = Math.min(sy, ty) - rnd(60, 160)
    const at = (px, py, s, r) => `translate(${px}px,${py}px) translate(-50%,-50%) scale(${s}) rotate(${r}deg)`
    const a = e.animate(
      [
        { transform: at(sx, sy, 0.2, 0), opacity: 0 },
        { transform: at(sx, sy - 20, 1.15, -20), opacity: 1, offset: 0.15 },
        { transform: at(mx, my, 1, 90), opacity: 1, offset: 0.55 },
        { transform: at(tx, ty, 0.55, 200), opacity: 0.9 },
      ],
      { duration: 750, delay, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'backwards' },
    )
    a.onfinish = a.oncancel = () => {
      e.remove()
      flying--
      if (a.playState === 'finished') sfx.slideCollect(landed++)
    }
  }

  // A word bursting over the rider ("WHEEE!", "SPLASH!").
  function shout(x, y, text) {
    if (setting('popups')) bigText(x, y, text, 'water')
  }

  // --- Per frame ------------------------------------------------------------------------------
  let shown = false
  let tapT = 0
  return {
    gainPop,
    shout,
    fly,
    get auto() {
      return auto
    },
    // pad: the active pad or null; busy: a window / hatch is up.
    update(dt, pad, busy) {
      const want = !!pad && !busy
      if (want !== shown) {
        shown = want
        root.hidden = !want
        layer.classList.toggle('off', !want)
        if (!want && bubble) despawn(bubble, false)
        if (want) nextIn = Math.min(nextIn, 1.2)
      }
      if (!want) {
        if (!pad) landed = 0
        return
      }
      if (bubble) {
        bubble.age += dt
        if (auto && bubble.age > AUTO_POP) pop(bubble)
        else if (bubble.age > LIFE) {
          despawn(bubble, false)
          nextIn = rnd(...EVERY)
        } else bubble.el.classList.toggle('ending', bubble.age > LIFE - 0.9)
      } else if ((nextIn -= dt) <= 0) spawn()
      if (auto && (tapT += dt) >= AUTO_TAP) {
        tapT = 0
        hooks.tap(true)
      }
    },
  }
}
