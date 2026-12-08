import { defineConfig } from 'vite'

// Relative asset paths so the zipped dist/ runs from any Bloxity host path.
// es2022 for top-level await in main.js (Rapier's wasm init).
// Dev server only: a standalone localhost page is told to use the real Boxity platform (the SDK
// would otherwise look for a local one). Never part of a build: deployed pages are told by Boxity.
const BOXITY_DEV_ENV = { env: 'prod', apiUrl: 'https://api.bloxity.io', playUrl: 'https://play.bloxity.io', portalUrl: 'https://bloxity.io', staticUrl: 'https://static.bloxity.io' }
const boxityDevEnv = {
  name: 'boxity-dev-env',
  apply: 'serve',
  transformIndexHtml: () => [{ tag: 'script', children: `window.BLOXITY_ENV = ${JSON.stringify(BOXITY_DEV_ENV)}`, injectTo: 'head-prepend' }],
}

export default defineConfig({
  plugins: [boxityDevEnv],
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 }, // rapier3d-compat inlines its wasm
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
})
