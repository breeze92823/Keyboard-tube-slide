import { PETS, RARITY, RARITY_COLORS } from './config.js'
import { eggThumb, petThumb } from './thumbs.js'
import { sfx } from './audio/index.js'
import { burst, flash } from './juice.js'

// The hatch show: the eggs drop in, rock harder and harder, crack with a flash, and
// the pets pop out over spinning rays with their rarity and multiplier. A tap skips.
// fast = auto-open (shorter wobble).
const layer = document.createElement('div')
layer.className = 'hatch'
layer.hidden = true
document.body.append(layer)
let busy = false
let skip = null
export const hatching = () => busy

layer.addEventListener('pointerdown', () => skip?.())

const wait = (ms) =>
  new Promise((res) => {
    const t = setTimeout(res, ms)
    skip = () => {
      clearTimeout(t)
      res()
    }
  })

export async function playHatch(results, eggColor, fast = false) {
  if (busy) return
  busy = true
  layer.hidden = false
  layer.innerHTML = ''
  layer.className = `hatch n${results.length}`
  const cells = results.map((r) => {
    const cell = document.createElement('div')
    cell.className = 'hatch-cell'
    cell.innerHTML = `<div class="hatch-rays"></div><img class="hatch-egg" alt="" src="${eggThumb(eggColor)}"><img class="hatch-pet" alt="" src="${petThumb(r.pet)}"><div class="hatch-name"></div><div class="hatch-rarity"></div>`
    cell.querySelector('.hatch-name').textContent = PETS[r.pet].name
    const rar = cell.querySelector('.hatch-rarity')
    rar.textContent = `${RARITY[r.rarity]}  •  x${PETS[r.pet].mult}`
    cell.style.setProperty('--rc', RARITY_COLORS[r.rarity])
    layer.append(cell)
    return cell
  })
  const wobble = fast ? 700 : 1500
  layer.classList.add('in')
  sfx.eggWobble(wobble / 1000)
  for (const c of cells) c.classList.add('wobble')
  await wait(wobble)
  sfx.eggCrack()
  flash('white')
  const top = Math.max(...results.map((r) => r.rarity))
  for (const c of cells) {
    c.classList.remove('wobble')
    c.classList.add('open')
    const r = c.getBoundingClientRect()
    burst(r.left + r.width / 2, r.top + r.height / 2, top >= 3 ? 'big' : 'stars')
  }
  sfx.reveal(top)
  if (top >= 4) flash('gold')
  await wait(fast ? 900 : 1900)
  layer.classList.add('out')
  await new Promise((res) => setTimeout(res, 220))
  layer.hidden = true
  layer.className = 'hatch'
  skip = null
  busy = false
}
