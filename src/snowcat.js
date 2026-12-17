import { equipment } from './surface-detail.js'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, V, clamp, group, mesh, random } from './geometry.js'

// A tracked piste groomer at physical scale, in metres. The origin sits on
// the snow, midway between the two tracks. Local +z is forward, +x is the
// machine's left and +y is up, so `rotation.y` takes a bearing directly.
// The livery and the layout are original. Every dimension below is the
// single source for the model, the contact boxes and the planner.
export const cat = {
  gauge: 1.18, // centre of each track from the machine axis
  belt: 0.92, // belt width
  half: 1.5, // distance between sprocket and idler centres / 2
  wheel: 0.54, // sprocket and idler radius
  length: 6.3, // hull plus tracks, without implements
  width: 3.3, // over both tracks
  height: 3.28, // to the roof, without the beacon
  hinge: { x: 0.95, y: 1.02, z: 2.4 }, // blade arm pivots
  arm: 1.95,
  blade: { width: 5.2, height: 0.98 },
  tiller: { width: 4.9, hingeY: 1.18, hingeZ: -2.45, arm: 1.55, pan: 0.62 },
  clearance: 0.6, // implement height above the snow when raised
}
const perimeter = 4 * cat.half + 2 * Math.PI * cat.wheel
const cleats = 32

// Original livery.
const paint = 0x138091,
  white = 0xeef3f5,
  orange = 0xff6a13,
  graphite = 0x363c42,
  rubber = 0x1f2225,
  steel = 0xaab3ba
const tau = Math.PI * 2

const soft = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 2, r)
const mat = ({ roughness, metalness, side = T.FrontSide, ...options }) =>
  equipment('metal', roughness, metalness, roughness > 0.65 ? 0.83 : 0.57, { side, ...options })
// Shared once. Every rig reuses these.
const materials = {
  paint: mat({ roughness: 0.42, metalness: 0.06 }),
  trim: mat({ roughness: 0.8, metalness: 0.05 }),
  steel: mat({ roughness: 0.42, metalness: 0.35 }),
  rubber: mat({ roughness: 0.96, metalness: 0 }),
  glass: new T.MeshStandardMaterial({
    color: 0x5c8da1,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: T.DoubleSide,
  }),
  plate: mat({ roughness: 0.5, metalness: 0.35, side: T.DoubleSide }),
}

// Mirror image of a batch recipe: the machine is symmetric left and right.
const sides = [1, -1]

function hull() {
  const paintJob = new Batch(),
    trim = new Batch(),
    metal = new Batch(),
    black = new Batch()
  // Lower chassis, tunnel between the tracks, track covers and deck.
  paintJob.add(soft(2.55, 0.62, 4.7, 0.1), paint, 0, 1.2, 0.05)
  paintJob.add(soft(3.0, 0.56, 4.25, 0.1), paint, 0, 1.78, 0.05)
  for (const s of sides) {
    paintJob.add(soft(1.08, 0.13, 3.9, 0.05), paint, s * cat.gauge, 1.28, 0.05)
    // Livery stripe along the deck and a hi-vis edge on the fender.
    trim.box(white, s * 1.505, 1.82, 0.05, 0.02, 0.15, 4.0)
    trim.box(orange, s * 1.51, 1.62, 0.05, 0.02, 0.07, 4.0)
    // Step plates and grab rails to the cab.
    trim.box(graphite, s * 1.42, 1.34, 0.56, 0.4, 0.04, 0.62)
    trim.box(graphite, s * 1.42, 1.62, 0.56, 0.4, 0.04, 0.62)
    metal.line(steel, s * 1.58, 1.9, 1.02, s * 1.58, 2.78, 1.02, 0.03)
    metal.line(steel, s * 1.58, 2.78, 1.02, s * 1.58, 2.78, 0.2, 0.03)
    // Fuel and battery lockers on the deck flanks.
    paintJob.add(soft(0.34, 0.5, 1.2, 0.04), paint, s * 1.5, 1.75, -1.15)
    // Tow lugs and hydraulic hoses at the nose.
    metal.line(steel, s * 0.5, 1.0, 2.5, s * 0.92, 1.0, 2.9, 0.045)
  }
  // Engine hood with a sloped back and louvres, the cab sits ahead of it.
  paintJob.add(soft(2.6, 0.9, 1.9, 0.14), paint, 0, 2.5, -1.2)
  paintJob.add(soft(2.1, 0.12, 1.2, 0.05), white, 0, 3.0, -1.18)
  black.box(graphite, 0, 2.48, -2.17, 2.1, 0.55, 0.05)
  for (let i = 0; i < 6; i++) {
    black.box(rubber, 0, 2.28 + i * 0.09, -2.2, 2.0, 0.035, 0.05)
    for (const s of sides) black.box(rubber, s * 1.31, 2.3 + i * 0.1, -1.2, 0.04, 0.045, 1.2)
  }
  // Exhaust stack, intake and rain cap.
  metal.line(steel, 0.92, 2.9, -0.4, 0.92, 3.62, -0.4, 0.075)
  metal.ball(graphite, 0.92, 3.66, -0.4, 0.1, 0.05, 0.1)
  metal.line(steel, -0.92, 2.9, -0.4, -0.92, 3.18, -0.4, 0.11)
  // Cab: pillars, white roof, sun visor, floor and operator controls.
  const pillars = [
    [1.08, 2.0],
    [-1.08, 2.0],
    [1.08, -0.15],
    [-1.08, -0.15],
  ]
  for (const [x, z] of pillars) paintJob.box(graphite, x, 2.5, z, 0.09, 1.28, 0.09)
  paintJob.add(soft(2.5, 0.13, 2.5, 0.06), white, 0, 3.17, 0.95)
  paintJob.add(soft(2.35, 0.06, 0.3, 0.02), graphite, 0, 3.02, 2.18, 0, 0, 0)
  paintJob.box(graphite, 0, 2.1, 0.92, 2.1, 0.07, 2.0)
  trim.box(graphite, 0.0, 2.34, 1.65, 1.6, 0.42, 0.34)
  trim.box(graphite, -0.62, 2.28, 0.9, 0.36, 0.3, 0.9)
  // Seat and the joystick console.
  trim.box(rubber, 0.28, 2.3, 0.55, 0.52, 0.14, 0.52)
  trim.box(rubber, 0.28, 2.65, 0.3, 0.5, 0.72, 0.1, -0.14)
  trim.box(graphite, 0.78, 2.34, 0.95, 0.24, 0.3, 0.6)
  metal.line(steel, 0.78, 2.5, 1.0, 0.78, 2.68, 0.98, 0.018)
  metal.ball(graphite, 0.78, 2.7, 0.98, 0.04, 0.04, 0.04)
  // Roof lamp bar, beacon base and aerials.
  metal.box(graphite, 0, 3.3, 1.86, 2.0, 0.07, 0.09)
  metal.box(graphite, 0, 3.3, -0.1, 0.36, 0.04, 0.36)
  metal.line(graphite, 0.78, 3.23, 0.2, 0.78, 3.82, 0.05, 0.015)
  // Mirrors on stalks, front bumper, hinge brackets and rear hitch frame.
  for (const s of sides) {
    metal.line(graphite, s * 1.12, 2.5, 1.95, s * 1.5, 2.72, 2.08, 0.025)
    black.box(graphite, s * 1.52, 2.72, 2.1, 0.07, 0.34, 0.2)
    paintJob.box(graphite, s * cat.hinge.x, cat.hinge.y, 2.3, 0.3, 0.42, 0.34)
    paintJob.box(graphite, s * 0.94, cat.tiller.hingeY, -2.35, 0.28, 0.4, 0.3)
  }
  paintJob.add(soft(2.7, 0.5, 0.36, 0.06), graphite, 0, 1.08, 2.46)
  paintJob.add(soft(2.5, 0.46, 0.34, 0.06), graphite, 0, 1.28, -2.36)
  paintJob.add(soft(2.2, 0.08, 0.5, 0.03), paint, 0, 1.52, 2.5)
  return { paintJob, trim, metal, black }
}

// Windows leave the pillars clear. The doors stay shut.
function glass() {
  const g = new Batch()
  const pane = (x, y, z, w, h, d) => g.box(0x9ac8da, x, y, z, w, h, d)
  pane(0, 2.6, 2.02, 2.06, 1.04, 0.025)
  for (const s of sides) pane(s * 1.09, 2.6, 0.9, 0.025, 1.04, 2.0)
  pane(0, 2.6, -0.17, 2.06, 1.04, 0.025)
  return g.geom()
}

// Lenses are separate from the paint so their level can follow the night.
function lenses() {
  const head = new Batch(),
    tail = new Batch(),
    work = new Batch()
  for (const x of [-0.78, -0.26, 0.26, 0.78]) head.box(0xffffff, x, 3.3, 1.94, 0.3, 0.17, 0.07)
  for (const s of sides) {
    head.box(0xffffff, s * 1.06, 1.38, 2.665, 0.34, 0.2, 0.06)
    // Lights on the cab corners light the sides of the pass.
    head.box(0xffffff, s * 1.16, 3.1, 1.2, 0.07, 0.15, 0.3)
    tail.box(0xff2a1c, s * 1.12, 1.55, -2.54, 0.3, 0.16, 0.06)
    // Two rear floodlights over the tiller.
    work.box(0xfff1cc, s * 0.72, 3.07, -2.12, 0.34, 0.17, 0.07)
  }
  head.box(0xffffff, 0, 3.12, -0.02, 0.5, 0.12, 0.05)
  return [head.geom(), tail.geom(), work.geom()]
}

function belt() {
  // A thin rubber loop around the stadium, with an inner face and sides.
  const r = cat.wheel,
    h = cat.half,
    N = 72,
    w = cat.belt / 2
  const pts = []
  const at = (u) => {
    u = ((u % perimeter) + perimeter) % perimeter
    if (u < 2 * h) return [0.02, h - u, 0, -1]
    u -= 2 * h
    const arc = Math.PI * r
    if (u < arc) {
      const a = u / r
      return [r - r * Math.cos(a) + 0.02 * Math.cos(a), -h - r * Math.sin(a), a, 0]
    }
    u -= arc
    if (u < 2 * h) return [2 * r - 0.02, -h + u, Math.PI, 1]
    u -= 2 * h
    const a = u / r
    return [r + r * Math.cos(a), h + r * Math.sin(a), Math.PI + a, 0]
  }
  for (let i = 0; i <= N; i++) pts.push(at((i / N) * perimeter))
  const pos = [],
    norm = [],
    col = []
  const quad = (a, b, c, d, n, k) => {
    for (const q of [a, b, c, a, c, d]) {
      pos.push(...q)
      norm.push(...n)
      col.push(k, k, k)
    }
  }
  for (let i = 0; i < N; i++) {
    const [y0, z0] = pts[i],
      [y1, z1] = pts[i + 1]
    const t = Math.hypot(y1 - y0, z1 - z0) || 1
    // Outward normal of the loop, flipped so the quads face away from it.
    const ny = (z1 - z0) / t,
      nz = -(y1 - y0) / t
    const th = 0.035
    quad([-w, y0, z0], [w, y0, z0], [w, y1, z1], [-w, y1, z1], [0, ny, nz], 0.55)
    quad(
      [w, y0 + ny * th, z0 + nz * th],
      [-w, y0 + ny * th, z0 + nz * th],
      [-w, y1 + ny * th, z1 + nz * th],
      [w, y1 + ny * th, z1 + nz * th],
      [0, -ny, -nz],
      0.28,
    )
    quad(
      [-w, y0, z0],
      [-w, y1, z1],
      [-w, y1 + ny * th, z1 + nz * th],
      [-w, y0 + ny * th, z0 + nz * th],
      [-1, 0, 0],
      0.4,
    )
    quad(
      [w, y0, z0],
      [w, y0 + ny * th, z0 + nz * th],
      [w, y1 + ny * th, z1 + nz * th],
      [w, y1, z1],
      [1, 0, 0],
      0.4,
    )
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  return g
}

// Fixed parts of one track: side frame, bogie axles and covers.
function frame(s) {
  const f = new Batch(),
    m = new Batch()
  const x = s * (cat.belt / 2 + 0.03)
  f.add(soft(0.06, 0.62, 3.2, 0.02), graphite, x, 0.58, 0)
  f.add(soft(0.06, 0.28, 0.9, 0.02), graphite, x, 0.78, 1.9)
  m.line(steel, s * 0.28, 0.36, 1.5, s * 0.28, 0.36, -1.5, 0.045)
  m.line(steel, 0, 0.6, 0.8, 0, 0.6, -0.8, 0.05)
  // Mud-guard over the top run and a bright wear strip along the belt edge.
  f.add(soft(cat.belt + 0.14, 0.05, 3.0, 0.015), paint, 0, 1.14, 0)
  return { f, m }
}

function wheel(r, spokes, bolt) {
  const b = new Batch()
  const w = 0.18
  b.line(steel, -w / 2, 0, 0, w / 2, 0, 0, r, r, 20)
  b.line(graphite, -w / 2 - 0.012, 0, 0, w / 2 + 0.012, 0, 0, r * 0.52, r * 0.52, 16)
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * tau
    b.box(rubber, 0, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, w + 0.04, bolt, bolt, a)
  }
  return b.geom()
}

// Blade profile: lower lip forward, top rolled back. Both faces are drawn.
function moldboard(width, height) {
  const rows = 9,
    cols = 2
  const pos = [],
    idx = [],
    col = []
  for (let j = 0; j <= rows; j++) {
    const t = j / rows
    const z = ((0.34 * (1 - Math.cos(t * 1.25))) / (1 - Math.cos(1.25))) * -1 + 0.02
    for (let i = 0; i <= cols; i++) {
      pos.push((i / cols - 0.5) * width, t * height, z)
      const edge = Math.abs(i / cols - 0.5) * 2
      const k = j === 0 ? 0.85 : 1 - 0.08 * edge
      col.push(k, k, k)
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i
      idx.push(a, a + 1, a + cols + 2, a, a + cols + 2, a + cols + 1)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function implementBlade() {
  const p = new Batch(),
    m = new Batch()
  const { width, height } = cat.blade
  // The orange plate is a separate mesh. Ribs and the cutting edge ride on it.
  m.box(steel, 0, 0.04, 0.03, width - 0.04, 0.09, 0.1)
  for (let i = -2; i <= 2; i++)
    p.box(graphite, i * (width / 5), height * 0.5, -0.27, 0.1, height * 0.82, 0.08, 0.36)
  p.box(graphite, 0, height, -0.34, width - 0.05, 0.1, 0.12)
  p.box(graphite, 0, height * 0.52, -0.32, width - 0.1, 0.07, 0.08)
  // Side wings angled forward with reflective ends.
  for (const s of sides) {
    p.box(orange, s * (width / 2 + 0.2), height * 0.42, 0.14, 0.09, height * 0.84, 0.62, 0, s * -0.55)
    m.box(steel, s * (width / 2 + 0.22), 0.04, 0.18, 0.12, 0.09, 0.66, 0, s * -0.55)
    p.box(white, s * (width / 2 + 0.31), height * 0.72, 0.38, 0.03, 0.12, 0.14, 0, s * -0.55)
  }
  // Rear hinge sockets in front of the arms.
  p.box(graphite, 0, height * 0.42, -0.4, 0.5, 0.36, 0.22)
  return { p, m }
}

function implementTiller() {
  const t = new Batch(),
    p = new Batch(),
    d = new Batch()
  const w = cat.tiller.width
  // Rotor: a core with helical tines, spun about the x axis.
  d.line(steel, -w / 2, 0, 0, w / 2, 0, 0, 0.14)
  const rows = 14
  for (let i = 0; i < rows; i++) {
    const x = (i / (rows - 1) - 0.5) * (w - 0.16)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * tau + i * 0.9
      t.box(steel, x, Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.2, 0.2, 0.05, a)
    }
  }
  // Hood and arms. The hood runs above the rotor, the pan trails behind it.
  p.box(orange, 0, 0.3, -0.04, w, 0.05, 0.62, 0.0)
  p.box(orange, 0, 0.12, -0.35, w, 0.34, 0.05, -0.2)
  for (const s of sides) p.box(graphite, s * (w / 2 + 0.03), 0.07, -0.03, 0.06, 0.62, 0.76)
  // Pan: a ribbed, hinged comb that draws the corduroy lines.
  p.box(orange, 0, -0.03, -0.9, w - 0.1, 0.045, 0.88, -0.04)
  const teeth = 28
  for (let i = 0; i < teeth; i++) {
    const x = (i / (teeth - 1) - 0.5) * (w - 0.3)
    d.box(steel, x, -0.075, -0.95, 0.045, 0.1, 0.8)
  }
  p.box(graphite, 0, 0.02, -1.36, w - 0.1, 0.1, 0.07)
  return { t, p, d }
}

function arms(length) {
  const b = new Batch()
  for (const s of sides) {
    b.add(soft(0.18, 0.22, length, 0.03), graphite, s * cat.hinge.x, 0, length / 2)
    b.line(steel, s * (cat.hinge.x - 0.3), 0.35, 0.18, s * (cat.hinge.x - 0.05), -0.02, length - 0.4, 0.055)
  }
  return b.geom()
}

function operatorMesh() {
  const b = new Batch()
  b.add(soft(0.36, 0.5, 0.22, 0.05), 0x254158, 0.28, 2.68, 0.46)
  b.ball(0xd7a98a, 0.28, 3.0, 0.5, 0.11, 0.12, 0.11)
  b.ball(0xff7a1a, 0.28, 3.06, 0.49, 0.125, 0.07, 0.125)
  b.line(0x254158, 0.1, 2.74, 0.48, 0.52, 2.5, 0.88, 0.04)
  b.line(0x254158, 0.46, 2.74, 0.48, 0.74, 2.54, 0.97, 0.04)
  return b.geom()
}

// Soft pool of lamp light on the snow. It is a draped additive grid so it
// costs no real light in the shader, however many machines are working.
function pool(rows, cols) {
  const count = (rows + 1) * (cols + 1)
  const pos = new Float32Array(count * 3)
  const color = new Float32Array(count * 3)
  const index = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i
      index.push(a, a + 1, a + cols + 2, a, a + cols + 2, a + cols + 1)
    }
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1,
        v = j / rows
      const fall = clamp(1 - Math.hypot(u * 0.95, v * 1.0) ** 1.6)
      // Additive light: darkness is the fade, so no alpha channel is needed.
      color.set([fall * fall, fall * fall * 0.88, fall * fall * 0.62], (j * (cols + 1) + i) * 3)
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage))
  g.setAttribute('color', new T.BufferAttribute(color, 3))
  g.setIndex(index)
  g.userData = { rows, cols }
  return g
}

const poolMaterial = () =>
  new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  })

// Cache of shared geometry. Building it once keeps a second rig cheap.
let cached
function parts() {
  if (cached) return cached
  const h = hull(),
    blade = implementBlade(),
    tiller = implementTiller()
  const ring = belt()
  cached = {
    hull: Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v.geom()])),
    glass: glass(),
    lenses: lenses(),
    ring,
    frame: sides.map((s) => {
      const { f, m } = frame(s)
      return { f: f.geom(), m: m.geom() }
    }),
    sprocket: wheel(cat.wheel * 0.92, 10, 0.07),
    idler: wheel(cat.wheel * 0.92, 8, 0.06),
    bogie: wheel(0.23, 6, 0.05),
    arms: arms(cat.arm),
    plate: moldboard(cat.blade.width, cat.blade.height),
    blade: { p: blade.p.geom(), m: blade.m.geom() },
    tiller: { t: tiller.t.geom(), p: tiller.p.geom(), d: tiller.d.geom() },
    operator: operatorMesh(),
    cleat: (() => {
      const b = new Batch()
      b.box(0x2b2f34, 0, 0.034, 0, cat.belt + 0.04, 0.07, 0.15)
      b.box(0x636b74, 0, 0.074, 0, 0.1, 0.05, 0.12)
      return b.geom()
    })(),
    pool: [pool(8, 10), pool(5, 8)],
  }
  for (const g of Object.values(cached)) if (g?.isBufferGeometry) g.userData.shared = true
  for (const k of ['pool']) for (const g of cached[k]) g.userData.shared = false
  return cached
}

// Four quick exponentials. Smooths spring-like body motion only.
const ease = (dt, rate) => 1 - Math.exp(-rate * dt)

export function buildSnowcat() {
  const P = parts()
  const root = new T.Group()
  root.name = 'Snow groomer'
  const body = group(root, 0, 1.1, 0) // body pivots about the track axle height
  const inner = group(body, 0, -1.1, 0)
  const own = []
  const make = (geometry, material, owner, castShadow = true) => {
    const m = mesh(geometry, material, owner)
    m.castShadow = castShadow
    own.push(m)
    return m
  }
  make(P.hull.paintJob, materials.paint, inner)
  make(P.hull.trim, materials.trim, inner)
  make(P.hull.metal, materials.steel, inner)
  make(P.hull.black, materials.rubber, inner)
  const windows = make(P.glass, materials.glass, inner, false)
  windows.receiveShadow = false
  const operator = make(P.operator, materials.trim, inner)

  // Lamps use their own basic materials so brightness can exceed one.
  const lamp = (color) => new T.MeshBasicMaterial({ vertexColors: true, color, toneMapped: true })
  const headMat = lamp(0xffffff),
    tailMat = lamp(0xffffff),
    workMat = lamp(0xffffff)
  const lights = [
    make(P.lenses[0], headMat, inner, false),
    make(P.lenses[1], tailMat, inner, false),
    make(P.lenses[2], workMat, inner, false),
  ]
  // The roof beacon spins a mirror inside an amber dome.
  const beaconMat = lamp(0xffffff)
  const beacon = group(inner, 0.0, 3.4, -0.1)
  const dome = new T.Mesh(new T.CylinderGeometry(0.1, 0.12, 0.2, 14), beaconMat)
  dome.geometry.userData.shared = false
  const colours = new Float32Array(dome.geometry.attributes.position.count * 3).fill(1)
  dome.geometry.setAttribute('color', new T.BufferAttribute(colours, 3))
  beacon.add(dome)
  own.push(dome)

  // Tracks, each with a belt, moving cleats, sprocket, idler and bogies.
  const tracks = sides.map((s, k) => {
    const g = group(root, s * cat.gauge, 0, 0)
    g.name = s > 0 ? 'Left track' : 'Right track'
    make(P.ring, materials.rubber, g)
    make(P.frame[k].f, materials.trim, g)
    make(P.frame[k].m, materials.steel, g)
    const cleat = new T.InstancedMesh(P.cleat, materials.rubber, cleats)
    cleat.instanceMatrix.setUsage(T.DynamicDrawUsage)
    cleat.frustumCulled = false
    cleat.castShadow = false
    g.add(cleat)
    own.push(cleat)
    const wheels = []
    const spin = (geometry, y, z, r) => {
      const w = make(geometry, materials.steel, g)
      w.position.set(0, y, z)
      wheels.push({ w, r })
    }
    spin(P.sprocket, cat.wheel, -cat.half, cat.wheel * 0.92)
    spin(P.idler, cat.wheel, cat.half, cat.wheel * 0.92)
    for (const z of [-0.85, -0.28, 0.28, 0.85]) spin(P.bogie, 0.26, z, 0.23)
    return { g, cleat, wheels, s, phase: 0 }
  })

  // Blade on two push arms. `lift` pivots about the hinge axis.
  const hinge = group(inner, 0, cat.hinge.y, cat.hinge.z)
  make(P.arms, materials.paint, hinge)
  const bladeFrame = group(hinge, 0, 0, cat.arm)
  // The plate is orange. Its vertex colours only darken the edge.
  const plateTint = mat({
    color: orange,
    roughness: 0.44,
    metalness: 0.2,
    side: T.DoubleSide,
  })
  make(P.plate, plateTint, bladeFrame)
  make(P.blade.p, materials.paint, bladeFrame)
  make(P.blade.m, materials.steel, bladeFrame)

  // Tiller: rotor, hood and the trailing comb on a short pair of arms.
  const rear = group(inner, 0, cat.tiller.hingeY, cat.tiller.hingeZ)
  const tillerArms = new Batch()
  for (const s of sides)
    tillerArms.add(soft(0.16, 0.2, cat.tiller.arm, 0.03), graphite, s * 0.94, 0, -cat.tiller.arm / 2)
  const armGeometry = tillerArms.geom()
  armGeometry.userData.shared = false
  make(armGeometry, materials.paint, rear)
  const tillerFrame = group(rear, 0, 0, -cat.tiller.arm)
  const rotor = group(tillerFrame, 0, 0, -0.1)
  make(P.tiller.t, materials.steel, rotor)
  make(P.tiller.d, materials.steel, tillerFrame)
  make(P.tiller.p, materials.plate, tillerFrame)

  // Draped light pools, in world space. Added by the owner of the scene.
  const front = new T.Mesh(P.pool[0].clone(), poolMaterial())
  const back = new T.Mesh(P.pool[1].clone(), poolMaterial())
  for (const f of [front, back]) {
    f.frustumCulled = false
    f.renderOrder = 4
    f.geometry.userData.shared = false
    f.visible = false
  }

  const rng = random(41)
  // Snow thrown by the tiller: a small bounded ring of puffs in world space.
  const puffCount = 28
  const puffs = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ color: 0xe9f1fb, transparent: true, opacity: 0.5, depthWrite: false }),
    puffCount,
  )
  puffs.geometry.userData.shared = false
  puffs.instanceMatrix.setUsage(T.DynamicDrawUsage)
  puffs.frustumCulled = false
  puffs.castShadow = puffs.receiveShadow = false
  puffs.count = 0
  const spray = Array.from({ length: puffCount }, () => ({
    age: 9,
    life: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0,
  }))
  let puffCursor = 0

  const rig = {
    root,
    front,
    back,
    puffs,
    operator,
    tracks,
    parts: { body, inner, hinge, bladeFrame, rear, tillerFrame, rotor, beacon },
    lamp: { head: headMat, tail: tailMat, work: workMat, beacon: beaconMat },
    spray,
    sprayActive: false,
    dummy: new T.Object3D(),
    // Smoothed body angles and the current lift of each implement.
    smooth: { pitch: 0, roll: 0, blade: 0, tiller: 0, init: false },
    // Output of the last pose. Tests read this, the renderer ignores it.
    result: { blade: { gap: 0, lift: 0 }, tiller: { gap: 0, lift: 0 } },
    shadows: true,
    lit: false,
    scene: null,
    attach(scene) {
      scene.add(root, front, back, puffs)
      rig.scene = scene
    },
    detach() {
      root.removeFromParent()
      front.removeFromParent()
      back.removeFromParent()
      puffs.removeFromParent()
      rig.scene = null
    },
    // Shadows are the dearest part of a rig. Only near ones cast them.
    setShadows(on) {
      if (on === rig.shadows) return
      rig.shadows = on
      for (const m of own) if (m !== windows && !lights.includes(m)) m.castShadow = on && m !== dome
    },
    // Dispose of everything this rig allocated. Shared geometry stays.
    dispose() {
      rig.detach()
      for (const m of [...own, front, back, puffs])
        if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose()
      for (const m of [
        headMat,
        tailMat,
        workMat,
        beaconMat,
        plateTint,
        front.material,
        back.material,
        puffs.material,
      ])
        m.dispose()
    },
    spawn(x, y, z, yaw, speed, size = 0.2) {
      const s = spray[puffCursor]
      puffCursor = (puffCursor + 1) % puffCount
      const a = yaw + Math.PI + (rng() - 0.5) * 1.4
      s.age = 0
      s.life = 0.9 + rng() * 0.8
      s.x = x + (rng() - 0.5) * 3.8 * Math.cos(yaw)
      s.z = z - (rng() - 0.5) * 3.8 * Math.sin(yaw)
      s.y = y
      const burst = 0.8 + speed * 0.35 + rng() * 0.8
      s.vx = Math.sin(a) * burst
      s.vz = Math.cos(a) * burst
      s.vy = 0.5 + rng() * 0.9
      s.size = size * (0.6 + rng() * 1.1)
      puffs.count = puffCount
      rig.sprayActive = true
    },
  }
  return rig
}

// Reused scratch objects. A pose should not allocate.
const m4 = new T.Matrix4(),
  v1 = V(),
  q1 = new T.Quaternion(),
  q2 = new T.Quaternion(),
  e1 = new T.Euler(0, 0, 0, 'XZY')
const flat = V(0, 1, 0)

// Cleats around the belt loop, in the track's own frame.
function placeCleats(track, distance) {
  if (track.lastOdo === distance) return
  track.lastOdo = distance
  const r = cat.wheel,
    h = cat.half
  const spacing = perimeter / cleats
  const phase = ((distance % perimeter) + perimeter) % perimeter
  for (let i = 0; i < cleats; i++) {
    const u = (i * spacing + phase) % perimeter
    let y, z, a
    if (u < 2 * h) {
      y = 0
      z = h - u
      a = 0
    } else if (u < 2 * h + Math.PI * r) {
      const t = (u - 2 * h) / r
      y = r - r * Math.cos(t)
      z = -h - r * Math.sin(t)
      a = t
    } else if (u < 4 * h + Math.PI * r) {
      y = 2 * r
      z = -h + (u - 2 * h - Math.PI * r)
      a = Math.PI
    } else {
      const t = (u - 4 * h - Math.PI * r) / r
      y = r + r * Math.cos(t)
      z = h + r * Math.sin(t)
      a = Math.PI + t
    }
    // Cleats rotate about x so their outward face follows the loop.
    e1.set(a, 0, 0, 'XZY')
    q1.setFromEuler(e1)
    m4.compose(v1.set(0, y, z), q1, flat.set(1, 1, 1))
    track.cleat.setMatrixAt(i, m4)
  }
  track.cleat.instanceMatrix.clearUpdateRanges()
  track.cleat.instanceMatrix.addUpdateRange(0, cleats * 16)
  track.cleat.instanceMatrix.needsUpdate = true
}

// Place a machine on the snow and set every moving part. `ground(x, z)` is
// the height of the snow surface at the metre. `st` carries the moving
// state: x, z, yaw, the two track odometers in metres, the implements'
// working level (0 raised, 1 lowered), lamp level and the clock in seconds.
export function poseSnowcat(rig, st, ground, dt = 1 / 60) {
  const { root, tracks, parts: p, smooth } = rig
  const c = Math.cos(st.yaw),
    s = Math.sin(st.yaw)
  // Local (x left, z forward) to world.
  const wx = (lx, lz) => st.x + lx * c + lz * s
  const wz = (lx, lz) => st.z - lx * s + lz * c
  const g = (lx, lz) => ground(wx(lx, lz), wz(lx, lz))

  // Each belt sits on the snow under its own length. Its pitch follows the
  // end samples. A bump under the middle lifts the belt so it never buries.
  const reach = cat.half + cat.wheel * 0.55
  const rest = tracks.map((track) => {
    const lx = track.s * cat.gauge
    const hf = g(lx, reach),
      hr = g(lx, -reach),
      hm = g(lx, 0)
    return { base: Math.max((hf + hr) / 2, hm - 0.02) - 0.035, pitch: Math.atan2(hf - hr, 2 * reach) }
  })
  const centre = (rest[0].base + rest[1].base) / 2
  root.position.set(st.x, centre, st.z)
  root.rotation.set(0, st.yaw, 0)
  const pitch = (rest[0].pitch + rest[1].pitch) / 2
  const roll = Math.atan2(rest[0].base - rest[1].base, 2 * cat.gauge)
  const k = st.snap || !smooth.init ? 1 : ease(dt, 7)
  smooth.pitch += (pitch - smooth.pitch) * k
  smooth.roll += (roll - smooth.roll) * k
  // A tiny tremor from the engine while it runs, none when parked.
  const idle = st.engine ? Math.sin(st.clock * 41) * 0.0012 : 0
  p.body.rotation.set(-smooth.pitch + idle, 0, smooth.roll, 'XZY')
  tracks.forEach((track, i) => {
    track.g.position.y = rest[i].base - centre
    track.g.rotation.x = -rest[i].pitch
    const distance = i === 0 ? st.odoL : st.odoR
    placeCleats(track, distance)
    for (const { w, r } of track.wheels) w.rotation.x = distance / r
  })
  root.updateMatrixWorld(true)

  // Hang an implement from its hinge so its foot meets the snow. `sign` is
  // forward (+1) or back (-1). The foot is lowered to the average height of
  // the two ends, then turned to follow the slope and crossfall of the snow.
  const hang = (hinge, frame, arm, sign, half, hingeLocal, level) => {
    let angle = 0.3
    for (let pass = 0; pass < 4; pass++) {
      const lz = hingeLocal.z + sign * arm * Math.cos(angle)
      const target = (g(half, lz) + g(-half, lz)) / 2 + (1 - level) * cat.clearance - 0.012
      v1.set(wx(0, lz), target, wz(0, lz))
      const local = p.inner.worldToLocal(v1)
      angle = clamp(Math.asin(clamp((hingeLocal.y - local.y) / arm, -0.95, 0.95)), -0.6, 1.1)
    }
    const lz = hingeLocal.z + sign * arm * Math.cos(angle)
    hinge.rotation.x = sign > 0 ? angle : -angle
    hinge.updateWorldMatrix(true, false)
    // World orientation of the foot: the heading, tilted to the snow under it.
    const rise = g(0, lz + 0.6) - g(0, lz - 0.6)
    const heave = g(half, lz) - g(-half, lz)
    e1.set(-Math.atan2(rise, 1.2), st.yaw, Math.atan2(heave, 2 * half), 'YXZ')
    q1.setFromEuler(e1)
    hinge.getWorldQuaternion(q2).invert()
    frame.quaternion.copy(q2.multiply(q1))
    return angle
  }
  const follow = st.snap || !smooth.init
  smooth.blade += (st.work - smooth.blade) * (follow ? 1 : ease(dt, 2.4))
  smooth.tiller += (st.work - smooth.tiller) * (follow ? 1 : ease(dt, 1.8))
  smooth.init = true
  hang(p.hinge, p.bladeFrame, cat.arm, 1, cat.blade.width / 2 - 0.3, cat.hinge, smooth.blade)
  hang(
    p.rear,
    p.tillerFrame,
    cat.tiller.arm,
    -1,
    cat.tiller.width / 2 - 0.3,
    { y: cat.tiller.hingeY, z: cat.tiller.hingeZ },
    smooth.tiller,
  )
  root.updateMatrixWorld(true)

  // Spin the rotor, flash the beacon and set the lamps.
  const run = st.engine ? 1 : 0
  smooth.spin = ((smooth.spin ?? 0) + dt * run * (2 + 14 * smooth.tiller)) % tau
  p.rotor.rotation.x = smooth.spin
  p.beacon.rotation.y = st.clock * 6
  rig.operator.visible = !!st.engine
  const lamps = st.engine ? st.lamps : 0
  const lit = (m, on, off) => m.color.setScalar(off + (on - off) * lamps)
  lit(rig.lamp.head, 3.2, 0.34)
  lit(rig.lamp.work, 2.6, 0.38)
  lit(rig.lamp.tail, 1.8, 0.3)
  const flash = st.engine ? 0.3 + 0.7 * Math.max(0, Math.sin(st.clock * 7.5)) : 0
  rig.lamp.beacon.color.setRGB(1.0, 0.55, 0.1).multiplyScalar(0.25 + 2.4 * flash)
  return { pitch, roll, lamps }
}

// Pools of lamp light on the snow, draped over the actual surface.
export function drapeLight(rig, st, ground) {
  const level = st.engine ? st.lamps : 0
  const show = level > 0.02
  rig.front.visible = rig.back.visible = show
  if (!show) return
  const c = Math.cos(st.yaw),
    s = Math.sin(st.yaw)
  const lay = (mesh, ahead, length, half, opacity) => {
    const { rows, cols } = mesh.geometry.userData
    const a = mesh.geometry.attributes.position
    let n = 0
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = (i / cols - 0.5) * 2 * half,
          v = ahead + (j / rows) * length
        const x = st.x + u * c + v * s,
          z = st.z - u * s + v * c
        a.setXYZ(n++, x, ground(x, z) + 0.12 + 0.012 * Math.hypot(x - st.x, z - st.z), z)
      }
    a.needsUpdate = true
    mesh.material.opacity = opacity * level
  }
  lay(rig.front, 3.2, 22, 8.5, 0.42)
  lay(rig.back, -2.8, -14, 6.8, 0.3)
  rig.front.material.needsUpdate = false
}

// Advance the thrown snow. Only runs while the tiller is down or puffs remain.
export function stepSpray(rig, st, ground, dt) {
  const { puffs } = rig
  if (!rig.sprayActive) {
    puffs.visible = false
    return 0
  }
  const list = rig.spray
  let alive = 0
  const dummy = rig.dummy
  for (let i = 0; i < list.length; i++) {
    const q = list[i]
    q.age += dt
    if (q.age >= q.life) {
      dummy.scale.setScalar(0)
    } else {
      const t = q.age / q.life
      q.vy -= 3.2 * dt
      q.x += q.vx * dt
      q.z += q.vz * dt
      q.y += q.vy * dt
      const floor = ground(q.x, q.z) + 0.04
      if (q.y < floor) {
        q.y = floor
        q.vy = Math.abs(q.vy) * 0.18
        q.vx *= 0.7
        q.vz *= 0.7
      }
      // Grows quickly, then thins out as it settles.
      dummy.position.set(q.x, q.y, q.z)
      dummy.scale
        .set(q.size * 1.5, q.size, q.size * 1.3)
        .multiplyScalar(Math.sin(Math.min(1, t * 2.2) * 1.4) * (1 - t * t) * (1 + t))
      alive++
    }
    dummy.updateMatrix()
    puffs.setMatrixAt(i, dummy.matrix)
  }
  puffs.instanceMatrix.clearUpdateRanges()
  puffs.instanceMatrix.addUpdateRange(0, list.length * 16)
  puffs.instanceMatrix.needsUpdate = true
  puffs.visible = alive > 0
  if (alive === 0) rig.sprayActive = false
  return alive
}

// Solid footprints for the contact system: [x, z, width, depth, yaw].
// The blade is solid even when it is raised, a guest cannot pass under it.
export function catBoxes(x, z, yaw, out = []) {
  const c = Math.sin(yaw),
    s = Math.cos(yaw)
  const at = (offset, w, d) => [x + c * offset, z + s * offset, w, d, yaw]
  out.push(at(0.2, cat.width + 0.1, cat.length - 0.2))
  out.push(at(cat.hinge.z + cat.arm + 0.1, cat.blade.width + 0.5, 0.9))
  out.push(at(cat.tiller.hingeZ - cat.tiller.arm - 0.55, cat.tiller.width + 0.2, 1.7))
  return out
}
