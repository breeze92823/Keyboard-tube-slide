// The only place Boxity URLs come from (docs.bloxity.io > Environments): the platform tells the
// game whether it runs on prod, stage or local. Production when nothing was told.
const PROD = {
  env: 'prod',
  apiUrl: 'https://api.bloxity.io',
  playUrl: 'https://play.bloxity.io',
  portalUrl: 'https://bloxity.io',
  staticUrl: 'https://static.bloxity.io',
}

export function boxityEnv() {
  try {
    const env = window.Legion?.SDK?.environment?.()
    if (env?.apiUrl) return env
  } catch {
    // Fall through to what the page was told.
  }
  const told = typeof window !== 'undefined' ? window.BLOXITY_ENV : null
  return told?.apiUrl ? told : PROD
}
