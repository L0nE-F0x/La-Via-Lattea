import { villageSurface } from './base-ground.js'
import { clamp, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { at, bearing, distance, nearest, point, prepare, smoothRoad } from './routes.js'

// Streets of western Sestriere. © OpenStreetMap contributors, ODbL 1.0.
// Extract of 15 December 2026 in the metres used by scripts/atlas.py. Ends
// marked "fitted" move a mouth away from the marker posts beside the SP23.
export const streets = [
  {
    name: 'Via Portici',
    way: 232561016,
    half: 2.9,
    p: [
      [-157.4, 388.8],
      [-164.2, 392],
      [-201.9, 410.8],
      [-223.5, 433.8],
      [-221, 450.8],
      [-215.7, 465.9],
    ],
  },
  {
    name: 'Via Vincenzo Possetto',
    way: 155527577,
    half: 2.9,
    p: [
      [-140.3, 401.5],
      [-169.5, 446.1],
      [-188, 466.5],
      [-197.4, 471.6],
      [-207.8, 471.5],
      [-215.7, 465.9],
    ],
  },
  {
    // Unnamed in the survey. The last two points are fitted.
    name: 'Via Portici · link to the SP23',
    way: 232561018,
    half: 2.9,
    p: [
      [-223.5, 433.8],
      [-234.4, 404],
      [-239.2, 393.7],
      [-245.5, 385.2],
      [-253.1, 378.8],
      [-263.4, 373],
      [-276.1, 367.4],
      [-287.3, 364.3],
      [-302.7, 362.3],
      [-315.4, 362.6],
      [-325, 362.2],
      [-333, 359.6],
      [-341.2, 354.5],
    ],
  },
  {
    // Parking aisle beside the square. The last two points are fitted.
    name: 'Parcheggio Piazza',
    way: 359734973,
    half: 2.9,
    lot: true,
    p: [
      [-111.5, 405.2],
      [-110.7, 409],
      [-108.9, 413.2],
      [-105.7, 417.1],
      [-91.3, 427],
      [-84.7, 429.4],
      [-78.5, 428.9],
      [-74.4, 426],
      [-47.8, 406.7],
      [-14.9, 382.7],
      [-11, 373],
      [-8.6, 357.2],
    ],
  },
  {
    name: 'Parcheggio Piazza',
    way: 359734974,
    half: 2.7,
    lot: true,
    p: [
      [-62.3, 386.1],
      [-59.5, 391.9],
      [-47.8, 406.7],
    ],
  },
  {
    // A game aisle across the mapped car park, way 1058656607.
    name: 'Parcheggio Possetto',
    half: 3,
    lot: true,
    p: [
      [-186, 402.9],
      [-184, 412],
      [-181, 443],
      [-178, 455.5],
    ],
  },
]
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

// Pure geometry shared by the game and the tests. `height` is the terrain as
// the game sees it, `pass` the road to Montgenèvre, `town` Via Fraiteve.
export function townLanes(height, pass, town, snow = { pisteHeight: () => 0 }) {
  // A local copy keeps the projection off the other twenty kilometres.
  const sp = prepare({
    p: Array.from({ length: (highway.to - highway.from) / 2 + 1 }, (_, i) => at(pass, highway.from + 2 * i)),
  })
  const passDistance = (x, z) => (x > 40 || z < 290 || z > 440 ? 99 : nearest(sp, [x, z]).d)
  const lanes = streets.map((s) => ({ ...s, line: prepare({ p: smoothRoad(s.p) }) }))
  const tail = prepare({ p: [town.road.p.at(-1), [-157.4, 388.8]] })
  const spots = bays.map((b) => [...b.p, b.w, b.l, b.yaw])
  const ringDistance = (x, z) =>
    Math.abs(Math.hypot(x - roundabout.p[0], z - roundabout.p[1]) - roundabout.radius) - roundabout.half

  // Metres outside the kerb of the streets added here, negative inside.
  function added(x, z) {
    let d = ringDistance(x, z)
    for (const l of lanes) d = union(d, nearest(l.line, [x, z]).d - l.half, fillet)
    for (const b of spots)
      if (Math.abs(b[0] - x) + Math.abs(b[1] - z) < 24) d = Math.min(d, boxDistance(b, x, z))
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

  // The ground as drawn by the near terrain ring on desktop and on touch.
  const desktop = villageSurface(height, snow, 1.5),
    touch = villageSurface(height, snow, 2)
  const ground = (x, z) => Math.max(desktop(x, z), touch(x, z))

  // One square grid carries every junction, aisle and bay. The mesh and the
  // tyres read the same triangles, so they cannot disagree at a crossing.
  const west = -352,
    north = 332,
    cols = 360,
    rows = 152
  const n = cols * rows
  const beyond = new Float32Array(n).fill(99), // added()
    verge = new Float32Array(n).fill(99), // paved()
    main_ = new Float32Array(n).fill(99), // distance to the SP23
    base = new Float32Array(n),
    level = new Float32Array(n)
  const reach = 9
  const near = new Uint8Array(n)
  for (let k = 0; k < n; k++) {
    const x = west + (k % cols),
      z = north + Math.floor(k / cols)
    beyond[k] = added(x, z)
    if (beyond[k] > reach + bank) continue
    near[k] = 1
    main_[k] = passDistance(x, z)
    verge[k] = union(beyond[k], main_[k] - highway.half, fillet)
    base[k] = ground(x, z)
  }
  const inner = []
  for (let k = 0; k < n; k++) if (near[k]) inner.push(k)
  function blur(from, r, pick) {
    let a = from
    for (const d of [1, cols]) {
      const b = new Float32Array(n)
      for (const k of inner) {
        let sum = 0,
          total = 0
        for (let j = -r; j <= r; j++) {
          const q = k + j * d
          if (!near[q]) continue
          if (pick) sum = Math.max(sum, a[q])
          else {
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
  const short = base.map((h, k) => Math.max(0, h + 0.05 - eased[k]))
  const lift = blur(blur(short, 3, true), 3)
  for (const k of inner) {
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
  for (let k = 0; k < n - cols; k++)
    if (k % cols < cols - 1 && (drawn(k) || drawn(k + 1) || drawn(k + cols) || drawn(k + cols + 1)))
      cells.push(k)
  const isCell = new Uint8Array(n)
  for (const k of cells) isCell[k] = 1
  const plane = (k, a, b) =>
    a + b <= 1
      ? level[k] * (1 - a - b) + level[k + 1] * a + level[k + cols] * b
      : level[k + cols + 1] * (a + b - 1) + level[k + cols] * (1 - a) + level[k + 1] * (1 - b)
  const quarters = [0, 0.25, 0.5, 0.75, 1]
  // The terrain triangles cross this grid. Lift any corner they pierce.
  for (let pass_ = 0; pass_ < 4; pass_++) {
    const raise = new Float32Array(n)
    for (const k of cells) {
      if (Math.min(verge[k], verge[k + 1], verge[k + cols], verge[k + cols + 1]) > 0.4) continue
      let most = 0
      for (const a of quarters)
        for (const b of quarters)
          most = Math.max(
            most,
            ground(west + (k % cols) + a, north + Math.floor(k / cols) + b) + 0.035 - plane(k, a, b),
          )
      for (const q of [k, k + 1, k + cols, k + cols + 1]) raise[q] = Math.max(raise[q], most)
    }
    for (const k of inner) if (main_[k] > 4.6) level[k] += raise[k]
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
  // Whatever is drawn on top at this point: SP23, Via Fraiteve, the streets
  // above or the snow.
  function surface(x, z) {
    let h = Math.max(town.road.asphalt(x, z), grid(x, z))
    if (passDistance(x, z) <= highway.ribbon) h = Math.max(h, pass.asphalt(x, z))
    return h
  }
  // Only the raised pavement changes the floor for somebody on foot.
  const walk = (x, z) => Math.max(height(x, z), grid(x, z))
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
