// Apply regional surveys after rebuilding the OSM atlas and both DEM grids.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { height } from './height.mjs'
import { prepare, at } from '../src/routes.js'
const load = (path) => JSON.parse(readFileSync(path))
const atlasFile = 'public/atlas.json'
const a = load(atlasFile)
const folder = process.argv[2]
const { quarter, towers } = load(join(folder, 'quarter.json'))
const widths = load(join(folder, 'widths.json'))
a.quarter = quarter
a.towers = towers
a.houses = a.houses.filter(
  ([x, z]) => !(x > -490 && x < 170 && z > 332 && z < 564) && !(x > -440 && x < 310 && z > -200 && z <= 332),
)
for (const [i, values] of Object.entries(widths)) Object.assign(a.runs[i], values)
for (const l of a.lifts) l.h = Math.round(height(...l.p.at(-1)))
// La Baita occupies the Via Louset block. Locate the dining deck
// outside the wall and align it with the front of the restaurant.
const baita = a.huts.find((h) => h.area === 0 && h.name === 'La Baita')
if (baita) {
  baita.p = [-44.92, 288.52]
  baita.front = -1.141811
}
for (const h of a.huts) h.h = Math.round(height(...h.p))
for (const r of a.runs) {
  const line = prepare({ p: r.p })
  const n = Math.min(64, Math.max(8, Math.ceil(line.len / 20)))
  // Equal horizontal intervals. Store metres relative to the start so the
  // profile is also available in the pre-game map, before the DEM loads.
  r.h = Math.round(height(...r.p[0]))
  r.profile = Array.from(
    { length: n + 1 },
    (_, i) => Math.round(height(...at(line, (i * line.len) / n))) - r.h,
  )
}
writeFileSync(atlasFile, JSON.stringify(a))
