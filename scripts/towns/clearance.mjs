// Characterise the actual routes, decks and camera arrivals without importing
// DOM-dependent scene builders into the offline cartography step.
import { readFileSync } from 'node:fs'
import { height } from '../height.mjs'
import { at, bearing, distance, point, prepare, widthAt, wrap } from '../../src/routes.js'
import { mountainRoad, tunnelDepth } from '../../src/road.js'
import { arrivalRoad } from '../../src/mountain-arrival.js'
import { liftLines } from '../../src/lift-lines.js'
import { fallLine } from '../../src/motion.js'
import { bays, garage, markerPoles, townLanes } from '../../src/town-lanes.js'
import { kandaharBays, kandaharDetails } from '../../src/kandahar.js'
import { streetRoad } from '../../src/sestriere-drive.js'
import { streets } from '../../src/town-survey.js'
import { arcadeType } from '../../src/sestriere-architecture.js'
import { centreLine, promenade, squarePlaces, squareLamps, walkingSigns } from '../../src/sestriere-centre.js'

const a = JSON.parse(readFileSync(new URL('../../public/atlas.json', import.meta.url)))
a.runs.forEach(prepare)
const pass = mountainRoad(a.road, height)
const ground = pass.terrain
const lines = liftLines(a, ground)
const approach = arrivalRoad(ground, pass, undefined, [1.5], lines.buildings)
const paths = a.runs.map((r) => {
  const n = Math.ceil(r.len / 8)
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = (i * r.len) / n
    return [...at(r, d), widthAt(r, d) / 2]
  })
})
const huts = a.huts.map((h) => {
  const uphill = fallLine(ground, h.p, 5).yaw + Math.PI
  const lift = a.lifts.reduce((b, l) => (distance(l.p.at(-1), h.p) < distance(b.p.at(-1), h.p) ? l : b))
  const approach = distance(lift.p.at(-1), h.p) < 130 && lines.landing(lift)
  const turn = approach ? Math.min(0.91, Math.max(-0.91, wrap(bearing(h.p, approach) - uphill))) : 0
  const yaw = h.front ?? uphill + turn
  return {
    name: h.name,
    deck: [...point(h.p, yaw, -3.85), 14.35, 16.6, yaw],
    stairs: [...point(h.p, yaw, h.front == null ? 5.5 : 7.45), 6, h.front == null ? 3.5 : 7.4, yaw],
  }
})
const passRoad = []
for (let d = 0; d < pass.len; d += 3) passRoad.push([...at(pass, d), tunnelDepth(d)])
const via = streetRoad(ground, pass)
// Obtain the exact same booth, railings and signposts as the drive,
// without keeping another copy of the offsets in the street planner.
const lot = kandaharDetails({ box() {}, line() {} }, ground)
const roadside = markerPoles(townLanes(ground, pass, via)).map(({ p, yaw }) => [...p, 0.12, 0.12, yaw])
console.log(
  JSON.stringify({
    paths,
    huts,
    passRoad,
    approach: approach.road.p.map((p, i) => [...p, approach.wide[i]]),
    via: via.road.p,
    streets: [...streets, ...centreLine],
    promenade,
    squarePlaces,
    squareLamps,
    bays: [...bays, ...kandaharBays(bays.length + 1)].map(({ p, w, l, yaw }) => [...p, w, l, yaw]),
    lot: [...lot, ...garage.walls, ...garage.columns, ...roadside],
    walkingSigns,
    blocks: a.quarter.map((b) => arcadeType(b) ?? b.use),
    cable: a.lifts.map((l) =>
      l.carpet ? l.p.map((p) => [...p, 0]) : l.rope.map((k) => [...k.p, k.h - ground(...k.p)]),
    ),
  }),
)
