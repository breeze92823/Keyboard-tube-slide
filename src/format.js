// Number and time formatting for the HUD and signs: 22.3K, 1.8M, 1m 30s.
const UNITS = ['', 'K', 'M', 'B', 'T', 'Qd', 'Qn', 'Sx', 'Sp', 'Oc', 'No', 'Dc']

export function short(n) {
  n = Math.floor(Number(n) || 0)
  const neg = n < 0
  n = Math.abs(n)
  if (n < 1000) return (neg ? '-' : '') + n
  let i = 0
  let v = n
  while (v >= 1000 && i < UNITS.length - 1) {
    v /= 1000
    i++
  }
  const s = v >= 100 ? Math.floor(v).toString() : v >= 10 ? (Math.floor(v * 10) / 10).toString() : (Math.floor(v * 100) / 100).toString()
  return (neg ? '-' : '') + s + UNITS[i]
}

// 1,234,567
export const commas = (n) => Math.floor(n).toLocaleString('en-US')

export function mult(m) {
  if (m >= 100) return short(m)
  return (Math.round(m * 100) / 100).toString()
}

export function clock(seconds) {
  seconds = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h) return `${h}h ${m}m`
  if (m) return `${m}m ${s}s`
  return `${s}s`
}
