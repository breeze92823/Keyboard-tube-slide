import { Vector3 } from 'three'
import { onKey } from './input.js'
import { setting } from './state.js'

// World interaction: things you walk up to (buy a tube, buy a slide, pick up the key)
// register here; the nearest one in range shows one big prompt button over the HUD.
// E or a tap on the prompt fires it. Also: floating "+N" texts that rise from a 3D
// point (training gains, pickups), drawn as DOM so they stay crisp on every screen.
const items = []
let camera = null
let current = null

const prompt = document.createElement('button')
prompt.type = 'button'
prompt.className = 'ix-prompt'
prompt.hidden = true
prompt.innerHTML = '<span class="ix-key">E</span><span class="ix-text"><b></b><small></small></span>'
document.body.append(prompt)
const promptTitle = prompt.querySelector('b')
const promptSub = prompt.querySelector('small')

const floatLayer = document.createElement('div')
floatLayer.className = 'ix-floats'
document.body.append(floatLayer)

// item: { x, z, radius, title(): string, sub(): string, action(), enabled?(): bool, tone?(): 'buy'|'ok'|'locked' }
export function register(item) {
  items.push(item)
  return item
}

function fire() {
  if (current && current.enabled?.() !== false) current.action(prompt)
}
prompt.addEventListener('click', fire)
onKey('KeyE', fire)

let lastTitle = ''
let lastSub = ''
let lastTone = ''
export function updateInteract(px, pz, blocked = false) {
  let best = null
  let bestD = Infinity
  if (!blocked) {
    for (const it of items) {
      if (it.enabled?.() === false) continue
      const d = Math.hypot(px - it.x, pz - it.z)
      if (d < it.radius && d < bestD) {
        best = it
        bestD = d
      }
    }
  }
  current = best
  prompt.hidden = !best
  if (!best) return
  const t = best.title()
  const s = best.sub?.() ?? ''
  const tone = best.tone?.() ?? 'buy'
  if (t !== lastTitle) promptTitle.textContent = lastTitle = t
  if (s !== lastSub) promptSub.textContent = lastSub = s
  if (tone !== lastTone) prompt.dataset.tone = lastTone = tone
}

// --- Floating texts --------------------------------------------------------------------
const v = new Vector3()
export function setCamera(cam) {
  camera = cam
}
export function toScreen(x, y, z) {
  if (!camera) return null
  v.set(x, y, z).project(camera)
  if (v.z > 1) return null
  return [(v.x * 0.5 + 0.5) * window.innerWidth, (-v.y * 0.5 + 0.5) * window.innerHeight]
}
let floats = 0
// A rising, popping text at a 3D point. cls: 'slide' | 'wins' | 'big' | 'bad'.
export function floatText(x, y, z, text, cls = 'slide') {
  if (cls !== 'bad' && !setting('popups')) return // Settings > Pop Ups
  const p = toScreen(x, y, z)
  if (!p || floats > 14) return
  floats++
  const e = document.createElement('div')
  e.className = `ix-float ${cls}`
  e.textContent = text
  const jx = (Math.random() - 0.5) * 60
  e.style.left = `${p[0] + jx}px`
  e.style.top = `${p[1]}px`
  floatLayer.append(e)
  const a = e.animate(
    [
      { transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0 },
      { transform: 'translate(-50%,-90%) scale(1.25)', opacity: 1, offset: 0.18 },
      { transform: 'translate(-50%,-140%) scale(1)', opacity: 1, offset: 0.6 },
      { transform: 'translate(-50%,-230%) scale(0.85)', opacity: 0 },
    ],
    { duration: 1100, easing: 'cubic-bezier(.2,.7,.3,1)' },
  )
  a.onfinish = a.oncancel = () => {
    e.remove()
    floats--
  }
}
