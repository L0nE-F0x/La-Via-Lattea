// Would the snowpark work somewhere else?
//   node scripts/park-site.mjs <piste name or index> <gate in metres> [offset]
import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import { rideLine } from './park-rider.mjs'
import { parkRun, parkShape, parkSite } from '../src/park-shape.js'
import { at, bearing, nearest, prepare, widthAt, wrap } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'

const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
atlas.runs.forEach(prepare)
const [name = parkSite.run, gate = parkSite.gate, offset] = process.argv.slice(2)
const run = /^\d+$/.test(name) ? Number(name) : name
const line = parkRun(atlas.runs, run)
const start = Number(gate)
// The narrow jumps where the full ones would leave no room to pass.
let narrow = Infinity
for (let s = start; s < Math.min(start + 170, line.len); s += 5) narrow = Math.min(narrow, widthAt(line, s))
const own = run === parkSite.run && start === parkSite.gate
const site = own ? { ...parkSite } : { ...parkSite, run, gate: start, offset: undefined, slim: narrow < 27.5 }
if (offset !== undefined) site.offset = Number(offset)
const park = parkShape(line, height, site)
const snow = createSnowSurface(atlas.runs)
const last = park.features.at(-1)
let width = Infinity,
  bend = 0
for (let s = site.gate; s < last.lip + last.exit; s += 5) {
  width = Math.min(width, widthAt(line, s))
  bend = Math.max(bend, Math.abs(wrap(bearing(at(line, s), at(line, s + 10)) - park.axis)))
}
const degrees = (bend * 180) / Math.PI
// The least piste left beside any of the shaped snow.
let spare = Infinity
for (const f of park.features)
  for (let u = f.reach[0]; u < f.exit; u += 0.5)
    for (let v = -f.half; v <= f.half; v += 0.5) {
      const p = f.place(u, v)
      if (park.lift(...p) < 0.05) continue
      const { s, d } = nearest(line, p)
      spare = Math.min(spare, widthAt(line, s) / 2 - d)
    }
console.log(
  `${line.name}, ${line.len.toFixed(0)} m long, gate at ${site.gate} m, jumps ${park.spec.offset.toFixed(1)} m off centre`,
)
console.log(
  `Narrowest ${width.toFixed(0)} m (28 for the full jumps), ${site.slim ? 'slim' : 'full'} jumps, bends ${degrees.toFixed(0)}° (wants under 6)`,
)
console.log(
  park.features.map((f) => `${f.size} at ${f.lip.toFixed(0)} m with a ${f.deck} m table`).join(', '),
)
console.log(
  spare > 0 ? `At least ${spare.toFixed(1)} m to the edge` : `${(-spare).toFixed(1)} m over the edge`,
)
for (const [label, charge] of [
  ['Coasting', 0],
  ['Light pop', 0.3],
]) {
  const { jumps, finished } = rideLine(park, snow, { charge })
  const say = (j) =>
    `${j.size} ${j.speed.toFixed(0)} m/s ${j.distance.toFixed(0)} m ${j.time.toFixed(1)} s ${j.zone}${j.caught ? ' fall' : j.save ? ' rough' : ''}`
  console.log(
    label + ': ' + (jumps.map(say).join(' | ') || 'no jumps') + (finished ? '' : ' (never reached the end)'),
  )
}
