import { sfx } from './audio/index.js'
import { burst, centre, flash } from './juice.js'
import { burst3d, RAINBOW } from './fx3d.js'
import { replay } from './uiWindow.js'
import { setting } from './state.js'

// Shared "that worked" / "no" feedback for every purchase and claim in the game:
// sound, a burst of UI particles from the pressed control, sparkles in the world,
// and a toast at the top of the screen.
const toasts = document.createElement('div')
toasts.className = 'toasts'
document.body.append(toasts)

// Pop Ups off (Settings): only the toasts that explain a refusal ('bad') still show.
export function toast(msg, kind = 'info') {
  if (kind !== 'bad' && !setting('popups')) return
  const t = document.createElement('div')
  t.className = `toast ${kind}`
  t.textContent = msg
  toasts.append(t)
  while (toasts.children.length > 3) toasts.firstChild.remove()
  setTimeout(() => {
    t.classList.add('out')
    setTimeout(() => t.remove(), 350)
  }, 2400)
}

// Haptics on phones (Settings > Vibration). pattern: ms or [on, off, on ...].
export function vibrate(pattern = 20) {
  if (!setting('vibration') || typeof navigator.vibrate !== 'function') return
  try {
    navigator.vibrate(pattern)
  } catch {
    // Not allowed here.
  }
}

// el: the pressed DOM element (or null); at: [x, y, z] world point for sparkles.
export function bought(el, at, msg) {
  sfx.purchase()
  vibrate(30)
  if (el?.isConnected) burst(...centre(el), 'coins')
  if (at) burst3d(at[0], at[1], at[2], { n: 40, colors: RAINBOW, speed: [3, 8], up: 4, life: [0.6, 1.2], size: [0.4, 0.8] })
  if (msg) toast(msg, 'good')
}

export function claimed(el, msg, big = false) {
  sfx.gift('trophy')
  if (el?.isConnected) burst(...centre(el), big ? 'big' : 'stars')
  if (big) flash('gold')
  if (msg) toast(msg, 'good')
}

export function denied(el, msg) {
  sfx.deny()
  vibrate([12, 40, 12])
  if (el?.isConnected) replay(el, 'shake')
  if (msg) toast(msg, 'bad')
}
