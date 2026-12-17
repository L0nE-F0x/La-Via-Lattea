// Street architecture in local metres. +Z looks out from a surveyed wall.
// The footprints constrain the ends of the wings. Elevations are estimates
// from the views listed in docs/phase7/sestriere.md.
import { frame } from './lodges.js'
import { rows } from './village-material.js'
import { point } from './routes.js'

const snow = 0xf3f7ff,
  zinc = 0x4b5157,
  charcoal = 0x25292e,
  cedar = 0x93482a,
  oak = 0xb96839,
  dark = 0x452c25
const ivory = 0xe6ddca,
  render = 0xb34c39

function atWall(b, glass, [x, z, w, , yaw], y, offset = 0) {
  const [X, Z] = point([x, z], yaw + Math.PI / 2, offset)
  const f = frame(b, X, y, Z, yaw)
  return {
    ...f,
    mount(key, u, h, d, size = 1) {
      const [px, pz] = point(point([X, Z], yaw, d), yaw + Math.PI / 2, u)
      glass.fittings.add(key, px, y + h, pz, yaw, size)
    },
    w,
    pane: (u, h, d, width, height, lit = 0) => glass.add(X, Z, yaw, u, y + h, d, width, height, lit),
  }
}

// A folded roof has two planes and a separate snowpack. The ridge runs
// perpendicular to the wall and covers the full depth of the bay.
function gable({ box, panel }, width, eave, rise, front, back, colour, trim) {
  const half = width / 2,
    slope = Math.atan2(rise, half),
    rafter = Math.hypot(half, rise)
  const mid = (front + back) / 2,
    depth = front - back
  for (const side of [-1, 1]) {
    const u = (side * half) / 2,
      y = eave + rise / 2,
      r = -side * slope
    box(dark, u, y, mid, rafter + 0.015, 0.19, depth, r)
    box(zinc, u, y + 0.12, mid, rafter + 0.035, 0.09, depth + 0.09, r)
    box(snow, u, y + 0.275, mid, rafter + 0.052, 0.238, depth + 0.18, r)
    box(trim, u, y - 0.034, front + 0.032, rafter, 0.23, 0.11, r)
  }
  panel(colour, front - 0.53, width, eave, rise)
  panel(dark, back + 0.08, width, eave, rise)
}

function balustrade({ box, pane }, w, h, d, n) {
  box(cedar, 0, h - 0.12, d - 0.65, w, 0.26, 1.61)
  box(dark, 0, h - 0.075, d + 0.164, w, 0.066, 0.055)
  box(snow, 0, h + 0.035, d - 0.56, w, 0.096, 1.47)
  for (let i = 0; i <= n; i++) {
    const x = (i / n - 0.5) * (w - 0.16)
    box(oak, x, h + 0.51, d, 0.105, 1.13, 0.13)
    if (i) pane(x - (w - 0.16) / n / 2, h + 0.54, d, (w - 0.16) / n - 0.108, 0.81, -1)
  }
  box(cedar, 0, h + 1.068, d, w, 0.118, 0.148)
  box(snow, 0, h + 1.15, d, w + 0.01, 0.058, 0.164)
}

function casement({ box, pane }, u, y, d, w, h, n, lit) {
  box(charcoal, u, y, d, w + 0.18, h + 0.16, 0.12)
  pane(u, y, d + 0.068, w, h, lit)
  for (let i = 1; i < n; i++) box(dark, u + w * (i / n - 0.5), y, d + 0.103, 0.083, h, 0.101)
  box(zinc, u, y - h / 2 - 0.05, d + 0.127, w + 0.27, 0.095, 0.235)
}

export function duCol(b, glass, edges, roof) {
  // Four red, enclosed bays step forward between the two open timber wings.
  const base = roof - 8.65
  for (const j of [0, 2, 4]) {
    const edge = edges[j],
      centre = j === 2,
      count = centre ? 4 : 6
    const w = edge[2] / count
    for (let i = 0; i < count; i++) {
      const f = atWall(b, glass, edge, base, (i + 0.5 - count / 2) * w)
      const { box } = f
      const finish = centre ? render : dark
      const rise = w * 0.218
      gable(f, w, 8.65, rise, 1.8, centre ? -23.78 : -19.15, finish, zinc)
      box(finish, 0, 6.09, 0.073, w, 5.34, 0.27)
      const depth = centre ? 1.23 : 0.41
      box(cedar, 0, 3.36, 0.8, w - 0.018, 0.32, 1.93)
      // Recessed brass strips point down at the windows. Keep them in
      // the timber draw so dusk does not add a light per shop.
      for (const r of [-1, 0, 1]) {
        const u = r * w * 0.327
        box(dark, u, 3.189, 0.95, 1.54, 0.046, 0.185)
        const lamp = b.p.length / 3
        box(0xffe1ad, u, 3.16, 0.95, 1.43, 0.026, 0.118)
        b.tag(lamp, -3, 1.35)
      }
      box(zinc, 0, 3.58, 0.85, w, 0.12, 1.97)
      if (centre) box(render, 0, 6.05, 0.694, w - 0.02, 5.17, 1.037)
      for (const sign of [-1, 1]) {
        const u = sign * (w / 2 - 0.21)
        box(centre ? dark : 0x777461, u, 6.07, 0.894, 0.42, 5.72, 1.75)
        box(cedar, u, 6.04, 1.799, 0.26, 5.73, 0.107)
      }
      for (const level of [0, 1]) {
        const h = 3.66 + level * 2.84
        const bays = centre ? 3 : 4
        for (let k = 0; k < bays; k++) {
          const span = (w - 1.18) / bays
          const u = (k + 0.5 - bays / 2) * span
          casement(
            f,
            u,
            h + 1.19,
            depth,
            span * (centre ? 0.79 : 0.94),
            2.19,
            3,
            (i * 7 + k * 3 + j + level) % 5 === 1 ? 1 : 0,
          )
        }
        if (!centre) balustrade(f, w - 0.68, h, 1.697, 10)
        else box(dark, 0, h - 0.07, 1.35, w - 0.72, 0.12, 0.25)
      }
      // Mount winter ornaments on the projecting beam, clear of the glazing.
      f.mount('rosone', 0, 9.81, 2.009, centre ? 0.85 : 1)
      for (const side of [-1, 1]) f.mount('festone', side * w * 0.22, 2.916, 1.83, 1.1)
      if (!centre) {
        f.mount('abete', (i % 2 ? -1 : 1) * w * 0.35, 3.65, 1.014, 0.93)
        for (const side of [-1, 1]) {
          const u = side * w * 0.122
          const y = 3.66 + 1.17
          box(dark, u, y - 0.068, 1.85, 1.45, 0.104, 0.412)
          for (const k of [-1, 1]) box(zinc, u + 0.5 * k, y - 0.214, 1.86, 0.037, 0.49, 0.054, 0, -0.65)
          f.mount('fioriera', u, y - 0.032, 1.864)
        }
      }
      box(cedar, 0, 7.43, 1.76, 0.295, 7.65, 0.4)
      box(cedar, 0, 8.62, 1.584, w - 0.1, 0.255, 0.4)
      for (const s of [-1, 1]) {
        casement(f, s * w * 0.123, 9.31, 1.41, w * 0.194, 0.922, 2, 0)
        if (!centre) box(oak, s * w * 0.235, 6.76, 1.68, 0.202, 6.29, 0.21)
      }
    }
  }
}

// The cinema side of the square has a low slate roof with a row of
// projecting dormer windows. Keep the glazed shop gallery beneath them.
function dormers(b, glass, edge, roof, count, depth) {
  const w = edge[2] / count,
    pitch = 0.49,
    run = depth / 2 + 0.74
  const { box } = atWall(b, glass, edge, roof)
  const slant = run / Math.cos(pitch)
  for (const side of [-1, 1]) {
    const d = -depth / 2 + (side * run) / 2
    const y = (run * Math.tan(pitch)) / 2
    box(zinc, 0, y, d, edge[2] + 0.025, 0.29, slant, 0, side * pitch)
    box(snow, 0, y + 0.19, d, edge[2] + 0.11, 0.165, slant + 0.14, 0, side * pitch)
  }
  box(dark, 0, 0.02, 0.734, edge[2], 0.29, 0.24)
  box(zinc, 0, 0.06, 0.87, edge[2], 0.11, 0.12)
  // Close the gable ends in the cross-street views.
  for (const side of [-1, 1]) {
    const [x, z] = point(edge, edge[4], -depth / 2)
    const [X, Z] = point([x, z], edge[4] + Math.PI / 2, side * (edge[2] * 0.5 - 0.055))
    const end = frame(b, X, roof, Z, edge[4] + (side * Math.PI) / 2)
    end.panel(0xa59685, 0, run * 2, 0, run * Math.tan(pitch))
  }
  for (let i = 0; i < count; i++) {
    const f = atWall(b, glass, edge, roof, (i + 0.5 - count / 2) * w)
    const width = Math.min(w * 0.66, 3.72)
    const base = i % 3 === 0 ? 0x99613f : 0x74402b
    gable(f, width + 0.42, 2.02, 0.96, 0.74, -5.1, ivory, zinc)
    f.box(base, 0, 1.22, -1.82, width, 1.78, 3.98)
    for (const side of [-1, 1]) {
      f.box(ivory, side * (width / 2 - 0.075), 1.22, -1.6, 0.18, 1.84, 3.83)
      if (i % 4 !== 1) f.mount('scuro', side * width * 0.402, 0.58, 0.355, 0.92)
      f.box(dark, side * width * 0.348, 1.22, 0.219, 0.06, 1.61, 0.085)
    }
    if (i % 4 !== 1) casement(f, 0, 1.27, 0.23, width * 0.63, 1.38, 2, i % 3 === 0 ? 1 : 0)
    else for (let k = -6; k <= 6; k++) f.box(0x502e23, k * width * 0.048, 1.2, 0.18, 0.035, 1.6, 0.047)
    f.box(zinc, 0, 0.404, 0.5, width + 0.23, 0.18, 1.15)
    f.box(snow, 0, 0.52, 0.51, width + 0.26, 0.092, 1.18)
    for (let k = -4; k <= 4; k++) f.box(zinc, k * width * 0.11, 0.856, 0.89, 0.038, 0.84, 0.043)
    f.box(zinc, 0, 1.25, 0.89, width, 0.069, 0.077)
  }
}

function gallery(b, glass, edge, y, cover, cinema) {
  const f = atWall(b, glass, edge, y)
  const { box, w } = f
  // The arcade beams are cantilevered, leaving the real walk corridor
  // and the sight line under the canopy open to the player.
  box(dark, 0, -0.36, 0.6, w, 0.185, 1.62)
  box(0x56463a, 0, -0.62, 1.32, w, 0.187, 0.26)
  const count = Math.ceil(w / 2.2),
    bay = w / count
  const height = w > 60 ? 2.16 : cinema ? 1.02 : 1.54
  box(0x453127, 0, -0.76 - height / 2, 0.062, w, height, 0.11)
  box(0x151d24, 0, -0.74 - height, 0.135, w, 0.12, 0.24)
  for (let i = 0; i < count; i++) {
    const x = bay * (i + 0.5 - count / 2)
    if (cinema && Math.abs(x - 4) < 5) continue
    if (cover) {
      const h = height - 0.24
      f.pane(x, -0.76 - height / 2, 0.125, bay - 0.1, h, i % 8 === 4 ? 1 : 0)
      box(0x332a23, x, -0.76 - height / 2, 0.157, 0.08, h, 0.116)
      box(0x694635, x - bay / 2, -0.76 - height / 2, 0.159, 0.112, height, 0.121)
    }
    if (cover) {
      box(zinc, x, -0.42, 1.86, bay - 0.025, 0.076, 1.64, 0, 0.168)
      box(0x77949b, x, -0.365, 1.89, bay - 0.11, 0.07, 1.54, 0, 0.168)
      box(zinc, x - bay / 2, -0.42, 1.85, 0.086, 0.157, 1.69, 0, 0.168)
      box(0xc7d6e1, x, -0.56, 2.66, bay - 0.03, 0.126, 0.128)
    }
    box(0xffdf9c, x, -0.468, 1.04, 0.73, 0.048, 0.13)
  }
}

// The west side is a different building. The timber window bays stand
// proud of pale render and alternate with taller, capped ventilation shafts.
function westArcade(b, glass, edge, roof) {
  const n = 8,
    w = edge[2] / n
  for (let i = 0; i < n; i++) {
    const f = atWall(b, glass, edge, roof, (i + 0.5 - n / 2) * w)
    const { box } = f
    const h = 2.62 + (i % 2) * 0.32
    box(ivory, 0, h * 0.5, -6, w - 0.023, h, 12.26)
    box(dark, 0, h - 0.33, 0.317, w - 0.15, 0.52, 0.63)
    box(zinc, 0, h, -6, w - 0.028, 0.21, 13.7)
    box(snow, 0, h + 0.173, -6, w - 0.014, 0.22, 13.77)
    box(0x56372a, -0.54, 1.285, 0.566, w * 0.63, 2.83, 1.1)
    casement(f, -0.54, 1.36, 1.149, w * 0.53, 2.19, 4, i % 3 === 1 ? 1 : 0)
    for (const k of [-1, 1]) box(cedar, -0.54 + k * w * 0.282, 1.3, 1.24, 0.175, 2.83, 0.25)
    box(zinc, -0.54, 2.68, 0.87, w * 0.67, 0.235, 1.29)
    box(snow, -0.54, 2.872, 0.8, w * 0.68, 0.2, 1.52)
    const q = w * 0.37
    box(0xbeb6a4, q, 1.69, -0.376, 1.68, 4.06, 1.85)
    box(charcoal, q, 3.86, -0.35, 1.79, 0.7, 1.98)
    for (let k = -3; k <= 3; k++) box(dark, q + k * 0.227, 3.86, 0.65, 0.075, 0.7, 0.075)
    box(snow, q, 4.286, -0.35, 1.91, 0.18, 2.105)
  }
  gallery(b, glass, edge, roof, true, false)
}

// Recessed lodges climb the east side of Via Louset. The exposed
// retaining wall below each terrace follows the gradient of the path.
function louset(b, glass, edge, roof, H) {
  const n = Math.round(edge[2] / 5.15),
    w = edge[2] / n
  for (let i = 0; i < n; i++) {
    const u = w * (i + 0.5 - n / 2),
      pt = point(edge, edge[4] + Math.PI / 2, u)
    const y = H(...pt)
    const f = atWall(b, glass, edge, y, u)
    const overBaita = edge[2] > 55 && u < 0 && u > -edge[2] / 4
    if (!overBaita) f.box(0xb9ae8d, 0, 3.16, 0.64, w - 0.02, 0.5, 1.7)
    if (!overBaita)
      for (let k = 0; k < 3; k++) f.box(charcoal, (k - 1) * 0.77, 3.15, 1.507, 0.303, 0.16, 0.084)
    const start = overBaita ? 2051.2 - y : 3.4
    const levels = Math.max(1, Math.round((roof - y - start) / 3.14))
    const h = (roof - y - start) / levels
    for (let k = 0; k < levels; k++) {
      const base = k * h + start
      f.box(0x3d3031, 0, base + h / 2, 0.16, w - 0.24, h - 0.04, 0.28)
      casement(f, 0, base + h * 0.435, 0.324, w * 0.65, h * 0.69, 3, (k * 3 + i) % 5 === 0 ? 1 : 0)
      f.box(0x958969, -w * 0.5 + 0.076, base + h / 2, 0.779, 0.158, h - 0.003, 1.533)
      f.box(0x726754, 0, base, 0.823, w - 0.06, 0.191, 1.71)
      f.box(0x534033, 0, base + 0.58, 1.537, w - 0.121, 0.94, 0.136)
      f.box(0x302720, 0, base + 1.05, 1.54, w - 0.1, 0.12, 0.148)
      f.box(snow, 0, base + 1.148, 1.545, w - 0.096, 0.083, 0.169)
    }
    f.box(zinc, 0, roof - y + 0.01, 0.82, w - 0.01, 0.21, 1.88)
    f.box(snow, 0, roof - y + 0.165, 0.79, w - 0.014, 0.126, 1.96)
  }
}

export function arcadeType(building) {
  if (building.site) return building.site
  if (
    building.survey &&
    building.use === 'shop' &&
    building.p.every(([x, z]) => {
      const v = 0.824 * (x - 201.16) + 0.567 * (z - 142.59)
      return z > 175 && z < 305 && v > 28 && v < 56
    })
  )
    return 'piste-side'
  if (
    building.use === 'shop' &&
    building.survey &&
    building.p.some(([x, z]) => Math.hypot(x + 93.74, z - 248.19) < 0.5)
  )
    return 'west'
}

export function upperFloors(b, glass, edges, roof, type, H) {
  if (type === 'du-col') duCol(b, glass, edges, roof)
  if (type === 'fraiteve') {
    dormers(b, glass, edges[6], roof, 6, 16)
    dormers(b, glass, edges[8], roof + 0.04, 4, 12)
    gallery(b, glass, edges[6], roof, true, true)
    gallery(b, glass, edges[8], roof, true, false)
  }
  if (type === 'west') westArcade(b, glass, edges[4], roof)
  if (type === 'louset') for (const i of [0, 22]) louset(b, glass, edges[i], roof, H)
}
