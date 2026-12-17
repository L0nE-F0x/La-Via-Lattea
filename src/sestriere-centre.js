import { centreRoads, viaPinerolo, viaLouset, fraiteveSquare, kandaharLot } from './centre-survey.js'
import { clamp, mix } from './math.js'
import { lotEdge } from './kandahar.js'
import { point, prepare, smoothRoad } from './routes.js'
import { paveStreets } from './town-lanes.js'

// Share an index between the asphalt mesh, tyres, and the street name.
// Buckets include the snow shoulder. Never scan the full SP23 per vertex.
function corridor(lanes) {
  let minCX = Infinity,
    maxCX = -Infinity,
    minCZ = Infinity,
    maxCZ = -Infinity
  const entries = []
  for (const lane of lanes) {
    const p = lane.line.p
    const half = lane.half
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        [c, d] = p[i],
        u = c - a,
        v = d - b
      const segment = { lane, half, a, b, u, v, inv: 1 / (u * u + v * v || 1) }
      const x0 = Math.floor((Math.min(a, c) - 17) / 16)
      const x1 = Math.floor((Math.max(a, c) + 17) / 16)
      const z0 = Math.floor((Math.min(b, d) - 17) / 16)
      const z1 = Math.floor((Math.max(b, d) + 17) / 16)
      if (x0 < minCX) minCX = x0
      if (x1 > maxCX) maxCX = x1
      if (z0 < minCZ) minCZ = z0
      if (z1 > maxCZ) maxCZ = z1
      entries.push(segment, x0, x1, z0, z1)
    }
  }
  const spanX = maxCX - minCX + 1
  const spanZ = maxCZ - minCZ + 1
  const cells = entries.length ? new Array(spanX * spanZ) : null
  for (let idx = 0; idx < entries.length; idx += 5) {
    const seg = entries[idx],
      x0 = entries[idx + 1],
      x1 = entries[idx + 2],
      z0 = entries[idx + 3],
      z1 = entries[idx + 4]
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const k = x - minCX + (z - minCZ) * spanX
        let bucket = cells[k]
        if (!bucket) cells[k] = bucket = []
        bucket.push(seg)
      }
  }
  return (x, z, hit) => {
    if (!cells) return 99
    const cx = Math.floor(x / 16)
    if (cx < minCX || cx > maxCX) return 99
    const cz = Math.floor(z / 16)
    if (cz < minCZ || cz > maxCZ) return 99
    const candidates = cells[cx - minCX + (cz - minCZ) * spanX]
    if (!candidates) return 99
    let best = 99
    for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i]
      const dx = x - s.a,
        dz = z - s.b
      let t = (dx * s.u + dz * s.v) * s.inv
      if (t < 0) t = 0
      else if (t > 1) t = 1
      const ex = dx - t * s.u,
        ez = dz - t * s.v
      const d2 = ex * ex + ez * ez
      const limit = best + s.half
      if (limit <= 0 || d2 >= limit * limit) continue
      const d = Math.sqrt(d2) - s.half
      if (d >= best) continue
      best = d
      if (hit) hit.lane = s.lane
    }
    return best
  }
}

// Small fits at the two narrowest corners. Preserve raw ways for attribution.
export function fittedRoads() {
  return centreRoads.map((way) => {
    const p = way.p.map(([x, z]) => {
      if (way.way === 517994405 && z >= -44 && z <= -13 && x > 230) return [x + 1.55, z + 0.3]
      if (way.way === 227834023 && x === 7.6) return [x + 1.55, z + 1.8]
      if (way.way === 227834023 && x === 22.7) return [x + 1.2, z + 1.3]
      if (way.way === 154207506 && x === 44.9) return [x + 1.3, z + 1.2]
      return [x, z]
    })
    return { ...way, line: prepare({ p: smoothRoad(p) }) }
  })
}

export function inRing(x, z, ring) {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [c, d] = ring[i]
    if (z > b !== z > d && x < a + ((c - a) * (z - b)) / (d - b)) inside = !inside
  }
  return inside
}

// A signed distance lets snow follow the actual outline of the square
// between terrain vertices. Leave the walking and road masks unchanged.
const outline = corridor([{ line: { p: fraiteveSquare }, half: 0 }])
export function piazzaEdge(x, z) {
  if (x > -55 || z > 255) return 99
  const distance = outline(x, z)
  return inRing(x, z, fraiteveSquare) ? -distance : distance
}

// The mapped pedestrian area stops at the edge of the paving. Short links
// lead across the shop aprons and over the roundabout's western crossing.
export const promenade = [
  [165, 199],
  [161, 215],
  [129, 264],
  [93, 311],
  [70, 344],
  [55, 360],
  [45, 371],
  [31, 381],
  [15, 375],
  [-6, 369],
  [-22, 373],
  [-35, 365],
  [-35, 349],
  [-29, 334],
  // Pass below the steps to the La Baita terrace, then rejoin Via Louset.
  [-52.8, 301.8],
  [-60.4, 283.5],
  ...viaLouset.slice(4),
  [-84, 222],
  [-84, 206],
  [-88, 194],
  [-97, 182],
]
// A continuous set of matching enamel boards at walking decisions.
export const walkingSigns = [
  [[160, 207.9], 2.6, 'PIAZZA FRAITEVE  ↗'],
  [[90, 310.1], 2.6, 'PIAZZA FRAITEVE  ↗'],
  [[51, 353], 2.15, 'PIAZZA FRAITEVE  ↗'],
  [[-33, 346], 0.25, 'VIA LOUSET   ↑'],
  [[-49, 286], 0.34, 'CINEMA   ↑'],
  [[-73, 244], 0.27, 'PIAZZA FRAITEVE'],
  [[-89, 215], 0.25, 'CINEMA   ↖'],
  [[-93, 184], -0.94, 'PIAZZA FRAITEVE'],
]

// Paired green bell lamps on the plaza, away from the marked walkway.
export const squareLamps = [
  [-96, 196],
  [-90, 211],
  [-79, 234],
  [-77, 218],
]

export const cinema = { name: 'Cinema Fraiteve', p: [-74.25, 186.48], yaw: -0.944629 }
export const squarePlaces = [
  { name: 'Piazza Fraiteve', p: [-94, 208], yaw: 2.28, kind: 'square' },
  { ...cinema, p: point(cinema.p, cinema.yaw, 14), yaw: cinema.yaw + Math.PI, kind: 'cinema' },
  { name: 'Piazzale Kandahar', p: [170, 209], yaw: -2.65, kind: 'parking' },
  { name: 'Via Louset', p: [-32, 326], yaw: -2.74, kind: 'walk' },
].map((item, i) => ({ ...item, area: 0, outdoor: true, destination: 'centre' + i }))

export const centreLine = [...centreRoads, { name: 'Via Pinerolo', p: viaPinerolo, half: 3.55 }]

export function centreNetwork(height, snow, town, valley) {
  const lanes = fittedRoads()
  const streets = corridor(lanes)
  const paths = corridor([{ line: { p: promenade }, half: 2.25 }])
  const paved = (x, z) => Math.min(streets(x, z), lotEdge(x, z))
  const grid = paveStreets(height, snow, paved, { west: -408, north: -165, cols: 710, rows: 620 })
  const { west, north, cols, level } = grid.mesh
  const { inner, base } = grid
  const link = {
    name: 'Via Pinerolo',
    half: 3.45,
    line: prepare({
      p: [
        ...viaPinerolo.slice(0, 2),
        ...valley.road.p.filter((_, i) => valley.road.s[i] >= valley.road.len - 445).reverse(),
      ],
    }),
  }
  const approach = corridor([link])
  // Taper the side streets into the same physical surfaces used by both
  // guided drives, including the entrance to the existing roundabout.
  for (let idx = 0; idx < inner.length; idx++) {
    const k = inner[idx]
    const x = west + (k % cols),
      z = north + Math.floor(k / cols)
    const d = approach(x, z)
    if (d < 3) level[k] = mix(valley.road.asphalt(x, z) - 0.02, level[k], clamp((d + 0.4) / 3.4))
    // Outside Via Fraiteve, townLanes and SP23, town.surface(x, z) equals
    // ground(x, z) + 0.02, which can only lift level[k] where level[k] sits below base[k].
    const nearTown = x <= 40 && z >= 135 && (z >= 290 || (x >= -180 && x <= -85))
    if (!nearTown && level[k] > base[k] - 0.01) continue
    const old = nearTown ? town.surface(x, z) : grid.fastGround(x, z) + 0.02
    if (old > height(x, z) - 0.08) level[k] = Math.max(level[k], old - 0.04)
  }
  const edge = (x, z) => Math.min(paved(x, z) - 0.4, approach(x, z))
  const surface = (x, z) =>
    Math.max(grid.grid(x, z), approach(x, z) < 1.5 ? valley.road.asphalt(x, z) : -Infinity)
  function street(x, z) {
    if (lotEdge(x, z) <= 0) return 'Piazzale Kandahar'
    const hit = {}
    const d = streets(x, z, hit)
    if (approach(x, z) < Math.min(d, 1)) return link.name
    return d < 4 || (hit.lane?.lot && paved(x, z) < 1) ? hit.lane?.name : null
  }
  const clear = (x, z) =>
    grid.clear(x, z) || paths(x, z) < 2 || inRing(x, z, fraiteveSquare) || inRing(x, z, kandaharLot)
  return { lanes, lotEdge, mesh: grid.mesh, edge, paved, surface, street, clear, link, paths, streets }
}
