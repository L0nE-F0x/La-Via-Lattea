import { villageSurface } from './base-ground.js'
import { clamp, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { at, bearing, distance, nearest, point, prepare, smoothRoad } from './routes.js'

import { streets } from './town-survey.js'
export { streets }

// OSM ways 1080112304 and 1080112310–13. The SP23 in the game still takes
// its traffic over the south side.
export const roundabout = { name: 'Rotonda Piazza Fraiteve', p: [-19.8, 355.3], radius: 10, half: 3.2 }
export const highway = { name: 'SP23', half: 4.3, ribbon: 4.5, from: 3, to: 440 }
export const bank = 1.3 // ploughed snow beyond the kerb line
const fillet = 4 // metres over which two meeting streets round their corner
const step = 1 // spacing of the drawn and driven grid

const union = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k)
  return mix(b, a, h) - k * h * (1 - h)
}
// Signed distance to a rectangle [x, z, across, along, yaw].
export function boxDistance([x, z, w, d, r], X, Z) {
  const c = Math.cos(r),
    s = Math.sin(r),
    u = Math.abs(c * (X - x) - s * (Z - z)) - w / 2,
    v = Math.abs(s * (X - x) + c * (Z - z)) - d / 2
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(0, Math.max(u, v))
}

// Bays sit against an aisle or along a kerb. `yaw` points out of the bay.
function parking() {
  const bays = []
  const line = (a, b) => {
    const yaw = bearing(a, b)
    return (t, u) => ({ p: point(point(a, yaw, t), yaw + Math.PI / 2, u), yaw })
  }
  const row = (name, kind, f, from, count, w, l, side, edge) => {
    for (let i = 0; i < count; i++) {
      const { p, yaw } = f(from + (i + 0.5) * w, side * (edge + l / 2))
      bays.push({ name, kind, p, yaw: yaw - (side * Math.PI) / 2, w, l, number: bays.length + 1 })
    }
  }
  const kerb = (name, f, from, count, edge) => {
    for (let i = 0; i < count; i++) {
      const { p, yaw } = f(from + (i + 0.5) * 7, -(edge + 1.15))
      bays.push({ name, kind: 'kerb', p, yaw, w: 2.5, l: 6.8, number: bays.length + 1 })
    }
  }
  const piazza = line([-47.8, 406.7], [-14.9, 382.7])
  row('Parcheggio Piazza', 'open', piazza, 5, 11, 2.6, 5.2, -1, 2.9)
  row('Parcheggio Piazza', 'open', piazza, 10, 9, 2.6, 5.2, 1, 2.9)
  const lot = line([-184, 412], [-181, 443])
  row('Parcheggio Possetto', 'open', lot, 3, 9, 2.6, 5.2, -1, 3)
  row('Garage Possetto', 'covered', lot, 7, 4, 3.2, 5.6, 1, 3)
  kerb('Via Vincenzo Possetto', line([-140.3, 401.5], [-169.5, 446.1]), 18, 3, 2.9)
  kerb('Via Portici', line([-164.2, 392], [-201.9, 410.8]), 2, 2, 2.9)
  return { bays, lot }
}
const { bays, lot } = parking()
export { bays }

// Walls and columns of the covered bays as [x, z, across, along, yaw].
const shelter = { from: 7, to: 19.8, front: 3.35, back: 8.75 }
export const garage = (() => {
  const { from, to, front, back } = shelter
  const { yaw } = lot(0, 0)
  const part = (t, u, along, across) => [...lot(t, u).p, across, along, yaw]
  return {
    yaw,
    centre: lot((from + to) / 2, (front + back) / 2).p,
    size: [back - front, to - from],
    walls: [
      part((from + to) / 2, back, to - from + 0.4, 0.2),
      part(from - 0.1, (front + back) / 2, 0.2, back - front + 0.2),
      part(to + 0.1, (front + back) / 2, 0.2, back - front + 0.2),
    ],
    columns: [1, 2, 3].map((i) => part(from + i * 3.2, front, 0.24, 0.24)),
  }
})()

// Exact polyline distance with block-AABB pruning. Bit-identical to
// nearest(line, [x, z]).d while avoiding full polyline scans when distant.
export function polylineDist(line) {
  const p = line.p
  const segCount = p.length - 1
  const ax = new Float64Array(segCount)
  const az = new Float64Array(segCount)
  const ux = new Float64Array(segCount)
  const uz = new Float64Array(segCount)
  const lenSq = new Float64Array(segCount)
  const BLOCK = 8
  const blockCount = Math.ceil(segCount / BLOCK)
  const bMinX = new Float64Array(blockCount)
  const bMaxX = new Float64Array(blockCount)
  const bMinZ = new Float64Array(blockCount)
  const bMaxZ = new Float64Array(blockCount)
  let gMinX = Infinity,
    gMaxX = -Infinity,
    gMinZ = Infinity,
    gMaxZ = -Infinity
  for (let b = 0; b < blockCount; b++) {
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    const start = b * BLOCK
    const end = Math.min(segCount, start + BLOCK)
    for (let i = start; i < end; i++) {
      const x0 = p[i][0],
        z0 = p[i][1],
        x1 = p[i + 1][0],
        z1 = p[i + 1][1]
      const du = x1 - x0,
        dv = z1 - z0
      ax[i] = x0
      az[i] = z0
      ux[i] = du
      uz[i] = dv
      lenSq[i] = du * du + dv * dv || 1
      if (x0 < minX) minX = x0
      if (x1 < minX) minX = x1
      if (x0 > maxX) maxX = x0
      if (x1 > maxX) maxX = x1
      if (z0 < minZ) minZ = z0
      if (z1 < minZ) minZ = z1
      if (z0 > maxZ) maxZ = z0
      if (z1 > maxZ) maxZ = z1
    }
    bMinX[b] = minX
    bMaxX[b] = maxX
    bMinZ[b] = minZ
    bMaxZ[b] = maxZ
    if (minX < gMinX) gMinX = minX
    if (maxX > gMaxX) gMaxX = maxX
    if (minZ < gMinZ) gMinZ = minZ
    if (maxZ > gMaxZ) gMaxZ = maxZ
  }
  return function dist(x, z, limitSq = Infinity) {
    let gx = x < gMinX ? gMinX - x : x > gMaxX ? x - gMaxX : 0
    let gz = z < gMinZ ? gMinZ - z : z > gMaxZ ? z - gMaxZ : 0
    if (gx * gx + gz * gz >= limitSq) return Infinity
    let best = limitSq
    for (let b = 0; b < blockCount; b++) {
      const bx = x < bMinX[b] ? bMinX[b] - x : x > bMaxX[b] ? x - bMaxX[b] : 0
      const bz = z < bMinZ[b] ? bMinZ[b] - z : z > bMaxZ[b] ? z - bMaxZ[b] : 0
      if (bx * bx + bz * bz >= best) continue
      const start = b * BLOCK
      const end = Math.min(segCount, start + BLOCK)
      for (let i = start; i < end; i++) {
        const dx = x - ax[i],
          dz = z - az[i]
        const u = ux[i],
          v = uz[i]
        let t = (dx * u + dz * v) / lenSq[i]
        if (t < 0) t = 0
        else if (t > 1) t = 1
        const ex = dx - t * u,
          ez = dz - t * v
        const d = ex * ex + ez * ez
        if (d < best) best = d
      }
    }
    return best < limitSq ? Math.sqrt(best) : Infinity
  }
}

// Pure geometry shared by the game and the tests. `height` is the terrain as
// the game sees it, `pass` the road to Montgenèvre, `town` Via Fraiteve.
export function townLanes(height, pass, town, snow = { pisteHeight: () => 0 }) {
  // A local copy keeps the projection off the other twenty kilometres.
  const sp = prepare({
    p: Array.from({ length: (highway.to - highway.from) / 2 + 1 }, (_, i) => at(pass, highway.from + 2 * i)),
  })
  const spDist = polylineDist(sp)
  const passDistance = (x, z) => (x > 40 || z < 290 || z > 440 ? 99 : spDist(x, z))
  const lanes = streets.map((s) => {
    const line = prepare({ p: smoothRoad(s.p) })
    return { ...s, line, dist: polylineDist(line) }
  })
  const tail = prepare({ p: [town.road.p.at(-1), [-157.4, 388.8]] })
  const spots = bays.map((b) => [...b.p, b.w, b.l, b.yaw])
  const spotMeta = spots.map(([x, z, w, l, r]) => ({
    x,
    z,
    hw: w / 2,
    hl: l / 2,
    c: Math.cos(r),
    s: Math.sin(r),
  }))
  const rx0 = roundabout.p[0],
    rz0 = roundabout.p[1],
    rRad = roundabout.radius,
    rHalf = roundabout.half
  const ringDistance = (x, z) => Math.abs(Math.hypot(x - rx0, z - rz0) - rRad) - rHalf

  // Metres outside the kerb of the streets added here, negative inside.
  function added(x, z) {
    let d = ringDistance(x, z)
    for (let i = 0; i < lanes.length; i++) {
      const l = lanes[i]
      const cutoff = d + fillet + l.half
      if (cutoff <= 0) continue
      const ld = l.dist(x, z, cutoff * cutoff)
      if (ld < cutoff) d = union(d, ld - l.half, fillet)
    }
    for (let i = 0; i < spotMeta.length; i++) {
      const b = spotMeta[i]
      if (Math.abs(b.x - x) + Math.abs(b.z - z) < 24) {
        const dx = x - b.x,
          dz = z - b.z
        const u = Math.abs(b.c * dx - b.s * dz) - b.hw
        const v = Math.abs(b.s * dx + b.c * dz) - b.hl
        const bd = Math.hypot(u > 0 ? u : 0, v > 0 ? v : 0) + Math.min(0, u > v ? u : v)
        if (bd < d) d = bd
      }
    }
    return d
  }
  function fraiteve(x, z) {
    if (x < -175 || x > -85 || z > 400) return 99
    const n = nearest(town.road, [x, z]),
      end = nearest(tail, [x, z])
    return Math.min(n.d - town.road.half(n.s), end.d - 2.7)
  }
  const main = (x, z) => passDistance(x, z) - highway.half
  const paved = (x, z) => union(added(x, z), main(x, z), fillet)
  // The car may lean this far over the kerb line. Via Fraiteve has walls
  // close behind its banks, so the whole body stays on the pavement there.
  const overhang = 0.45
  const edge = (x, z) => Math.min(paved(x, z) - overhang, fraiteve(x, z))

  function street(x, z) {
    if (main(x, z) < -0.6 && ringDistance(x, z) > -1) return highway.name
    if (ringDistance(x, z) < 0.5) return roundabout.name
    let name = highway.name,
      best = main(x, z)
    const consider = (d, n) => {
      if (d < best) {
        best = d
        name = n
      }
    }
    for (const l of lanes) consider(nearest(l.line, [x, z]).d - l.half, l.name)
    bays.forEach((b, i) => consider(boxDistance(spots[i], x, z), b.name))
    consider(fraiteve(x, z), town.name)
    return best < 4 ? name : null
  }

  const { ground, grid, clear, mesh } = paveStreets(
    height,
    snow,
    added,
    { west: -352, north: 332, cols: 360, rows: 152 },
    pass,
    passDistance,
  )
  // Whatever is drawn on top at this point: SP23, Via Fraiteve, the streets
  // above or the snow.
  function surface(x, z) {
    let h = Math.max(town.road.asphalt(x, z), grid(x, z))
    if (passDistance(x, z) <= highway.ribbon) h = Math.max(h, pass.asphalt(x, z))
    return h
  }
  // Only the raised pavement changes the floor for somebody on foot.
  const walk = (x, z) => Math.max(height(x, z), grid(x, z))
  return {
    lanes,
    sp,
    passDistance,
    added,
    paved,
    edge,
    overhang,
    fraiteve,
    street,
    ground,
    surface,
    walk,
    clear,
    mesh,
  }
}

// Smaller streets never meet the through road, so they need no transition
// to its ribbon. One clearance pass is enough when every vertex can move.
export function paveStreets(height, snow, added, { west, north, cols, rows }, pass, passDistance = () => 99) {
  // The ground as drawn by the near terrain ring on desktop and on touch.
  const desktop = villageSurface(height, snow, 1.5),
    touch = villageSurface(height, snow, 2)
  const ground = (x, z) => Math.max(desktop(x, z), touch(x, z))

  // Cache height(u, v) on the exact 1.5 m and 2 m near-terrain lattices during
  // paving so millions of shared corner lookups evaluate height() once per node.
  function cachedTri(s) {
    const iu0 = Math.floor(west / s)
    const iv0 = Math.floor(north / s)
    const gw = Math.floor((west + cols) / s) + 2 - iu0
    const gh = Math.floor((north + rows) / s) + 2 - iv0
    const cache = new Float64Array(gw * gh)
    cache.fill(NaN)
    const getH = (iu, iv) => {
      const idx = iu - iu0 + (iv - iv0) * gw
      let h = cache[idx]
      if (h !== h) {
        h = height(iu * s, iv * s)
        cache[idx] = h
      }
      return h
    }
    return (x, z) => {
      const iu = Math.floor(x / s)
      const iv = Math.floor(z / s)
      const u = iu * s,
        v = iv * s
      const a = (x - u) / s,
        b = (z - v) / s
      const left = getH(iu, iv + 1),
        right = getH(iu + 1, iv)
      return a + b <= 1
        ? getH(iu, iv) * (1 - a - b) + right * a + left * b
        : getH(iu + 1, iv + 1) * (a + b - 1) + left * (1 - a) + right * (1 - b)
    }
  }
  const tri15 = cachedTri(1.5),
    tri20 = cachedTri(2)
  const fastGround = (x, z) => {
    const p = snow.pisteHeight(x, z)
    return Math.max(tri15(x, z) + p, tri20(x, z) + p)
  }

  // One square grid carries every junction, aisle and bay. The mesh and the
  // tyres read the same triangles, so they cannot disagree at a crossing.
  const n = cols * rows
  const beyond = new Float32Array(n).fill(99), // added()
    verge = new Float32Array(n).fill(99), // paved()
    main_ = new Float32Array(n).fill(99), // distance to the SP23
    base = new Float32Array(n),
    level = new Float32Array(n)
  const reach = 9
  const near = new Uint8Array(n)
  const inner = []
  const cutoff = reach + bank
  for (let row = 0, k = 0; row < rows; row++) {
    const z = north + row
    for (let col = 0; col < cols; col++, k++) {
      const x = west + col
      const d = added(x, z)
      beyond[k] = d
      if (d > cutoff) continue
      near[k] = 1
      inner.push(k)
      const m = passDistance(x, z)
      main_[k] = m
      verge[k] = union(d, m - highway.half, fillet)
      base[k] = fastGround(x, z)
    }
  }
  function blur(from, r, pick) {
    let a = from
    for (const d of [1, cols]) {
      const b = new Float32Array(n)
      for (let idx = 0; idx < inner.length; idx++) {
        const k = inner[idx]
        let sum = 0,
          total = 0
        for (let j = -r; j <= r; j++) {
          const q = k + j * d
          if (!near[q]) continue
          if (pick) {
            if (a[q] > sum) sum = a[q]
          } else {
            const w = r + 1 - Math.abs(j)
            sum += a[q] * w
            total += w
          }
        }
        b[k] = pick ? sum : sum / total
      }
      a = b
    }
    return a
  }
  // Ease the hillside, then raise the pavement over what the easing cut off.
  const eased = blur(base, 5)
  const short = new Float32Array(n)
  for (let idx = 0; idx < inner.length; idx++) {
    const k = inner[idx]
    const d = base[k] + 0.05 - eased[k]
    if (d > 0) short[k] = d
  }
  const lift = blur(blur(short, 3, true), 3)
  for (let idx = 0; idx < inner.length; idx++) {
    const k = inner[idx]
    const x = west + (k % cols),
      z = north + Math.floor(k / cols),
      d = main_[k]
    let h = eased[k] + lift[k]
    // Meet the edge of the SP23 and tuck under its ribbon.
    if (d < 12) h = mix(pass.asphalt(x, z) - 0.04, h, smooth(4.6, 12, d))
    level[k] = h
  }
  const drawn = (k) => beyond[k] < 6 && verge[k] < bank && main_[k] > 3.2
  const cells = []
  for (let row = 0, k = 0; row < rows - 1; row++) {
    for (let col = 0; col < cols - 1; col++, k++) {
      if (drawn(k) || drawn(k + 1) || drawn(k + cols) || drawn(k + cols + 1)) cells.push(k)
    }
    k++
  }
  const isCell = new Uint8Array(n)
  for (let idx = 0; idx < cells.length; idx++) isCell[cells[idx]] = 1
  const plane = (k, a, b) =>
    a + b <= 1
      ? level[k] * (1 - a - b) + level[k + 1] * a + level[k + cols] * b
      : level[k + cols + 1] * (a + b - 1) + level[k + cols] * (1 - a) + level[k + 1] * (1 - b)
  const quarters = pass ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1]
  // The terrain triangles cross this grid. Lift any corner they pierce.
  const activeCells = []
  for (let idx = 0; idx < cells.length; idx++) {
    const k = cells[idx]
    if (Math.min(verge[k], verge[k + 1], verge[k + cols], verge[k + cols + 1]) <= 0.4) activeCells.push(k)
  }
  const qLen = quarters.length
  const qCount = qLen * qLen
  const samples = pass ? new Float64Array(activeCells.length * qCount) : null
  if (samples) {
    for (let ci = 0; ci < activeCells.length; ci++) {
      const k = activeCells[ci]
      const x0 = west + (k % cols),
        z0 = north + Math.floor(k / cols)
      let off = ci * qCount
      for (let ai = 0; ai < qLen; ai++) {
        const x = x0 + quarters[ai]
        for (let bi = 0; bi < qLen; bi++) {
          samples[off++] = fastGround(x, z0 + quarters[bi]) + 0.035
        }
      }
    }
  }
  for (let pass_ = 0; pass_ < (pass ? 4 : 1); pass_++) {
    const raise = new Float32Array(n)
    for (let ci = 0; ci < activeCells.length; ci++) {
      const k = activeCells[ci]
      const x0 = west + (k % cols),
        z0 = north + Math.floor(k / cols)
      const l00 = level[k],
        l10 = level[k + 1],
        l01 = level[k + cols],
        l11 = level[k + cols + 1]
      let most = 0
      let off = ci * qCount
      for (let ai = 0; ai < qLen; ai++) {
        const a = quarters[ai]
        const x = x0 + a
        for (let bi = 0; bi < qLen; bi++) {
          const b = quarters[bi]
          const g = samples ? samples[off++] : fastGround(x, z0 + b) + 0.035
          const pl =
            a + b <= 1
              ? l00 * (1 - a - b) + l10 * a + l01 * b
              : l11 * (a + b - 1) + l01 * (1 - a) + l10 * (1 - b)
          const diff = g - pl
          if (diff > most) most = diff
        }
      }
      if (most > raise[k]) raise[k] = most
      if (most > raise[k + 1]) raise[k + 1] = most
      if (most > raise[k + cols]) raise[k + cols] = most
      if (most > raise[k + cols + 1]) raise[k + cols + 1] = most
    }
    for (let idx = 0; idx < inner.length; idx++) {
      const k = inner[idx]
      if (main_[k] > 4.6) level[k] += raise[k]
    }
  }
  // On the steepest hillside streets, fill the low side of the bench.
  // Limit the fill near house doors. Keep both the tyres and the visible
  // asphalt on this same raised plane, including at tight switchbacks.
  if (!pass) {
    const original = level.slice()
    const bench = inner.filter((k) => verge[k] <= 0.5)
    // Sweep in both directions so a long climb cannot leave a step where
    // the fill ends. Repeat once for roads that wind back on themselves.
    for (let i = 0; i < 4; i++) {
      const step = i % 2 ? 1 : -1
      for (const k of bench) {
        const row = k + step * cols
        let h = level[k]
        if (verge[k + step] <= 0.5) h = Math.max(h, level[k + step] - 0.16)
        if (verge[row] <= 0.5) h = Math.max(h, level[row] - 0.16)
        if (verge[row - 1] <= 0.5) h = Math.max(h, level[row - 1] - 0.226)
        if (verge[row + 1] <= 0.5) h = Math.max(h, level[row + 1] - 0.226)
        level[k] = Math.min(h, original[k] + 1.3)
      }
      bench.reverse()
    }
    const softened = blur(level, 1)
    for (const k of inner) if (verge[k] < 0.5) level[k] = Math.max(original[k], softened[k])
  }
  // Pile the ploughed snow beyond the kerb and end it under the terrain.
  for (const k of inner) {
    const x = west + (k % cols),
      z = north + Math.floor(k / cols)
    const t = clamp(verge[k] / bank)
    if (verge[k] > bank || beyond[k] >= 6) level[k] = base[k] - 0.16
    else if (t > 0) {
      const open = smooth(5, 9, main_[k])
      const uneven = 0.85 + 0.3 * Math.sin(x * 0.83) * Math.sin(z * 0.71)
      level[k] = mix(level[k], base[k] + 0.02, t * t) + 0.3 * Math.sin(Math.PI * t) ** 2 * uneven * open
    }
  }
  function grid(x, z) {
    const u = x - west,
      v = z - north,
      i = Math.floor(u),
      j = Math.floor(v)
    if (i < 0 || j < 0 || i >= cols - 1 || j >= rows - 1) return -Infinity
    const k = i + j * cols
    return isCell[k] ? plane(k, u - i, v - j) : -Infinity
  }
  const sample = (x, z) => {
    const i = clamp(Math.round(x - west), 0, cols - 1),
      j = clamp(Math.round(z - north), 0, rows - 1)
    return i + j * cols
  }
  // Trunks leave the carriageway and a chase camera's width beside it.
  const clear = (x, z) => {
    if (x < west || x > west + cols - 1 || z < north || z > north + rows - 1) return false
    return beyond[sample(x, z)] < 4.5
  }
  const mesh = { west, north, cols, rows, cells, level, verge, near }
  return { grid, ground, fastGround, inner, base, clear, mesh }
}

// White poles where the ploughed bank is continuous.
export function markerPoles(town) {
  const poles = []
  for (const l of town.lanes) {
    for (let s = 8; s < l.line.len - 6; s += 18) {
      const yaw = bearing(at(l.line, s - 1), at(l.line, s + 1))
      for (const side of [-1, 1]) {
        const p = point(at(l.line, s), yaw + (side * Math.PI) / 2, l.half + 0.85)
        const d = town.paved(...p)
        if (d < 0.7 || d > 1.2 || town.passDistance(...p) < 9) continue
        if (poles.every((q) => distance(p, q.p) > 5)) poles.push({ p, yaw })
      }
    }
  }
  return poles
}
