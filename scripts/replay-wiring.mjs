import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The handful of lines that connect the replay to the game. They touch files
// that several people are editing, so they live here until those settle.
//   node scripts/replay-wiring.mjs          show whether the patch still fits
//   node scripts/replay-wiring.mjs --write  apply it to src/game.js
// scripts/replay-film.mjs applies the same lines in memory.
const edits = [
  [
    'import the replay',
    "import { effects } from './effects.js'\n",
    "import { effects } from './effects.js'\nimport { createReplay } from './replay.js'\n",
  ],
  [
    'record the picture, the snow and the guests',
    '  const fx = effects(view, a, prefs, world, deck)\n',
    `  const replay = createReplay({
    view,
    prefs,
    boxes: () => [...world.solids, ...world.barriers, ...deck.boxes],
    posts: () => towers,
    markers: () => world.flexible,
    surround: (q) => world.update(q, time, ride, mode, clock, queue),
    calm: () => reducedMotion.matches,
  })
  const fx = replay.effects(effects(view, a, prefs, world, deck))
  const held = ui.paused
  ui = { ...ui, paused: () => replay.active || held() }
`,
  ],
  [
    'hand the trick result to the tape',
    '  function award({ degrees, points, grab, save, flip, flipDenied }) {\n',
    `  function award({ degrees, points, grab, save, flip, flipDenied }) {
    replay.mark('trick', { degrees, points, grab, flip, save, switch: body.switch })
`,
  ],
  [
    'let a replay have the frame',
    "    if (ui.paused() && $('#panel').matches('.conversation[open]')) {\n",
    `    if (replay.active) {
      replay.frame(dt)
      return
    }
    if (ui.paused() && $('#panel').matches('.conversation[open]')) {
`,
  ],
  [
    'offer it to the interface',
    '    action,\n    clear: () =>',
    '    action,\n    replay: replay.engine,\n    clear: () =>',
  ],
]

// These go in as well once the snowpark is in the game.
const park = [
  [
    'keep the cameras out of the park furniture',
    'boxes: () => [...world.solids, ...world.barriers, ...deck.boxes],',
    'boxes: () => [...world.solids, ...world.barriers, ...deck.boxes, ...park.boxes(0)],',
  ],
  [
    'tell the tape which kicker it was',
    '    if (jump) body.landing.jump = jump\n',
    `    if (jump) {
      body.landing.jump = jump
      replay.mark('landing', jump)
    }
`,
  ],
]

export function wire(source) {
  if (source.includes("from './replay.js'")) return source
  const list = source.includes("from './snowpark.js'") ? [...edits, ...park] : edits
  for (const [what, before, after] of list) {
    if (source.split(before).length !== 2) throw Error(`Cannot ${what}: src/game.js has changed there`)
    source = source.replace(before, () => after)
  }
  return source
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../src/game.js', import.meta.url)
  const source = readFileSync(file, 'utf8')
  const wired = wire(source)
  if (process.argv.includes('--write')) writeFileSync(file, wired)
  console.log(
    wired === source ? 'Already wired' : process.argv.includes('--write') ? 'Wired' : 'The patch fits',
  )
}
