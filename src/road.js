import { clamp, mix } from './math.js'
import { smooth } from './lift-system.js'
import { at, prepare, smoothRoad } from './routes.js'

// Metres along the smoothed atlas route from Sestriere. The two ridges
// between Cesana and Claviere rise far above the approaches on either side.
// These are fitted game portals, not surveyed engineering elevations.
export const tunnels = [
  [15440, 17300],
  [17520, 18864],
]
export function tunnelDepth(s) {
  const [[a, b], [c, d]] = tunnels
  return Math.max(Math.min(s - a, b - s), Math.min(s - c, d - s))
}

// One longitudinal profile for the road mesh, tyres, beams and camera.
// A small grid limits the nearest-segment search even on hairpin bends.
export function mountainRoad(points, survey) {
  const road = prepare({ p: smoothRoad(points) })
  const n = Math.ceil(road.len / 4)
  const step = road.len / n
  const path = new Array(n + 1)
  const rp = road.p,
    rs = road.s,
    lastSeg = rp.length - 2
  let seg = 0
  for (let i = 0; i <= n; i++) {
    const s = step * i
    if (s <= 0) {
      path[i] = rp[0]
    } else if (s >= road.len) {
      path[i] = rp[rp.length - 1]
    } else {
      while (seg < lastSeg && rs[seg + 1] < s) seg++
      const t = (s - rs[seg]) / (rs[seg + 1] - rs[seg])
      path[i] = [mix(rp[seg][0], rp[seg + 1][0], t), mix(rp[seg][1], rp[seg + 1][1], t)]
    }
  }
  const levels = path.map(([x, z]) => survey(x, z))
  for (const [start, end] of tunnels) {
    const low = survey(...at(road, start)),
      high = survey(...at(road, end))
    for (let i = Math.ceil(start / step); i * step < end && i <= n; i++) {
      // Keep a roof under the low saddle carrying Plein Soleil and
      // Montquitaine. Ease the clearance back to zero at the entrances.
      const s = i * step
      const cover = Math.min(14, Math.min(s - start, end - s) * 0.11)
      levels[i] = Math.min(levels[i] - cover, mix(low, high, (s - start) / (end - start)))
    }
  }
  // Cut through short bumps, fill dips and ease the transitions over
  // several car lengths. Leave a shallow crown for drainage.
  const rise = step * 0.115
  for (let i = 1; i <= n; i++) levels[i] = Math.min(levels[i], levels[i - 1] + rise)
  for (let i = n - 1; i >= 0; i--) levels[i] = Math.min(levels[i], levels[i + 1] + rise)
  const profile = levels.map((_, i) => {
    let h = 0
    for (let j = -8; j <= 8; j++) h += levels[clamp(i + j, 0, n)] * (9 - Math.abs(j))
    return h / 81
  })
  const cell = (x) => Math.floor(x / 16)
  const reach = 16
  // A dipped beam fans out to both sides of the lane. On a bend its
  // outer vertices can reach well past the tunnel wall.
  const tunnelReach = 40
  let west = Infinity,
    east = -Infinity,
    north = Infinity,
    south = -Infinity
  for (let i = 0; i <= n; i++) {
    const x = path[i][0],
      z = path[i][1]
    if (x < west) west = x
    if (x > east) east = x
    if (z < north) north = z
    if (z > south) south = z
  }
  const minCX = cell(west - tunnelReach),
    maxCX = cell(east + tunnelReach)
  const minCZ = cell(north - tunnelReach),
    maxCZ = cell(south + tunnelReach)
  const gridW = maxCX - minCX + 1,
    gridH = maxCZ - minCZ + 1
  const useFlat = gridW > 0 && gridH > 0 && gridW * gridH <= 1_000_000
  const aboveBins = useFlat ? new Array(gridW * gridH) : new Map()
  const gradeBins = useFlat ? new Array(gridW * gridH) : new Map()
  const pushBin = (store, a, b, seg) => {
    const key = useFlat ? a - minCX + (b - minCZ) * gridW : a + b * 8192
    if (useFlat) {
      let bucket = store[key]
      if (!bucket) store[key] = bucket = []
      bucket.push(seg)
    } else {
      let bucket = store.get(key)
      if (!bucket) {
        bucket = []
        store.set(key, bucket)
      }
      bucket.push(seg)
    }
  }
  for (let i = 0; i < n; i++) {
    const [x, z] = path[i],
      [X, Z] = path[i + 1]
    const u = X - x,
      v = Z - z
    const segment = { i, x, z, u, v, inv: 1 / (u * u + v * v) }
    const x0 = x < X ? x : X,
      x1 = x > X ? x : X
    const z0 = z < Z ? z : Z,
      z1 = z > Z ? z : Z
    const a0 = cell(x0 - reach),
      a1 = cell(x1 + reach)
    const b0 = cell(z0 - reach),
      b1 = cell(z1 + reach)
    for (let a = a0; a <= a1; a++)
      for (let b = b0; b <= b1; b++) pushBin(aboveBins, a, b, segment)
    const pad = tunnelDepth(i * step) >= -step ? tunnelReach : reach
    const ga0 = cell(x0 - pad),
      ga1 = cell(x1 + pad)
    const gb0 = cell(z0 - pad),
      gb1 = cell(z1 + pad)
    for (let a = ga0; a <= ga1; a++)
      for (let b = gb0; b <= gb1; b++) pushBin(gradeBins, a, b, segment)
  }
  const boundWest = west - reach,
    boundEast = east + reach,
    boundNorth = north - reach,
    boundSouth = south + reach
  const reachSq = reach * reach,
    tunnelReachSq = tunnelReach * tunnelReach
  function sample(x, z, above) {
    // Keep the distant terrain rings and the other resorts off the grid lookup.
    if (z < boundNorth || z > boundSouth || x < boundWest || x > boundEast) return survey(x, z)
    const cx = Math.floor(x / 16),
      cz = Math.floor(z / 16)
    const bin = useFlat
      ? (above ? aboveBins : gradeBins)[cx - minCX + (cz - minCZ) * gridW]
      : (above ? aboveBins : gradeBins).get(cx + cz * 8192)
    if (!bin) return survey(x, z)
    let best = above ? reachSq : tunnelReachSq,
      k = -1,
      f = 0
    for (let idx = 0; idx < bin.length; idx++) {
      const q = bin[idx]
      const dx = x - q.x,
        dz = z - q.z
      let t = (dx * q.u + dz * q.v) * q.inv
      if (t < 0) t = 0
      else if (t > 1) t = 1
      const ex = dx - t * q.u,
        ez = dz - t * q.v
      const d = ex * ex + ez * ez
      if (d < best) {
        best = d
        k = q.i
        f = t
      }
    }
    if (k < 0) return survey(x, z)
    const d = Math.sqrt(best)
    const base = mix(profile[k], profile[k + 1], f) - 0.012 * d
    const depth = tunnelDepth(step * (k + f))
    // Keep the light mesh on the pavement plane behind the lining.
    // Blending up to the mountainside here stretches it across the bore.
    if (!above && depth > 0) return base
    if (above && depth > 10) {
      const h = survey(x, z)
      return Math.max(h, mix(base + 10, h, smooth(7, reach, d)))
    }
    if (d <= 7) return base
    return mix(base, survey(x, z), smooth(7, reach, d))
  }
  road.grade = (x, z) => sample(x, z, false)
  road.terrain = (x, z) => sample(x, z, true)
  road.asphalt = (x, z) => road.grade(x, z) + 0.161
  road.portals = tunnels.flatMap(([a, b]) => [at(road, a + 10), at(road, b - 10)])
  return road
}

// Only the innermost terrain ring ever meets a portal up close. Omit the
// steep cells crossing the tunnel mouth inside the concrete lining. Restore
// those indices before reusing this same grid in a different part of town.
export function openPortals(portals, geometry, step, width, changed) {
  const index = geometry.index
  const pos = geometry.attributes.position
  const dirty = changed.length > 0
  for (const k of changed) {
    const i = Math.floor(k / 6)
    const j = i + Math.floor(i / (width - 1))
    index.array.set([j, j + width, j + 1, j + 1, j + width, j + width + 1], k)
  }
  changed.length = 0
  for (const [x, z] of portals) {
    const cx = (x - pos.getX(0)) / step,
      cz = (z - pos.getZ(0)) / step,
      r = 8 / step
    for (let i = Math.max(0, Math.floor(cz - r)); i < Math.min(width - 1, cz + r); i++)
      for (let j = Math.max(0, Math.floor(cx - r)); j < Math.min(width - 1, cx + r); j++) {
        const v = i * width + j
        const a = pos.getY(v),
          b = pos.getY(v + 1),
          c = pos.getY(v + width),
          d = pos.getY(v + width + 1)
        if (Math.max(a, b, c, d) - Math.min(a, b, c, d) < 7) continue
        const k = (i * (width - 1) + j) * 6
        index.array.fill(v, k, k + 6)
        changed.push(k)
      }
  }
  if (dirty || changed.length) index.needsUpdate = true
}
