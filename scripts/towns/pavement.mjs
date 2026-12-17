// Probe the same asphalt, groomed snow and near ground triangles as scenery.
// Read [x,z] pairs from stdin as Float64. Write one Float32 height per point.
import { readFileSync, writeFileSync } from 'node:fs'
import { approachMask, entrances } from '../../src/entrances.js'
import { objectAt, seat } from '../../src/town-ground.js'
import { height } from '../height.mjs'
import { prepare } from '../../src/routes.js'
import { mountainRoad } from '../../src/road.js'
import { arrivalRoad } from '../../src/mountain-arrival.js'
import { liftLines } from '../../src/lift-lines.js'
import { streetRoad } from '../../src/sestriere-drive.js'
import { villageSurface } from '../../src/base-ground.js'
import { centreNetwork } from '../../src/sestriere-centre.js'
import { paveStreets, townLanes } from '../../src/town-lanes.js'
import { villageLayout } from '../../src/village-motor.js'
import { createSnowSurface } from '../../src/snow-surface.js'

const a = JSON.parse(readFileSync(new URL('../../public/atlas.json', import.meta.url)))
a.runs.forEach(prepare)
const pass = mountainRoad(a.road, height)
const H = pass.terrain
const snow = createSnowSurface(a.runs)
const step = +process.argv[3] || 1.5
const terrain = villageSurface(H, snow, step)
const area = Number(process.argv[2])
function street() {
  if (area) {
    const { paved, bounds, near } = villageLayout(area)
    const { grid } = paveStreets(H, snow, paved, bounds)
    return (x, z) => Math.max(terrain(x, z), H(x, z), near(x, z) ? grid(x, z) : -Infinity)
  }
  const via = streetRoad(H, pass, snow)
  const valley = arrivalRoad(H, pass, snow, [step], liftLines(a, H).buildings)
  const town = townLanes(H, pass, via, snow)
  const centre = centreNetwork(H, snow, town, valley)
  return (x, z) =>
    Math.max(terrain(x, z), H(x, z), via.walk(x, z), town.walk(x, z), valley.walk(x, z), centre.surface(x, z))
}
const ground = street()
const input = readFileSync(0)
if (process.argv.includes('--trees')) {
  // The terminal's runtime clearance uses grid cells beyond the footprint.
  // Compare the bare ground used by woodland to both pavement grids.
  const lines = liftLines(a, H)
  const approach = approachMask(entrances(a, lines, H))
  const points = JSON.parse(input.toString('utf8'))
  const reject = []
  for (const [index, [x, z]] of points.entries()) {
    if (
      snow.contains(x, z) ||
      lines.liftClear(x, z) ||
      approach(x, z) ||
      Math.abs(H(x, z) - ground(x, z)) > 0.18
    )
      reject.push(index)
  }
  writeFileSync(1, JSON.stringify(reject))
} else if (process.argv.includes('--fit')) {
  const groups = JSON.parse(input.toString('utf8'))
  const reject = []
  for (const [i, row] of groups.entries()) {
    const o = objectAt(row)
    const { warp, spread, y } = seat(o, ground)
    if (
      warp > 0.019 ||
      !Number.isFinite(y) ||
      (o.person && spread > 0.056) ||
      (o.car && ground(o.x, o.z) - y > 0.09)
    )
      reject.push(i)
  }
  writeFileSync(1, JSON.stringify(reject))
} else {
  const points = new Float64Array(input.buffer, input.byteOffset, input.byteLength / 8)
  const out = new Float32Array(points.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = ground(points[i * 2], points[i * 2 + 1])
  writeFileSync(1, out)
}
