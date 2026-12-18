import { defineConfig } from 'vite'

// Modules statically imported by the landing entry (src/main.js) stay in the
// lightweight index bundle (~90 KB) so the title screen never fetches Three.js
// or the 3D engine before the player starts.
const entryModules = new Set([
  'main.js',
  'rider-kit.js',
  'preferences.js',
  'sound.js',
  'soundscape.js',
  'audio-loops.js',
  'footsteps.js',
  'passing.js',
  'music.js',
  'music-tracks.js',
  'snow-contact.js',
  'rider-stats.js',
  'line-challenge.js',
  'lines.js',
  'stats-observer.js',
  'replay-contract.js',
  'holiday.js',
  'provisions.js',
  'pwa.js',
])

// On-demand title modals stay out of game-core so cold boot never fetches them.
const modalModules = new Set([
  'guide.js',
  'changing-room.js',
  'fitting-room.js',
  'stats-ui.js',
  'holiday-view.js',
])

// CSS files imported by the landing entry stay in index.css; modal-only CSS
// stays separate; play-mode CSS bundles into game-core.css (keeping
// replay-photo.css separate so its cascade order after stats-replay.css holds).
const entryCss = new Set(['style.css', 'lobby.css', 'holiday.css', 'resort-life.css', 'replay-photo.css'])

export default defineConfig({
  build: {
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1300,
    rolldownOptions: {
      input: { index: 'index.html', trailer: 'trailer/index.html' },
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three',
              priority: 30,
              test: /\/node_modules\/three\//,
            },
            {
              name: 'game-core',
              priority: 20,
              includeDependenciesRecursively: false,
              test(id) {
                const m = id.match(/\/src\/([^/?#]+\.(?:js|css))(?:$|\?)/)
                if (!m) return false
                const file = m[1]
                if (file.endsWith('.css')) return !entryCss.has(file)
                return !entryModules.has(file) && !modalModules.has(file)
              },
            },
          ],
        },
      },
    },
  },
})
