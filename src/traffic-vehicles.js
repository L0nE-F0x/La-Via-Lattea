import { asphalt, faceUV, grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  positionGeometry,
  positionWorld,
  normalWorld,
  texture,
  uv,
  vec2,
  vec3,
  mix as mix3,
} from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, mix } from './geometry.js'
import { darkness } from './daylight.js'
import { at, bearing, point } from './routes.js'

// Metres from the midpoint between the axles. `track` is half the distance
// between the tyre centres and `half` the body width without its mirrors.
export const kinds = {
  city: { wheelbase: 2.34, front: 1.85, rear: 1.87, half: 0.81, track: 0.69, radius: 0.3, height: 1.58 },
  estate: { wheelbase: 2.7, front: 2.24, rear: 2.36, half: 0.91, track: 0.78, radius: 0.335, height: 1.48 },
  van: { wheelbase: 3.3, front: 2.52, rear: 2.72, half: 0.98, track: 0.84, radius: 0.345, height: 2.32 },
  bus: { wheelbase: 4.2, front: 3.6, rear: 4.1, half: 1.12, track: 0.95, radius: 0.42, height: 2.84 },
}

// What each surface is made of. The number travels with the vertex colour,
// so one material and one draw call cover a whole vehicle.
const trim = 0,
  paint = 1,
  glass = 2,
  metal = 3,
  head = 4,
  tail = 5,
  amber = 6,
  livery = 7,
  saloon = 8,
  display = 9
const black = 0x11151b,
  rubber = 0x1b1e23,
  steel = 0x8d969e,
  chrome = 0xc4cdd5

const matrix = new T.Matrix4(),
  colour = new T.Color()

class Shape {
  p = []
  n = []
  c = []
  t = []
  // Keep each source normal. `tone` may be one colour or one per triangle.
  add(source, tone, finish, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = source.index ? source.toNonIndexed() : source.clone()
    g.applyMatrix4(matrix.makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z))
    const { position, normal, uv: coords } = g.attributes
    colour.set(tone)
    for (let i = 0; i < position.count; i++) {
      this.p.push(position.getX(i), position.getY(i), position.getZ(i))
      this.n.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      this.c.push(colour.r, colour.g, colour.b, finish)
      this.t.push(finish >= livery ? coords.getX(i) : 0, finish >= livery ? coords.getY(i) : 0)
    }
    return this
  }
  box(tone, finish, x, y, z, w, h, d, r = 0, rx = 0, ry = 0, rz = 0) {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
      : new T.BoxGeometry(w, h, d)
    return this.add(g, tone, finish, x, y, z, rx, ry, rz)
  }
  // Round stock along an axis. 0 runs across the car, 1 upright, 2 forward.
  rod(tone, finish, x, y, z, r, length, axis = 0, sides = 16, end = r) {
    const g = new T.CylinderGeometry(end, r, length, sides)
    return this.add(g, tone, finish, x, y, z, axis === 2 ? Math.PI / 2 : 0, 0, axis === 0 ? -Math.PI / 2 : 0)
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('coat', new T.Float32BufferAttribute(this.c, 4))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.t, 2))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

// Monotone cubic through the body lines, so no panel bulges past its keys.
function curve(keys, column) {
  const x = keys.map((k) => k[0]),
    y = keys.map((k) => k[column])
  const d = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]))
  const m = y.map((_, i) => {
    if (i === 0) return d[0]
    if (i === y.length - 1) return d.at(-1)
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])
  })
  return (v) => {
    let i = 0
    while (i < x.length - 2 && v > x[i + 1]) i++
    const h = x[i + 1] - x[i],
      t = clamp((v - x[i]) / h)
    const a = t * t * (3 - 2 * t)
    return y[i] * (1 - a) + y[i + 1] * a + h * (m[i] * t * (1 - t) ** 2 - m[i + 1] * t * t * (1 - t))
  }
}

// Loft one body from cross-sections. Each key is
//   [z, half width, belt, roof, half width at the roof]
// The lower edge follows both wheel arches, and a section without a cabin
// folds its windows flat into the bonnet.
function loft(shape, kind, spec, fine) {
  const { keys, sill, windows = [], screen, back, skin = paint } = spec
  const columns = [1, 2, 3, 4].map((k) => curve(keys, k))
  const arch = kind.radius + spec.arch
  const axles = [-kind.wheelbase / 2, kind.wheelbase / 2]
  const stations = new Set(keys.map((k) => k[0]))
  const arcs = fine ? 12 : 6
  for (const z of axles)
    for (let i = 0; i <= arcs; i++) stations.add(+(z - arch * Math.cos((i * Math.PI) / arcs)).toFixed(4))
  for (const [a, b] of windows) stations.add(a).add(b)
  const z0 = keys[0][0],
    z1 = keys.at(-1)[0]
  const sorted = [...stations].filter((z) => z >= z0 && z <= z1).sort((a, b) => a - b)
  const zs = sorted.filter((z, i) => !i || z - sorted[i - 1] > 0.004)
  const bottom = (z) => {
    let y = sill
    for (const a of axles)
      if (Math.abs(z - a) < arch) y = Math.max(y, kind.radius + Math.sqrt(arch ** 2 - (z - a) ** 2))
    return y
  }
  const rings = zs.map((z) => {
    const [w, belt, roof, top] = columns.map((c) => c(z))
    const b = Math.min(bottom(z), belt - 0.1),
      h = roof - belt,
      cabin = clamp(h / 0.35)
    const waist = Math.max(b + 0.07, mix(sill, belt, 0.55))
    return [
      [0, sill],
      [w * 0.66, sill],
      [w * 0.66, b],
      [w - 0.03, b],
      [w - 0.005, b + 0.025],
      [w, Math.max(b + 0.045, sill + spec.cladding)],
      [w * 1.004, waist],
      [w * 0.985, Math.max(waist + 0.01, belt - 0.06)],
      [mix(w * 0.93, w * 0.962, cabin), belt],
      [mix(w * 0.88, w * 0.945, cabin), belt + Math.min(0.02, h * 0.2)],
      [mix(w * 0.84, top, cabin), belt + h * mix(0.55, 1, cabin) - 0.12 * cabin],
      [mix(w * 0.76, top - 0.055, cabin), roof - 0.03 * cabin],
      [w * 0.42, roof + 0.006],
      [0, roof + 0.012],
    ]
  })
  const p = [],
    tags = []
  const inside = ([a, b], lo, hi) => lo >= a - 0.005 && hi <= b + 0.005
  const tag = (k, lo, hi) => {
    if (k < 3) return [black, trim]
    if (k < 5) return [spec.cladding > 0.06 ? 0x1d2126 : 0xffffff, spec.cladding > 0.06 ? trim : skin]
    if (k === 8) return [black, trim]
    if (k >= 9) {
      const pane = inside(screen, lo, hi) || (back && inside(back, lo, hi))
      if (pane) return k === 10 ? [black, trim] : [0x0b131b, glass]
      if (k === 9) {
        if (windows.some((w) => inside(w, lo, hi))) return [0x0b131b, spec.saloon ? saloon : glass]
        if (spec.saloon) return [black, trim]
        if (lo > screen[0] || spec.panels) return [0xffffff, paint]
        return [black, trim]
      }
      return [spec.roof ?? 0xffffff, spec.roof ? trim : paint]
    }
    return [0xffffff, skin]
  }
  const face = (a, b, c, info) => {
    p.push(...a, ...b, ...c)
    tags.push(info)
  }
  for (let i = 0; i + 1 < zs.length; i++)
    for (let k = 0; k + 1 < rings[0].length; k++) {
      const info = tag(k, zs[i], zs[i + 1])
      for (const s of [1, -1]) {
        const v = (ring, j, z) => [rings[ring][j][0] * s, rings[ring][j][1], z]
        const a = v(i, k, zs[i]),
          b = v(i, k + 1, zs[i]),
          c = v(i + 1, k + 1, zs[i + 1]),
          d = v(i + 1, k, zs[i + 1])
        if (s > 0) {
          face(a, b, c, info)
          face(a, c, d, info)
        } else {
          face(a, c, b, info)
          face(a, d, c, info)
        }
      }
    }
  // Close the nose and the tailgate.
  for (const [i, dir] of [
    [0, -1],
    [zs.length - 1, 1],
  ]) {
    const ring = rings[i],
      z = zs[i],
      hub = [0, mix(sill, ring.at(-1)[1], 0.5), z]
    for (let k = 0; k + 1 < ring.length; k++)
      for (const s of [1, -1]) {
        const a = [ring[k][0] * s, ring[k][1], z],
          b = [ring[k + 1][0] * s, ring[k + 1][1], z]
        const info = [0xffffff, skin === livery ? livery : paint]
        if (s * dir > 0) face(hub, a, b, info)
        else face(hub, b, a, info)
      }
  }
  let g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g = toCreasedNormals(g, 0.62)
  const { position, normal } = g.attributes
  const length = z1 - z0
  tags.forEach(([tone, finish], i) => {
    colour.set(tone)
    for (let j = 0; j < 3; j++) {
      const k = i * 3 + j
      const x = position.getX(k),
        y = position.getY(k),
        z = position.getZ(k)
      shape.p.push(x, y, z)
      shape.n.push(normal.getX(k), normal.getY(k), normal.getZ(k))
      shape.c.push(colour.r, colour.g, colour.b, finish)
      // Both sides read from left to right as seen from the pavement.
      const along = x > 0 ? (z1 - z) / length : (z - z0) / length
      shape.t.push(clamp(along, 0.004, 0.996), art.side * clamp(y / 3, 0, 1))
    }
  })
  return columns
}

// Fractions of the shared canvas: the side of the bus, then two blinds.
const art = { width: 1536, height: 768, side: 600 / 768, rows: [684 / 768, 1] }

// A clear winter night over the ridge, which is where the Milky Way and the
// resort share a name. Painted from scratch at 200 px per metre.
function liveryCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = art.width
  canvas.height = art.height
  const c = canvas.getContext('2d')
  const W = art.width,
    H = 600
  // Image rows run down from the roof. 200 px is one metre.
  const base = canvas.height - H
  c.fillStyle = '#f3f6f8'
  c.fillRect(0, 0, W, canvas.height)
  c.save()
  c.translate(0, base)
  const night = c.createLinearGradient(0, H * 0.5, 0, H)
  night.addColorStop(0, '#143f7c')
  night.addColorStop(0.45, '#0d2a5c')
  night.addColorStop(1, '#0a1b3c')
  // The white front breaks into the blue along a fall line.
  c.fillStyle = night
  c.fillRect(0, 0, W, H)
  let seed = 41
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  // The galaxy climbs from the rear wheel to the roofline.
  for (let i = 0; i < 900; i++) {
    const t = rnd(),
      spread = (rnd() + rnd() + rnd() - 1.5) * 120
    const x = t * W,
      y = H * 0.93 - t * H * 0.34 + spread
    const near = 1 - Math.min(1, Math.abs(spread) / 170)
    c.fillStyle = ['#ffffff', '#bfe0ff', '#ffe6b5'][Math.floor(rnd() * 3)]
    c.globalAlpha = 0.25 + near * 0.7 * rnd()
    c.beginPath()
    c.arc(x, y, 0.7 + rnd() * rnd() * 2.7, 0, 7)
    c.fill()
  }
  c.globalAlpha = 1
  for (const [dx, size, fill] of [
    [0, 78, '#f4f8fb'],
    [0, 50, '#7cb9e8'],
  ]) {
    c.fillStyle = fill
    c.beginPath()
    c.moveTo(0, H)
    const peaks = [
      0, 0.4, 0.07, 0.95, 0.13, 0.5, 0.2, 1.25, 0.29, 0.42, 0.37, 0.86, 0.45, 0.3, 0.55, 1.05, 0.64, 0.45,
      0.72, 0.9, 0.81, 0.35, 0.9, 1.12, 1, 0.5,
    ]
    for (let i = 0; i < peaks.length; i += 2) c.lineTo(peaks[i] * W + dx, H - 52 - peaks[i + 1] * size * 0.9)
    c.lineTo(W, H)
    c.fill()
  }
  c.fillStyle = '#f5a623'
  c.fillRect(0, H * 0.618 - 5, W, 7)
  c.textBaseline = 'middle'
  c.fillStyle = '#ffffff'
  c.font = 'italic 800 84px "Barlow Condensed", "Arial Narrow", sans-serif'
  c.textAlign = 'left'
  c.fillText('VIA LATTEA', W * 0.37, H * 0.705)
  c.fillStyle = '#ffc65a'
  c.font = '700 33px "Barlow Condensed", "Arial Narrow", sans-serif'
  c.fillText('SKI BUS · NAVETTE · NAVETTA', W * 0.372, H * 0.795)
  // The cabin behind tinted glass: ceiling lights, seats and the day's skiers.
  const top = H * (1 - 2.62 / 3),
    floor = H * (1 - 1.08 / 3)
  const cabin = c.createLinearGradient(0, top, 0, floor)
  cabin.addColorStop(0, '#ffe9bd')
  cabin.addColorStop(0.16, '#c6a474')
  cabin.addColorStop(1, '#4b4238')
  c.fillStyle = cabin
  c.fillRect(0, top, W, floor - top)
  const hats = ['#d9472b', '#f3c13a', '#2b7ea3', '#ece9df', '#5b8c4b', '#8e3b6b']
  const coats = ['#24415f', '#7c2a24', '#2f5645', '#3a3543', '#b86e2c']
  c.save()
  c.beginPath()
  c.rect(0, top, W, floor - top)
  c.clip()
  for (let i = 0; i < 12; i++) {
    const x = 90 + i * 122
    c.fillStyle = '#20406b'
    c.beginPath()
    c.roundRect(x - 44, floor - 112, 50, 130, 14)
    c.fill()
    if (i % 5 === 3) continue
    const tall = (i * 37) % 22
    c.fillStyle = coats[i % coats.length]
    c.beginPath()
    c.roundRect(x - 8, floor - 88 - tall, 68, 130, 26)
    c.fill()
    c.fillStyle = ['#d8a888', '#b98260', '#e5bd9e'][i % 3]
    c.beginPath()
    c.arc(x + 26, floor - 112 - tall, 21, 0, 7)
    c.fill()
    c.fillStyle = hats[(i * 5) % hats.length]
    c.beginPath()
    c.arc(x + 26, floor - 119 - tall, 23, Math.PI, 0)
    c.fill()
    c.beginPath()
    c.arc(x + 26, floor - 145 - tall, 7, 0, 7)
    c.fill()
  }
  c.restore()
  c.strokeStyle = '#e8b93c'
  c.lineWidth = 5
  c.beginPath()
  c.moveTo(0, top + 34)
  c.lineTo(W, top + 34)
  c.stroke()
  // White roof cove above the windows.
  c.fillStyle = '#f3f6f8'
  c.fillRect(0, 0, W, top - 3)
  c.restore()
  for (const [i, name] of ['MONTGENÈVRE', 'SESTRIERE'].entries()) {
    const y = i * 84
    c.fillStyle = '#080b10'
    c.fillRect(0, y, W, 84)
    c.fillStyle = '#ffb02e'
    c.font = '700 76px "Barlow Condensed", "Arial Narrow", sans-serif'
    c.textAlign = 'center'
    c.fillText(name, W / 2, y + 45)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

const both = [1, -1]

function plate(b, z, y, dir) {
  b.box(black, trim, 0, y, z - dir * 0.012, 0.56, 0.15, 0.02)
  b.box(0xeef0e8, trim, 0, y, z, 0.52, 0.112, 0.016)
  for (const s of both) b.box(0x1c4a9d, trim, s * 0.237, y, z + dir * 0.003, 0.046, 0.112, 0.016)
  // Two groups of characters, legible as a number plate at passing speed.
  for (let i = 0; i < 7; i++)
    b.box(black, trim, (i - 3) * 0.056 + (i > 2 ? 0.014 : -0.014), y, z + dir * 0.006, 0.033, 0.07, 0.012)
}

function mirrors(b, x, y, z, size = 1) {
  for (const s of both) {
    b.box(black, trim, s * (x - 0.02), y - 0.035 * size, z, 0.13, 0.035, 0.05, 0.012)
    b.box(0xffffff, paint, s * (x + 0.09 * size), y + 0.025 * size, z, 0.185 * size, 0.135 * size, 0.1, 0.04)
    b.box(0x8ca3b4, glass, s * (x + 0.09 * size), y + 0.025 * size, z - 0.052, 0.15 * size, 0.1 * size, 0.008)
    b.box(0xffa53a, amber, s * (x + 0.12 * size), y + 0.02 * size, z + 0.051, 0.1 * size, 0.018, 0.008)
  }
}

function seams(b, columns, zs, low) {
  const [w, belt] = columns
  for (const z of zs)
    for (const s of both) {
      const top = belt(z) - 0.03
      b.box(0x0a0d11, trim, s * (w(z) - 0.0045), (low + top) / 2, z, 0.014, top - low, 0.011)
    }
}

function handles(b, columns, zs, y) {
  for (const z of zs)
    for (const s of both) {
      b.box(0x0d1014, trim, s * (columns[0](z) - 0.005), y, z, 0.014, 0.045, 0.18)
      b.box(0xffffff, paint, s * (columns[0](z) + 0.018), y + 0.005, z, 0.02, 0.026, 0.16, 0.008)
    }
}

function wipers(b, x, y, z, rise) {
  for (const u of x) b.box(black, trim, u, y, z, 0.5, 0.016, 0.022, 0, 0, 0, rise)
}

// A pair of skis with bindings and turned-up tips on roof bars.
function roofSkis(b, y, z, tones) {
  for (const bar of [-0.42, 0.42]) {
    b.box(black, trim, 0, y - 0.05, z + bar, 1.18, 0.03, 0.06, 0.012)
    for (const s of both) b.box(black, trim, s * 0.57, y - 0.085, z + bar, 0.06, 0.09, 0.09, 0.015)
  }
  tones.forEach((tone, i) => {
    for (const k of [0, 1]) {
      const x = -0.42 + i * 0.29 + k * 0.105
      b.box(tone, trim, x, y - 0.015, z, 0.085, 0.02, 1.55)
      b.box(tone, trim, x, y + 0.02, z + 0.83, 0.085, 0.018, 0.17, 0, -0.42)
      b.box(black, trim, x, y + 0.02, z - 0.1, 0.06, 0.055, 0.24, 0.012)
    }
  })
}

function cityCar(fine) {
  const kind = kinds.city,
    b = new Shape()
  const spec = {
    sill: 0.2,
    arch: 0.065,
    cladding: 0.18,
    keys: [
      [-1.85, 0.71, 0.86, 0.92, 0.55],
      [-1.8, 0.76, 0.93, 1.06, 0.6],
      [-1.62, 0.795, 0.965, 1.47, 0.635],
      [-1.45, 0.805, 0.965, 1.53, 0.65],
      [-0.6, 0.81, 0.955, 1.565, 0.665],
      [0.3, 0.81, 0.94, 1.545, 0.66],
      [0.52, 0.81, 0.935, 1.49, 0.645],
      [1.08, 0.8, 0.92, 0.985, 0.6],
      [1.5, 0.78, 0.87, 0.93, 0.6],
      [1.71, 0.745, 0.78, 0.83, 0.56],
      [1.8, 0.68, 0.64, 0.68, 0.5],
      [1.83, 0.62, 0.55, 0.58, 0.45],
    ],
    windows: [
      [-1.45, -0.78],
      [-0.7, 0.04],
      [0.12, 0.78],
    ],
    screen: [0.52, 1.08],
    back: [-1.8, -1.62],
  }
  const columns = loft(b, kind, spec, fine)
  b.box(0x1d2126, trim, 0, 0.4, 1.79, 1.3, 0.2, 0.11, 0.05)
  b.box(0x1d2126, trim, 0, 0.42, -1.83, 1.42, 0.22, 0.09, 0.04)
  for (const s of both) {
    b.box(black, trim, s * 0.535, 0.72, 1.745, 0.27, 0.185, 0.09, 0.05, -0.3)
    b.box(0xffffff, head, s * 0.535, 0.725, 1.775, 0.215, 0.135, 0.075, 0.045, -0.3)
    b.box(0xffa53a, amber, s * 0.715, 0.7, 1.685, 0.05, 0.11, 0.08, 0.02, 0, s * 0.5)
    b.box(0x8e1512, tail, s * 0.655, 0.86, -1.815, 0.15, 0.3, 0.08, 0.03)
    b.box(0xffa53a, amber, s * 0.655, 0.68, -1.82, 0.13, 0.06, 0.075, 0.02)
  }
  b.box(black, trim, 0, 0.6, 1.812, 0.74, 0.09, 0.05, 0.02)
  plate(b, 1.852, 0.43, 1)
  plate(b, -1.875, 0.55, -1)
  mirrors(b, 0.83, 1.0, 0.72)
  if (!fine) return b.geometry()
  seams(b, columns, [-0.72, 0.1, 0.86], 0.42)
  handles(b, columns, [-0.58, 0.25], 0.83)
  wipers(b, [-0.3, 0.32], 0.985, 1.075, 0.07)
  b.box(steel, metal, 0, 0.6, 1.835, 0.1, 0.07, 0.02, 0.01)
  b.box(black, trim, 0, 0.915, -1.86, 0.5, 0.04, 0.03)
  b.rod(steel, metal, -0.48, 0.27, -1.85, 0.028, 0.16, 2, 10)
  for (const s of both) {
    b.box(black, trim, s * 0.6, 1.575, -0.55, 0.03, 0.03, 1.45, 0.012)
    b.box(0xcfd6dc, trim, s * 0.812, 0.52, 0.1, 0.012, 0.022, 1.28)
  }
  roofSkis(b, 1.7, -0.5, [0xe2512e, 0x2a9ab0, 0xf0d24a])
  return b.geometry()
}

function estateCar(fine) {
  const kind = kinds.estate,
    b = new Shape()
  const spec = {
    sill: 0.21,
    arch: 0.06,
    cladding: 0.1,
    keys: [
      [-2.34, 0.78, 0.84, 0.9, 0.6],
      [-2.29, 0.84, 0.94, 1.02, 0.63],
      [-2.0, 0.895, 0.96, 1.36, 0.67],
      [-1.75, 0.905, 0.955, 1.425, 0.685],
      [-0.8, 0.91, 0.935, 1.468, 0.7],
      [0.05, 0.91, 0.925, 1.445, 0.69],
      [0.3, 0.91, 0.92, 1.385, 0.67],
      [1.08, 0.9, 0.9, 0.965, 0.66],
      [1.6, 0.885, 0.85, 0.915, 0.65],
      [2.0, 0.85, 0.77, 0.825, 0.62],
      [2.15, 0.78, 0.68, 0.72, 0.56],
      [2.21, 0.7, 0.55, 0.585, 0.5],
    ],
    windows: [
      [-1.9, -1.2],
      [-1.13, -0.4],
      [-0.32, 0.62],
    ],
    screen: [0.3, 1.08],
    back: [-2.29, -2.0],
  }
  const columns = loft(b, kind, spec, fine)
  b.box(0x1d2126, trim, 0, 0.345, 2.15, 1.5, 0.17, 0.14, 0.05)
  b.box(0x1d2126, trim, 0, 0.36, -2.31, 1.6, 0.19, 0.1, 0.04)
  b.box(0x161a1f, trim, 0, 0.575, 2.2, 0.92, 0.16, 0.06, 0.04)
  for (const s of both) {
    b.box(black, trim, s * 0.63, 0.688, 2.085, 0.36, 0.115, 0.13, 0.045, -0.2, s * 0.32)
    b.box(0xffffff, head, s * 0.63, 0.69, 2.11, 0.31, 0.075, 0.12, 0.03, -0.2, s * 0.32)
    b.box(0xffa53a, amber, s * 0.81, 0.675, 1.99, 0.05, 0.07, 0.11, 0.02, 0, s * 0.9)
    b.box(0x8e1512, tail, s * 0.73, 0.82, -2.285, 0.24, 0.145, 0.1, 0.035)
    b.box(0xffa53a, amber, s * 0.79, 0.71, -2.285, 0.12, 0.05, 0.1, 0.02)
  }
  plate(b, 2.235, 0.41, 1)
  plate(b, -2.365, 0.6, -1)
  mirrors(b, 0.92, 0.985, 0.64)
  // Tapered roof box for the family's skis.
  b.box(0x3a424b, paint, -0.2, 1.63, -0.72, 0.74, 0.27, 2.02, 0.12)
  b.box(0x11151b, trim, -0.2, 1.585, -0.72, 0.752, 0.018, 1.86, 0.008)
  for (const z of [-1.35, -0.1]) b.box(black, trim, 0, 1.5, z, 1.24, 0.032, 0.07, 0.012)
  if (!fine) return b.geometry()
  seams(b, columns, [-1.16, -0.36, 0.86], 0.36)
  handles(b, columns, [-1.0, -0.2], 0.83)
  wipers(b, [-0.34, 0.34], 0.955, 1.09, 0.06)
  for (let i = 0; i < 4; i++) b.box(chrome, metal, 0, 0.53 + i * 0.032, 2.232, 0.82, 0.009, 0.012)
  b.box(chrome, metal, 0, 0.885, -2.345, 0.7, 0.022, 0.03, 0.008)
  for (const s of both) {
    b.box(steel, metal, s * 0.61, 1.49, -0.75, 0.035, 0.035, 2.0, 0.014)
    b.rod(steel, metal, s * 0.55, 0.27, -2.35, 0.034, 0.16, 2, 12)
    b.rod(0xfff2d2, head, s * 0.66, 0.37, 2.222, 0.045, 0.02, 2, 12)
  }
  return b.geometry()
}

function deliveryVan(fine) {
  const kind = kinds.van,
    b = new Shape()
  const spec = {
    sill: 0.27,
    arch: 0.07,
    cladding: 0.14,
    panels: true,
    keys: [
      [-2.7, 0.93, 1.12, 2.22, 0.84],
      [-2.66, 0.965, 1.14, 2.28, 0.87],
      [-2.0, 0.98, 1.15, 2.3, 0.88],
      [0.8, 0.98, 1.14, 2.31, 0.88],
      [1.15, 0.98, 1.13, 2.2, 0.85],
      [1.35, 0.98, 1.125, 2.02, 0.81],
      [1.98, 0.97, 1.1, 1.18, 0.75],
      [2.28, 0.93, 1.0, 1.06, 0.72],
      [2.43, 0.86, 0.85, 0.89, 0.66],
      [2.48, 0.78, 0.66, 0.69, 0.6],
    ],
    windows: [[0.42, 1.14]],
    screen: [1.2, 1.98],
  }
  const columns = loft(b, kind, spec, fine)
  b.box(0x1d2126, trim, 0, 0.45, 2.42, 1.66, 0.26, 0.17, 0.06)
  b.box(0x1d2126, trim, 0, 0.43, -2.68, 1.84, 0.19, 0.12, 0.04)
  b.box(0x161a1f, trim, 0, 0.75, 2.46, 0.98, 0.15, 0.06, 0.04)
  for (const s of both) {
    b.box(black, trim, s * 0.68, 0.84, 2.34, 0.34, 0.26, 0.17, 0.06, -0.3, s * 0.3)
    b.box(0xffffff, head, s * 0.68, 0.845, 2.37, 0.28, 0.19, 0.16, 0.05, -0.3, s * 0.3)
    b.box(0xffa53a, amber, s * 0.86, 0.87, 2.22, 0.05, 0.14, 0.12, 0.02, 0, s * 0.9)
    b.box(0x8e1512, tail, s * 0.87, 1.02, -2.69, 0.11, 0.34, 0.07, 0.025)
    b.box(0xffa53a, amber, s * 0.87, 0.8, -2.69, 0.11, 0.08, 0.07, 0.02)
    // Glazed rear doors.
    b.box(0x0b131b, glass, s * 0.4, 1.63, -2.708, 0.6, 0.56, 0.02, 0.008)
    // A bakery's sunrise stripe along the load bay.
    b.box(0xf0a43a, trim, s * 0.986, 0.97, -1.0, 0.01, 0.05, 2.9)
    b.box(0xc5492c, trim, s * 0.986, 0.9, -1.0, 0.01, 0.05, 2.9)
  }
  plate(b, 2.515, 0.5, 1)
  plate(b, -2.75, 0.62, -1)
  mirrors(b, 1.0, 1.28, 1.4, 1.5)
  if (!fine) return b.geometry()
  seams(b, columns, [-2.2, -0.9, 0.34, 1.62], 0.44)
  handles(b, columns, [-0.72, 0.5], 1.0)
  b.box(0x0a0d11, trim, 0, 1.28, -2.703, 0.014, 1.75, 0.012)
  b.box(0x0a0d11, trim, 0.93, 0.955, -1.4, 0.11, 0.018, 2.3)
  wipers(b, [-0.36, 0.38], 1.2, 1.97, 0.07)
  for (let i = 0; i < 3; i++) b.box(steel, metal, 0, 0.71 + i * 0.04, 2.488, 0.9, 0.012, 0.012)
  for (const z of [-2.1, -0.9, 0.3]) b.box(black, trim, 0, 2.39, z, 1.5, 0.035, 0.06, 0.012)
  b.box(0xc9a46a, trim, -0.32, 2.46, -0.85, 0.5, 0.1, 2.7, 0.02)
  return b.geometry()
}

function skiBus(fine) {
  const kind = kinds.bus,
    b = new Shape()
  const spec = {
    sill: 0.31,
    arch: 0.075,
    cladding: 0.05,
    skin: livery,
    saloon: true,
    roof: 0xf2f5f7,
    keys: [
      [-4.08, 1.04, 1.1, 2.62, 0.95],
      [-4.02, 1.1, 1.12, 2.72, 1.0],
      [-3.7, 1.12, 1.12, 2.79, 1.02],
      [2.6, 1.12, 1.12, 2.8, 1.02],
      [3.0, 1.12, 1.11, 2.74, 1.0],
      [3.14, 1.115, 1.1, 2.62, 0.98],
      [3.45, 1.08, 1.06, 1.14, 0.88],
      [3.54, 1.0, 0.94, 0.985, 0.8],
      [3.575, 0.9, 0.72, 0.75, 0.74],
    ],
    windows: [
      [-3.82, -2.72],
      [-2.64, -1.5],
      [-1.42, -0.28],
      [-0.2, 0.94],
      [1.02, 2.16],
      [2.26, 3.02],
    ],
    screen: [3.0, 3.45],
  }
  const columns = loft(b, kind, spec, fine)
  b.box(0x0c2349, trim, 0, 0.44, 3.49, 1.94, 0.27, 0.2, 0.07)
  b.box(0x0c2349, trim, 0, 0.46, -4.05, 2.1, 0.3, 0.12, 0.05)
  // Destination blind in the brow above the screen.
  b.box(0x0c2349, trim, 0, 2.63, 3.13, 1.8, 0.33, 0.16, 0.06, -0.12)
  const blind = new T.PlaneGeometry(1.56, 0.2)
  const { uv: coords } = blind.attributes
  for (let i = 0; i < coords.count; i++)
    coords.setXY(i, mix(0.29, 0.71, coords.getX(i)), mix(art.rows[0], art.rows[1], coords.getY(i)))
  b.add(blind, 0xffffff, display, 0, 2.64, 3.222, -0.12)
  b.box(0x0c2349, trim, 0, 2.5, -4.08, 1.5, 0.28, 0.05, 0.02)
  b.add(blind, 0xffffff, display, 0, 2.5, -4.111, 0, Math.PI)
  b.box(0x0b131b, glass, 0, 1.78, -4.075, 1.7, 0.92, 0.05, 0.02)
  for (const s of both) {
    b.box(black, trim, s * 0.74, 0.76, 3.52, 0.42, 0.24, 0.13, 0.06, 0, s * 0.18)
    for (const j of [-1, 1]) b.rod(0xffffff, head, s * 0.74 + j * 0.095, 0.765, 3.582, 0.072, 0.03, 2, 14)
    b.box(0xffa53a, amber, s * 0.985, 0.77, 3.44, 0.07, 0.17, 0.13, 0.025, 0, s * 0.7)
    b.box(0x8e1512, tail, s * 0.95, 0.86, -4.07, 0.14, 0.32, 0.09, 0.03)
    b.box(0xffa53a, amber, s * 0.95, 1.12, -4.07, 0.14, 0.14, 0.09, 0.03)
    for (const z of [-3.1, -0.6, 1.2]) b.box(0xffa53a, amber, s * 1.122, 0.4, z, 0.012, 0.045, 0.11)
    // Drop-arm mirrors ahead of the corner pillars.
    b.rod(black, trim, s * 1.1, 2.5, 3.28, 0.02, 0.34, 2, 8)
    b.box(black, trim, s * 1.14, 2.2, 3.44, 0.17, 0.5, 0.1, 0.045)
    b.box(0x8ca3b4, glass, s * 1.14, 2.2, 3.386, 0.13, 0.43, 0.008)
  }
  // Folding front door on the kerb side.
  b.box(0x0a1a35, trim, -1.11, 1.36, 2.78, 0.035, 2.06, 0.94, 0.015)
  for (const z of [2.55, 3.0]) b.box(0x0b131b, glass, -1.131, 1.5, z, 0.012, 1.6, 0.36)
  plate(b, 3.6, 0.42, 1)
  plate(b, -4.12, 0.56, -1)
  // Two aircon pods on the roof and a ski rack across the tail.
  b.box(0xe8edf0, trim, 0, 2.88, -1.7, 1.44, 0.2, 1.7, 0.08)
  b.box(0xe8edf0, trim, 0, 2.86, 1.2, 1.1, 0.15, 1.0, 0.07)
  if (!fine) return b.geometry()
  seams(b, columns, [-2.98, -0.24, 1.4], 0.36)
  wipers(b, [-0.45, 0.45], 1.2, 3.46, 0.06)
  for (let i = 0; i < 5; i++) b.box(0x0a1a35, trim, 0, 0.62 + i * 0.045, 3.575, 0.9, 0.018, 0.02)
  for (let i = 0; i < 6; i++) b.box(0x0a1a35, trim, 0, 0.72 + i * 0.05, -4.083, 1.3, 0.02, 0.02)
  for (let i = 0; i < 4; i++) b.box(0x1b2026, trim, 0, 2.985, -2.2 + i * 0.32, 1.1, 0.012, 0.16)
  for (const y of [1.02, 2.0]) b.box(steel, metal, 0, y, -4.16, 1.5, 0.035, 0.06, 0.012)
  const tones = [0xe2512e, 0xe2512e, 0x2a9ab0, 0x2a9ab0, 0xf0d24a, 0xf0d24a, 0xf4f4f0, 0xf4f4f0]
  tones.forEach((tone, i) => {
    const x = (i - 3.5) * 0.125 + (i % 2 ? -0.02 : 0.02)
    b.box(tone, trim, x, 1.5, -4.2, 0.08, 1.62, 0.018)
    b.box(tone, trim, x, 2.36, -4.18, 0.08, 0.14, 0.018, 0, 0.3)
  })
  return b.geometry()
}

// One tyre and alloy, 1 m in radius and centred on its axle. The outer face
// looks along +X. Instances scale it to each vehicle and flip it by side.
function wheelGeometry(fine) {
  const b = new Shape(),
    sides = fine ? 32 : 16
  const profile = [
    [0.6, -0.36],
    [0.9, -0.36],
    [0.985, -0.29],
    [1, -0.2],
    [1, 0.2],
    [0.985, 0.29],
    [0.9, 0.36],
    [0.7, 0.375],
    [0.66, 0.33],
  ].map(([r, x]) => new T.Vector2(r, x))
  b.add(toCreasedNormals(new T.LatheGeometry(profile, sides), 0.7), rubber, trim, 0, 0, 0, 0, 0, -Math.PI / 2)
  b.rod(0x0c0f13, trim, 0.02, 0, 0, 0.68, 0.42, 0, sides)
  if (fine)
    for (let i = 0; i < 40; i++) {
      const a = (i * Math.PI) / 20
      b.box(0x101216, trim, 0, Math.cos(a), Math.sin(a), 0.5, 0.012, 0.045, 0, a, 0, 0)
    }
  b.add(new T.TorusGeometry(0.645, 0.032, 6, sides), chrome, metal, 0.31, 0, 0, 0, Math.PI / 2)
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5
    for (const s of both)
      b.box(
        0xaab3bb,
        metal,
        0.265,
        0.37 * Math.cos(a + s * 0.16),
        0.37 * Math.sin(a + s * 0.16),
        0.07,
        0.55,
        0.075,
        0,
        a + s * 0.09,
      )
  }
  b.rod(0xaab3bb, metal, 0.28, 0, 0, 0.17, 0.09, 0, 14)
  b.rod(0x2a3036, trim, 0.33, 0, 0, 0.075, 0.02, 0, 10)
  return b.geometry()
}

export const builders = {
  city: cityCar,
  estate: estateCar,
  van: deliveryVan,
  bus: skiBus,
  wheel: wheelGeometry,
}

// Daylight comes from the scene. Everything a lamp or a bore adds is
// computed here from two per-instance vectors:
//   tint    red, green, blue, metres along the road (+1000 for Sestriere)
//   signal  headlamps, brakes, tunnel cover, indicators
function coachwork(map) {
  const material = new T.MeshStandardNodeMaterial()
  const coat = attribute('coat', 'vec4'),
    tint = attribute('tint', 'vec4'),
    signal = attribute('signal', 'vec4')
  const finish = coat.w.round()
  const is = (k) => finish.sub(k).abs().lessThan(0.5)
  const cover = signal.z
  const dark = darkness.max(cover)
  const homeward = tint.w.greaterThan(500)
  const station = homeward.select(tint.w.sub(1000), tint.w)
  let body = is(paint).select(coat.rgb.mul(tint.rgb), coat.rgb)
  let cabin = vec3(0),
    sign = vec3(0)
  if (map) {
    const side = texture(map, uv())
    body = is(livery).select(side.rgb, body)
    cabin = side.rgb
    sign = texture(map, homeward.select(uv().sub(vec2(0, 84 / art.height)), uv())).rgb
  } else body = is(livery).select(vec3(0.012, 0.05, 0.16), body)
  // Road spray settles on the sills and stays off the glass.
  const salt = positionGeometry.y.smoothstep(0.2, 0.85).oneMinus().mul(0.32)
  const dirty = is(paint).or(is(livery)).select(salt, 0)
  body = body.mul(dirty.oneMinus()).add(vec3(0.31, 0.32, 0.33).mul(dirty))
  const pane = is(glass).or(is(saloon))
  const albedo = is(saloon).select(
    cabin.mul(0.16).add(vec3(0.008, 0.013, 0.02)),
    is(display).select(vec3(0.01), body),
  )
  // Snow below, sky above. There is no environment map to reflect.
  const view = positionWorld.sub(cameraPosition).normalize()
  const n = normalWorld
  const bounce = view.reflect(n)
  const facing = view.dot(n).abs().clamp().oneMinus().pow(5).mul(0.95).add(0.05)
  // A ridge line between them gives flat panes something to mirror.
  const bearingOf = bounce.x.mul(7).sin().mul(0.05).add(bounce.z.mul(13).sin().mul(0.035)).add(0.13)
  const overhead = mix3(vec3(0.66, 0.78, 0.95), vec3(0.13, 0.31, 0.68), bounce.y.smoothstep(0.1, 0.75))
  const ridge = bounce.y.sub(bearingOf).smoothstep(-0.012, 0.012)
  const land = mix3(vec3(0.62, 0.68, 0.78), vec3(0.1, 0.14, 0.2), bounce.y.smoothstep(-0.12, 0.03))
  const sky = mix3(land, overhead, ridge)
  const polish = pane.select(1.5, is(paint).or(is(livery)).select(0.85, is(metal).select(1.1, 0)))
  const reflection = sky
    .mul(facing)
    .mul(polish)
    .mul(darkness.oneMinus().mul(0.94).add(0.06))
    .mul(cover.oneMinus())
  material.colorNode = albedo.mul(cover.mul(-0.78).add(1)).mul(is(head).select(0.6, 1))
  material.roughnessNode = pane.select(
    0.12,
    is(metal).select(0.34, is(paint).or(is(livery)).select(0.36, 0.78)),
  )
  material.metalnessNode = is(metal).select(0.35, 0)
  relief(material, faceUV().div(0.74), grainTile.metal, pane.select(0, is(paint).select(0.32, 0.72)))
  // Pools from the lamps in the vault slide along the roof every 14 m.
  const lamp = station
    .add(homeward.select(positionGeometry.z.negate(), positionGeometry.z))
    .mul(Math.PI / 7)
    .cos()
    .mul(0.5)
    .add(0.5)
  const above = n.y.mul(0.5).add(0.5)
  const vault = albedo
    .mul(vec3(1, 0.84, 0.62))
    .mul(lamp.mul(lamp).mul(0.22).mul(above).add(0.05))
    .add(vec3(1, 0.8, 0.52).mul(lamp.pow(6)).mul(above.pow(6)).mul(polish).mul(0.1))
    .mul(cover)
  const headlight = vec3(1, 0.95, 0.86).mul(signal.x).mul(dark.mul(2.9).add(0.55))
  const rear = vec3(1, 0.035, 0.018).mul(dark.mul(0.75).mul(signal.x.min(1)).add(signal.y.mul(2.6)).add(0.02))
  const turn = vec3(1, 0.42, 0.03).mul(signal.w.mul(2.4))
  const glow = is(head)
    .select(headlight, is(tail).select(rear, is(amber).select(turn, vec3(0))))
    .add(is(display).select(sign.mul(1.25), vec3(0)))
    .add(is(saloon).select(cabin.mul(dark.mul(0.8).add(0.035)), vec3(0)))
  material.emissiveNode = reflection.add(vault).add(glow)
  return material
}

// Dark contact under the body and tyres, kept without shadow maps.
function contactMap() {
  const w = 48,
    h = 96
  const pixels = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const u = Math.abs((((i % w) + 0.5) / w) * 2 - 1),
      v = Math.abs(((Math.floor(i / w) + 0.5) / h) * 2 - 1)
    const a = Math.exp(-((u / 0.74) ** 6 + (v / 0.83) ** 8)) * 0.78
    pixels[i * 4 + 3] = Math.round(a * 255)
  }
  const map = new T.DataTexture(pixels, w, h)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

const beamGrid = { rows: 9, cols: 5, patches: 5, reach: 30 }
// Each light patch is draped over the road and multiplies what is there, as
// the player's own headlamps do, so it never needs a scene light.
function roadBeams(scene) {
  const { rows, cols, patches } = beamGrid
  const positions = new Float32Array(rows * cols * patches * 3),
    coords = new Float32Array(rows * cols * patches * 3)
  const index = []
  for (let k = 0; k < patches; k++)
    for (let i = 0; i + 1 < rows; i++)
      for (let j = 0; j + 1 < cols; j++) {
        const a = (k * rows + i) * cols + j
        index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols)
      }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('beam', new T.BufferAttribute(coords, 3).setUsage(T.DynamicDrawUsage))
  const material = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.DstColorFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  })
  const beam = attribute('beam', 'vec3')
  const lobe = (lamp) => {
    const angle = beam.x.sub(lamp).div(beam.y.add(1.1)).div(0.25)
    return angle.mul(angle).negate().exp()
  }
  const far = beam.y.smoothstep(5, beamGrid.reach).oneMinus()
  material.colorNode = vec3(1, 0.86, 0.64)
    .mul(lobe(-0.6).add(lobe(0.6)))
    .mul(beam.y.smoothstep(0.1, 3.5).mul(far).mul(far))
    .mul(beam.z.mul(4.6))
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Traffic beams'
  mesh.frustumCulled = mesh.castShadow = mesh.receiveShadow = mesh.visible = false
  scene.add(mesh)
  return {
    mesh,
    drape(entries, asphalt) {
      mesh.visible = entries.length > 0
      if (!mesh.visible) return
      let k = 0
      for (let n = 0; n < patches; n++) {
        const e = entries[n]
        for (let i = 0; i < rows; i++)
          for (let j = 0; j < cols; j++, k += 3) {
            if (!e) {
              positions.fill(0, k, k + 3)
              coords.fill(0, k, k + 3)
              continue
            }
            const along = beamGrid.reach * (i / (rows - 1)) ** 1.4
            const across = (j / (cols - 1) - 0.5) * (2.3 + 1.05 * along)
            const { p, yaw, steer } = e.pose
            const [x, z] = point(
              point(p, yaw + steer * 0.25, e.kind.front + along),
              yaw + Math.PI / 2,
              across,
            )
            positions[k] = x
            positions[k + 1] = asphalt(x, z) + 0.045 + 0.003 * along
            positions[k + 2] = z
            coords[k] = across
            coords[k + 1] = along
            coords[k + 2] = e.glow
          }
      }
      geometry.attributes.position.needsUpdate = geometry.attributes.beam.needsUpdate = true
    },
  }
}

// Asphalt for the two turning circles, tapering out of the mapped road.
function turningCircles(road, [head, tail]) {
  const p = [],
    index = [],
    edge = []
  for (const [end, dir] of [
    [head, -1],
    [tail, 1],
  ]) {
    const centre = at(road, end)
    const yaw = bearing(at(road, end - dir * 24), centre)
    const rim = []
    const taper = 10
    // Reach past the square end of the mapped road and cover it with snow.
    const nose = dir < 0 ? end + 2.4 : 7.4
    for (let i = 0; i <= taper; i++) {
      const t = i / taper
      rim.push([-mix(4.5, 7.4, t * t * (3 - 2 * t)), -17 * (1 - t)])
    }
    for (let i = 1; i < 20; i++)
      rim.push([-7.4 * Math.cos((i * Math.PI) / 20), nose * Math.sin((i * Math.PI) / 20)])
    for (let i = taper; i >= 0; i--) rim.push([-rim[i][0], rim[i][1]])
    // Rings towards the middle keep the surface on the graded ground.
    const layers = [1, 0.86, 0.6, 0.3, 0]
    const base = p.length / 3
    for (const k of layers)
      for (const [u, v] of rim) {
        const [x, z] = point(point(centre, yaw, v < 0 ? v : v * k), yaw + Math.PI / 2, u * k)
        p.push(x, road.asphalt(x, z) + 0.012, z)
        // The road's own cross-section, stretched to the wider surface.
        edge.push(4.5 * k)
      }
    const n = rim.length
    for (let l = 0; l + 1 < layers.length; l++)
      for (let i = 0; i + 1 < n; i++) {
        const a = base + l * n + i
        index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n)
      }
  }
  const g = new T.BufferGeometry()
  g.setIndex(index)
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('edge', new T.Float32BufferAttribute(edge, 1))
  g.computeVertexNormals()
  return g
}
const closeRange = 130

export function trafficFleet(
  scene,
  road,
  centres,
  { capacity = 112, near: nearLimit = 14, grain = null } = {},
) {
  const root = new T.Group()
  root.name = 'Road traffic'
  scene.add(root)
  const map = typeof document === 'undefined' ? null : liveryCanvas()
  const material = coachwork(map)
  const groups = {}
  const place = new T.Object3D(),
    hubs = new T.Object3D(),
    wheelMatrix = new T.Matrix4(),
    tint = new T.Color()
  const meshes = []
  function layer(name, geometry, mat, count, shadows) {
    const g = geometry
    for (const key of ['tint', 'signal'])
      g.setAttribute(
        key,
        new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage),
      )
    const mesh = new T.InstancedMesh(g, mat, count)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.name = name
    mesh.count = 0
    mesh.visible = mesh.frustumCulled = false
    mesh.castShadow = shadows
    mesh.receiveShadow = shadows
    root.add(mesh)
    meshes.push(mesh)
    return mesh
  }
  for (const type of Object.keys(kinds)) {
    groups[type] = {
      near: layer(type, builders[type](true), material, nearLimit, true),
      far: layer(type + ' distant', builders[type](false), material, capacity, false),
    }
  }
  const wheels = {
    near: layer('Traffic wheels', wheelGeometry(true), material, nearLimit * 4, true),
    far: layer('Traffic wheels distant', wheelGeometry(false), material, capacity * 4, false),
  }
  const ground = new T.MeshBasicNodeMaterial({
    map: contactMap(),
    transparent: true,
    depthWrite: false,
    fog: false,
  })
  const contact = layer(
    'Traffic contact',
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    ground,
    capacity,
    false,
  )
  // Lamps seen head-on at a distance, or through the haze of a tunnel.
  const flare = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: T.AdditiveBlending,
  })
  const spot = (x) => uv().sub(vec2(x, 0.5)).mul(vec2(3.2, 1)).length().mul(2)
  const halo = (x) => spot(x).smoothstep(0, 1).oneMinus().pow(4)
  const power = attribute('signal', 'vec4')
  flare.colorNode = attribute('tint', 'vec4')
    .rgb.mul(halo(0.18).add(halo(0.82)))
    .mul(power.x)
  const halos = layer('Traffic halos', new T.PlaneGeometry(1, 1), flare, capacity * 2, false)
  const beams = roadBeams(root)
  const apron = new T.MeshLambertNodeMaterial({ side: T.FrontSide })
  const stripe = attribute('edge', 'float')
  const slush = grain ? texture(grain, positionWorld.xz.div(35)) : vec3(0.5)
  const gravel = grain ? texture(grain, positionWorld.xz.div(4.5)).g : 0.5
  const grooves = stripe.sub(2.9).abs().sub(0.73).abs().smoothstep(0.02, 0.45)
  const shoulder = stripe.add(slush.g.mul(0.73)).smoothstep(3.71, 4.86)
  apron.colorNode = vec3(0.096, 0.109, 0.134)
    .mul(slush.r.add(0.51))
    .mul(grooves.mul(0.52).add(0.48).add(vec3(0.58).mul(gravel)))
    .add(shoulder.mul(0.77))
  asphalt(apron, shoulder)
  const circles = new T.Mesh(turningCircles(road, centres), apron)
  circles.name = 'Turning circles'
  circles.receiveShadow = true
  root.add(circles)
  circles.updateMatrixWorld(true)
  circles.matrixAutoUpdate = false

  let lit = [],
    drawn = []
  function write(mesh, i, matrix, colour, station, s0, s1, s2, s3) {
    mesh.setMatrixAt(i, matrix)
    mesh.geometry.attributes.tint.setXYZW(i, colour.r, colour.g, colour.b, station)
    mesh.geometry.attributes.signal.setXYZW(i, s0, s1, s2, s3)
  }
  return {
    root,
    groups,
    wheels,
    begin() {
      for (let i = 0; i < meshes.length; i++) meshes[i].count = 0
      lit.length = 0
    },
    put(e, time) {
      const { kind, pose, type } = e
      const { near, far } = groups[type]
      const close = e.d < closeRange && near.count < nearLimit && wheels.near.count <= (nearLimit - 1) * 4
      const mesh = close ? near : far
      // Weight moves forward under braking and out of each bend.
      const dive = 0.012 * e.braking * clamp(e.v / 8)
      const lean = clamp(pose.steer * e.v * e.v * 0.0022, -0.022, 0.022)
      place.position.set(pose.p[0], pose.y, pose.p[1])
      place.rotation.set(pose.pitch + dive, pose.yaw, pose.roll + lean, 'YXZ')
      place.scale.setScalar(1)
      place.updateMatrix()
      const haze = 1 - clamp((e.d - 700) / 200)
      const flash = e.flash > 0 && Math.sin(time * 19) > 0 ? 1.5 : 0
      const blink = e.blink && (time * 1.5) % 1 < 0.5 ? 1 : 0
      const s0 = (1 + flash) * haze,
        s1 = e.braking * haze,
        s2 = pose.cover,
        s3 = blink
      // Metres along the 14 m lamp spacing. Homeward traffic adds 1000.
      const station = (pose.s % 14) + (pose.side < 0 ? 1000 : 0)
      tint.setHex(e.tint)
      write(mesh, mesh.count++, place.matrix, tint, station, s0, s1, s2, s3)
      const set = close ? wheels.near : wheels.far
      const roll = (e.q / kind.radius) % (2 * Math.PI)
      const sy = Math.sin(pose.yaw),
        cy = Math.cos(pose.yaw)
      const px = pose.p[0],
        pz = pose.p[1]
      const halfWb = kind.wheelbase * 0.5
      const hx = sy * halfWb,
        hz = cy * halfWb
      const tx = cy * kind.track,
        tz = -sy * kind.track
      for (let i = 0; i < 4; i++) {
        const left = i % 2 === 0 ? 1 : -1,
          front = i < 2
        const x = px + (front ? hx : -hx) + (left > 0 ? tx : -tx)
        const z = pz + (front ? hz : -hz) + (left > 0 ? tz : -tz)
        hubs.position.set(x, pose.ground[i] + kind.radius + 0.004, z)
        const steer = front ? pose.steer : 0
        hubs.rotation.set(0, pose.yaw + steer + (left > 0 ? 0 : Math.PI), 0, 'YXZ')
        hubs.scale.setScalar(kind.radius)
        hubs.updateMatrix()
        wheelMatrix.makeRotationX(left * roll)
        hubs.matrix.multiply(wheelMatrix)
        write(set, set.count++, hubs.matrix, tint, station, s0, s1, s2, s3)
      }
      if (e.d < 260) {
        place.translateY(0.026)
        place.translateZ((kind.front - kind.rear) / 2)
        place.scale.set(kind.half * 2 + 0.7, 1, kind.front + kind.rear + 0.7)
        place.updateMatrix()
        write(contact, contact.count++, place.matrix, tint, 0, s0, s1, s2, s3)
      }
      const dark = Math.max(darkness.value, pose.cover)
      e.glow = dark * haze
      // Spread the glare with distance, as a lens does with a bright point.
      const headStrength = dark * haze * (0.75 + flash)
      const tailStrength = haze * (0.2 * dark + 0.5 * e.braking * (0.3 + 0.7 * dark))
      if (headStrength >= 0.03 || tailStrength >= 0.03) {
        const bodyMat = matrixOf(mesh)
        const size = 0.85 + clamp(e.d / 160, 0, 2.2)
        const sx = kind.half * 1.36 + size * 0.75
        if (headStrength >= 0.03) {
          hubs.position.set(0, type === 'bus' || type === 'van' ? 0.8 : 0.69, kind.front + 0.07).applyMatrix4(bodyMat)
          hubs.rotation.set(0, pose.yaw, 0, 'YXZ')
          hubs.scale.set(sx, size, 1)
          hubs.updateMatrix()
          write(halos, halos.count++, hubs.matrix, tint.setHex(0xfff0cf), 0, headStrength, 0, 0, 0)
        }
        if (tailStrength >= 0.03) {
          hubs.position.set(0, type === 'bus' ? 0.88 : 0.84, -kind.rear - 0.1).applyMatrix4(bodyMat)
          hubs.rotation.set(0, pose.yaw + Math.PI, 0, 'YXZ')
          hubs.scale.set(sx, size, 1)
          hubs.updateMatrix()
          write(halos, halos.count++, hubs.matrix, tint.setHex(0xff1a0c), 0, tailStrength, 0, 0, 0)
        }
      }
      if (e.glow > 0.02 && e.d < 170) lit.push(e)
    },
    finish() {
      drawn.length = 0
      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i]
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        drawn.push(mesh)
        const n = mesh.count
        mesh.instanceMatrix.clearUpdateRanges()
        mesh.instanceMatrix.addUpdateRange(0, n * 16)
        mesh.instanceMatrix.needsUpdate = true
        const attrs = mesh.geometry.attributes
        attrs.tint.clearUpdateRanges()
        attrs.tint.addUpdateRange(0, n * 4)
        attrs.tint.needsUpdate = true
        attrs.signal.clearUpdateRanges()
        attrs.signal.addUpdateRange(0, n * 4)
        attrs.signal.needsUpdate = true
      }
      lit.sort((a, b) => a.d - b.d)
      beams.drape(lit.slice(0, beamGrid.patches), road.asphalt)
    },
    draws() {
      const triangles = (m) =>
        ((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * m.count
      return {
        calls: drawn.length + (beams.mesh.visible ? 1 : 0) + 1,
        triangles: drawn.reduce((sum, m) => sum + triangles(m), 0),
        close: Object.values(groups).reduce((sum, g) => sum + g.near.count, 0),
        distant: Object.values(groups).reduce((sum, g) => sum + g.far.count, 0),
      }
    },
    dispose() {
      root.removeFromParent()
      for (const mesh of [...meshes, beams.mesh, circles]) {
        mesh.geometry.dispose()
        mesh.dispose?.()
      }
      for (const m of [material, ground, flare, apron, beams.mesh.material]) m.dispose()
      ground.map?.dispose()
      map?.dispose()
    },
  }
  function matrixOf(mesh) {
    mesh.getMatrixAt(mesh.count - 1, wheelMatrix)
    return wheelMatrix
  }
}
