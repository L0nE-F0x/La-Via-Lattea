// Report the legacy scenery that can actually be drawn, after the piste
// and lift-lane filter. This is also the set of gameplay reservations.
import { readFileSync } from 'node:fs'
import { height } from '../height.mjs'
import { liftLines } from '../../src/lift-lines.js'
import { prepare, at } from '../../src/routes.js'
import { entrances } from '../../src/entrances.js'
import { baseArrival } from '../../src/base-ground.js'
import { nearestAreaLift, resolveVillagePlaces } from '../../src/village-landmark-sites.js'
import { villageDrives } from '../../src/village-drives.js'

const a = JSON.parse(readFileSync(new URL('../../public/atlas.json', import.meta.url)))
a.runs.forEach(prepare)
const lines = liftLines(a, height)
const doors = entrances(a, lines, height)
const features = resolveVillagePlaces(a, height)
console.log(
  JSON.stringify({
    bases: a.areas.map((ar) => baseArrival(ar, nearestAreaLift(a, ar))),
    buildings: lines.buildings,
    gates: lines.stations.map((st) => ({
      name: st.l.name,
      entrance: st.entrance,
      lane: st.lane,
      blocks: st.blocks,
    })),
    clear: lines.lanes,
    starts: a.runs.map((r) => at(r, lines.start(r, Math.min(20, r.len / 4)))),
    exits: a.lifts.flatMap((l) => [lines.landing(l), lines.landing(l, false)]),
    doors,
    features: features.map(({ p, name, area, boxes, visit }) => ({ p, name, area, boxes, visit })),
    drives: villageDrives,
  }),
)
