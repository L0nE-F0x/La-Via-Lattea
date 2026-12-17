import { clamp } from './geometry.js'
import { kandaharLot } from './centre-survey.js'
import { point } from './routes.js'

// u runs along the hotel towards the roundabout. v runs out from the
// north wing towards the pistes. Coordinates are in metres.
const yaw = 0.96813828
export function kandaharPoint(u, v) {
  return point(point([201.16, 142.59], yaw - Math.PI / 2, u), yaw, v)
}

const edges = kandaharLot.slice(1).map(([x, z], i) => {
  const [a, b] = kandaharLot[i]
  const dx = x - a,
    dz = z - b
  return { a, b, dx, dz, z, inv: 1 / (dx * dx + dz * dz) }
})

// Use the whole OSM parking area for the snow, tyres and walking surface.
// The short road through it is only the aisle, not the limit of steering.
export function lotEdge(x, z) {
  if (x < 9 || x > 237 || z < 127 || z > 409) return 99
  let inside = false,
    best = Infinity
  for (const e of edges) {
    const dx = x - e.a,
      dz = z - e.b
    if (e.z > z !== e.b > z && dx < (dz * e.dx) / e.dz) inside = !inside
    const t = clamp((dx * e.dx + dz * e.dz) * e.inv)
    const u = dx - t * e.dx,
      v = dz - t * e.dz
    best = Math.min(best, u * u + v * v)
  }
  return (inside ? -1 : 1) * Math.sqrt(best)
}

// Leave gaps at the booth, pedestrian crossings and changes in lot width.
// Individual stalls are playable estimates, not a count of real parking.
export function kandaharBays(first) {
  const bays = []
  function row(start, count, v, shopSide = false) {
    for (let i = 0; i < count; i++) {
      bays.push({
        name: 'Piazzale Kandahar',
        kind: 'open',
        number: first + bays.length,
        p: kandaharPoint(start + 2.62 * i, v),
        yaw: shopSide ? yaw : yaw - Math.PI,
        w: 2.62,
        l: 5.2,
      })
    }
  }
  row(43.2, 23, 27.06)
  row(109.6, 27, 27.25)
  row(12.2, 8, 22.48)
  row(190, 14, 22.6)
  row(11, 14, 10.9, true)
  row(62.6, 11, 10.55, true)
  row(94, 14, 10.33, true)
  row(140, 32, 9.83, true)
  return bays
}

export const kandaharStart = { p: kandaharPoint(17, 16.22), yaw: yaw - Math.PI / 2 }

// The small freestanding booth and perimeter railing are also obstacles
// for the car, pedestrian and chase camera. Gaps give access to the snow.
export function kandaharDetails(batch, H) {
  const boxes = []
  const [x, z] = kandaharPoint(54, 10.55)
  const h = H(x, z)
  const wood = 0x885237,
    cedar = 0xb67949,
    dark = 0x372c29,
    zinc = 0x46515a,
    snow = 0xf6faff
  const box = (color, u, y, v, w, t, d, pitch = 0) => {
    const [a, b] = kandaharPoint(54 - u, 10.55 + v)
    batch.box(color, a, h + y, b, w, t, d, pitch, yaw)
  }
  boxes.push([x, z, 7.18, 3.64, yaw])
  box(dark, 0, 0.98, 0, 7.08, 2.55, 3.56)
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const c = k % 2 ? wood : cedar
      box(c, 0, 0.118 + 0.14 * k, side * 1.794, 7.08, 0.132, 0.082)
      box(c, side * 3.577, 0.118 + 0.14 * k, 0, 0.087, 0.132, 3.56)
    }
    for (let j = -2; j <= 2; j++) box(wood, j * 1.729, 1.13, side * 1.862, 0.114, 2.43, 0.13)
    for (let j = -1.5; j <= 1.5; j++) box(0xb9c1b8, j * 1.729, 1.47, side * 1.798, 1.58, 1.13, 0.061)
    box(wood, 0, 0.852, side * 1.865, 7.26, 0.12, 0.25)
    box(0xc1c4b9, side * 3.565, 1.47, 0, 0.078, 1.13, 3.28)
    box(wood, side * 3.614, 1.22, 0, 0.085, 2.52, 0.107)
    box(wood, side * 3.613, 2.101, 0, 0.123, 0.152, 3.59)
    for (const end of [-1, 1]) {
      box(wood, side * 3.61, 1.11, 1.707 * end, 0.12, 2.41, 0.137)
      box(wood, side * 3.611, 2.367, 0.86 * end, 0.116, 0.169, 1.865, end * 0.206)
    }
    // Lidded bins by the counter, tucked out of the through aisle.
    const u = side * 2.66
    boxes.push([...kandaharPoint(54 - u, 12.82), 0.59, 0.61, yaw])
    box(0x242e35, u, 0.347, 2.27, 0.537, 0.88, 0.56)
    box(0x265947, u, 0.81, 2.27, 0.584, 0.086, 0.61)
    for (const k of [-1, 1]) {
      box(0xf7ebce, u + k * 0.176, 0.5, 2.556, 0.09, 0.241, 0.013)
      box(0xbe362c, u + k * 0.176, 0.5, 2.566, 0.108, 0.096, 0.013, 0)
    }
    box(zinc, 0, 2.441, side * 0.983, 7.72, 0.202, 2.01, side * 0.206)
    box(snow, 0, 2.599, side * 0.986, 7.8, 0.15, 2.058, side * 0.206)
  }
  for (const [a, b, v] of [
    [13, 30, 25.78],
    [41, 65, 30.66],
    [72, 96, 30.75],
    [104, 128, 30.79],
    [157, 181, 30.98],
    [191, 223, 25.91],
  ]) {
    const count = Math.ceil((b - a) / 2.45)
    const mid = (a + b) / 2
    boxes.push([...kandaharPoint(mid, v), b - a, 0.116, yaw])
    let prev
    for (let i = 0; i <= count; i++) {
      const [X, Z] = kandaharPoint(a + ((b - a) * i) / count, v)
      const y = H(X, Z)
      batch.box(zinc, X, y + 0.432, Z, 0.084, 1.35, 0.094, 0, yaw)
      if (prev) {
        const [A, B, Y] = prev
        for (const dy of [0.18, 1.06]) batch.line(zinc, A, Y + dy, B, X, y + dy, Z, 0.045, 0.045, 5)
        for (let j = 1; j < 8; j++) {
          const t = j / 8
          batch.box(
            0x70777a,
            A + (X - A) * t,
            Y + (y - Y) * t + 0.6,
            B + (Z - B) * t,
            0.034,
            0.86,
            0.044,
            0,
            yaw,
          )
        }
      }
      prev = [X, Z, y]
    }
  }
  return boxes
}
