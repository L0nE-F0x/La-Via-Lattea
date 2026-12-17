import * as T from 'three/webgpu'
import { attribute, mix as blend, positionLocal, positionWorld, texture, uniform, vec3 } from 'three/tsl'
import { Batch, clamp, group, mesh, mix, random, solid } from './geometry.js'
import { at, distance, widthAt } from './routes.js'
import { pisteThickness } from './snow-surface.js'
import { parkRun, parkShape, parkSite } from './park-shape.js'
import { announce } from './park-events.js'
import { parkRide } from './park-ride.js'
import { releaseAfterUpload, restoreTexture } from './texture-memory.js'

const navy = 0x112638,
  orange = 0xf0390c,
  steel = 0x657684,
  white = 0xfafaff,
  bamboo = 0xb98a4c,
  spruce = 0x24443a
const dye = 0x2f74c8

// Rows across the jump. Pack them where the snow changes direction. Two
// rows share the lip so that the ramp and the cut behind it keep a hard
// edge between them, each with its own normal.
export function rows(f) {
  const u = new Set()
  const add = (a, b, step) => {
    const n = Math.max(1, Math.round((b - a) / step))
    for (let i = 0; i <= n; i++) u.add(+(a + ((b - a) * i) / n).toFixed(4))
  }
  add(f.reach[0], -f.ramp, 0.8)
  add(-f.ramp, -1.1, 0.35)
  add(-1.1, 0, 0.18)
  add(0.14, 0.56, 0.14)
  add(0.56, f.deck - 2.6, 0.5)
  add(f.deck - 2.6, f.deck + 2.6, 0.26)
  add(f.deck + 2.6, f.reach[1] + 1.2, 0.55)
  return [...u].sort((a, b) => a - b).flatMap((x) => (x === 0 ? [0, 0.0001] : [x]))
}

// Columns follow the ridden width, then the shaped side down to its toe.
// The last one is buried, so the edge of the mesh never shows.
const inner = [0, 0.26, 0.5, 0.71, 0.86, 0.95, 1]
const outer = [0.03, 0.08, 0.15, 0.24, 0.36, 0.5, 0.64, 0.77, 0.88, 0.95, 1]
const columns = [
  [-1, 1, 0.4],
  ...outer.toReversed().map((e) => [-1, e, 0]),
  ...inner
    .slice(1)
    .toReversed()
    .map((k) => [-k, 0, 0]),
  ...inner.map((k) => [k, 0, 0]),
  ...outer.map((e) => [1, e, 0]),
  [1, 1, 0.4],
]

// Distance from the ridden edge to where a shaped side meets the piste.
export function toe(shape, f, u, side, depth = 0.03) {
  const half = f.halfWidth(u)
  const lift = (e) => shape.lift(...f.place(u, side * (half + e)))
  let e = 0.35
  while (e < f.half - half && lift(e) > depth) e += 0.3
  let low = e - 0.3,
    high = e
  if (low < 0.3) return 0.35
  for (let i = 0; i < 6; i++) {
    const mid = (low + high) / 2
    if (lift(mid) > depth) low = mid
    else high = mid
  }
  return high
}

// A continuous snow surface over each jump. It uses the same height as the
// board and continues the groomer lines of the piste. The toe tucks under
// the ribbon, so the two surfaces meet without a visible step.
export function snowMesh(shape, ground, line) {
  const position = [],
    normal = [],
    index = [],
    stripe = [],
    trailS = [],
    verge = [],
    paint = [],
    tint = []
  const color = new T.Color()
  for (const f of shape.features) {
    const list = rows(f)
    const first = position.length / 3
    color.set(f.color)
    // Differences stay on their own side of the lip.
    const level = (u, v, near) => {
      const base = ground(...f.place(u, v))
      const curve = near <= 0 ? f.extended : (x) => f.profile(Math.max(x, 0.0001))
      const h = u <= f.reach[0] || u >= f.reach[1] ? base : f.height(u, v, base, curve)
      const lift = h - base
      return h + pisteThickness - 0.07 * (1 - clamp(lift / 0.16))
    }
    for (const u of list) {
      const half = f.halfWidth(u)
      const toes = [-1, 1].map((side) => toe(shape, f, u, side, 0.01))
      for (const [k, fraction, buried] of columns) {
        const e = fraction * toes[+(k > 0)] + buried
        const v = k * half + Math.sign(k) * e
        const [x, z] = f.place(u, v)
        position.push(x, level(u, v, u), z)
        const d = 0.11
        const du = (level(u - d, v, u) - level(u + d, v, u)) / (2 * d)
        const dv = (level(u, v - d, u) - level(u, v + d, u)) / (2 * d)
        // Local right is (cos, -sin) and forward is (sin, cos).
        const [s, c] = f.heading
        const l = Math.hypot(du, 1, dv)
        normal.push((du * s + dv * c) / l, 1 / l, (du * c - dv * s) / l)
        const along = f.lip + u
        const across = shape.spec.offset + v
        stripe.push(across)
        trailS.push(along)
        // Groomed where people ride, matching the ribbon it grows out of.
        // The shaped sides are loose, with a tiller ridge on the shoulder.
        const margin = widthAt(line, along) / 2 - Math.abs(across)
        const raised = clamp((level(u, v, u) - ground(x, z)) / 0.3)
        verge.push(e ? Math.min(margin, mix(margin, 5 - 6.6 * e, raised)) : margin)
        paint.push(u, half - Math.abs(v), u - f.deck, f.exit - u)
        tint.push(color.r, color.g, color.b)
      }
    }
    const n = columns.length
    for (let i = 1; i < list.length; i++) {
      if (list[i - 1] === 0) continue
      for (let j = 1; j < n; j++) {
        const k = first + i * n + j
        index.push(k - n - 1, k - 1, k - n, k - n, k - 1, k)
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [name, data, size] of [
    ['position', position, 3],
    ['normal', normal, 3],
    ['stripe', stripe, 1],
    ['trailS', trailS, 1],
    ['pisteEdge', verge, 1],
    ['paint', paint, 4],
    ['tint', tint, 3],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.setIndex(index)
  return g
}

// Extend the piste material with sprayed lines. The snow underneath keeps
// its grain, tracks and shadows, and follows any change to the main shader.
function parkSnow(surface, grain) {
  const material = new T.MeshLambertNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const mark = attribute('paint', 'vec4')
  const u = mark.x,
    inside = mark.y
  const speckle = texture(grain, positionWorld.xz.div(1.7)).g
  const bleed = speckle.sub(0.5).mul(0.09)
  // Widen each line to a pixel before it can shimmer in the distance.
  const line = (x, center, half) => {
    const soft = x.fwidth().mul(0.75).max(0.018)
    return x.add(bleed).sub(center).abs().sub(half).smoothstep(soft.negate(), soft).oneMinus()
  }
  const onRamp = u.smoothstep(-0.05, 0).oneMinus()
  const within = inside.smoothstep(0.02, 0.09)
  const lip = line(u, -0.3, 0.15).mul(inside.smoothstep(0.16, 0.2)).mul(onRamp)
  const sides = line(inside, 0.24, 0.06)
    .mul(u.smoothstep(-0.22, -0.15).oneMinus())
    .mul(u.smoothstep(-5.2, -4.7))
  // Blue lines give the landing depth in flat light: across the knuckle,
  // then down both edges to the foot of the ramp.
  const knuckle = line(mark.z, 0, 0.09).mul(within)
  const landing = mark.z.smoothstep(0, 0.1).mul(mark.w.smoothstep(2.5, 4.5))
  const edges = line(inside, 0.3, 0.055).mul(landing)
  const coverage = speckle.smoothstep(0.1, 0.62).mul(0.42).add(0.5)
  const own = lip.max(sides).mul(coverage)
  const blue = knuckle.max(edges).mul(coverage).mul(0.78)
  const pigment = new T.Color(dye)
  const snow = surface.colorNode
  // Pigment stains the snow, keeping the light and shade already on it.
  const stained = blend(snow, snow.mul(attribute('tint', 'vec3').mul(1.22)), own)
  material.colorNode = blend(stained, snow.mul(vec3(pigment.r, pigment.g, pigment.b).mul(1.3)), blue)
  material.normalNode = surface.normalNode
  material.positionNode = surface.positionNode
  return material
}

const atlasSize = 1024
// One sheet for the gate, the information board, the size discs and flags.
const tiles = {
  banner: [0, 0, 1024, 150],
  board: [0, 154, 560, 400],
  S: [568, 154, 148, 148],
  M: [720, 154, 148, 148],
  L: [872, 154, 148, 148],
  flag: [568, 310, 148, 560],
}
const hex = (c) => '#' + c.toString(16).padStart(6, '0')
function paintAtlas(ctx, { spec, site, altitude }) {
  const face = (weight, size, family = 'Barlow Condensed') =>
    (ctx.font = `${weight} ${size}px "${family}",sans-serif`)
  const tile = (name, fill) => {
    const [x, y, w, h] = tiles[name]
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    return [w, h]
  }
  ctx.textBaseline = 'middle'
  let [w, h] = tile('banner', '#112638')
  ctx.fillStyle = '#f0390c'
  ctx.fillRect(0, 0, w, 11)
  ctx.fillRect(0, h - 11, w, 11)
  ctx.fillStyle = '#fafaff'
  ctx.textAlign = 'left'
  face(400, 92, 'Anton')
  ctx.fillText('SNOWPARK', 40, h / 2 + 3, 430)
  ctx.textAlign = 'right'
  face(700, 60)
  ctx.fillText(site.area.toUpperCase(), w - 40, h / 2 - 19, 330)
  face(700, 33)
  ctx.fillStyle = '#ffc83d'
  ctx.fillText(`VIA LATTEA · ${altitude} M`, w - 40, h / 2 + 33, 330)
  ;[w, h] = tile('board', '#c3cfdb')
  ctx.fillStyle = '#112638'
  ctx.fillRect(0, 0, w, 84)
  ctx.fillStyle = '#fafaff'
  ctx.textAlign = 'left'
  face(400, 48, 'Anton')
  ctx.fillText('SNOWPARK', 24, 45, 300)
  ctx.textAlign = 'right'
  face(700, 28)
  ctx.fillText(site.route.toUpperCase(), w - 24, 45, 180)
  spec.features.forEach((f, i) => {
    const y = 128 + i * 64
    ctx.fillStyle = hex(f.color)
    ctx.beginPath()
    ctx.arc(52, y, 25, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#fafaff'
    ctx.textAlign = 'center'
    face(700, 36)
    ctx.fillText(f.size, 52, y + 2)
    ctx.fillStyle = '#112638'
    ctx.textAlign = 'left'
    face(700, 40)
    ctx.fillText(f.name, 92, y + 2, 270)
    ctx.textAlign = 'right'
    face(700, 33)
    ctx.fillText(`${Math.round(f.deck)} m table`, w - 24, y + 2, 180)
  })
  ctx.fillStyle = '#f0390c'
  ctx.fillRect(0, 312, w, h - 312)
  ctx.fillStyle = '#fafaff'
  ctx.textAlign = 'center'
  face(700, 33)
  ctx.fillText('Look before you drop', w / 2, 336, w - 40)
  const { size } = spec.features.at(-1)
  ctx.fillText(`Clear the landing · Scrub speed for ${size}`, w / 2, 374, w - 40)
  for (const f of spec.features) {
    ;[w, h] = tile(f.size, hex(f.color))
    ctx.strokeStyle = ctx.fillStyle = '#fafaff'
    ctx.lineWidth = 7
    ctx.strokeRect(9, 9, w - 18, h - 18)
    ctx.textAlign = 'center'
    face(700, 124)
    ctx.fillText(f.size, w / 2, h / 2 + 7)
  }
  ;[w, h] = tile('flag', '#f0390c')
  ctx.fillStyle = '#112638'
  ctx.beginPath()
  ctx.moveTo(0, h)
  ctx.lineTo(0, h - 170)
  ctx.lineTo(w, h - 250)
  ctx.lineTo(w, h)
  ctx.fill()
  ctx.fillStyle = '#fafaff'
  ctx.translate(w / 2 + 4, 206)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  face(400, 84, 'Anton')
  ctx.fillText('VIA LATTEA', 0, 0, 350)
}
function printedAtlas(shape) {
  const canvas = document.createElement('canvas')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const draw = () => {
    canvas.width = canvas.height = atlasSize
    const ctx = canvas.getContext('2d')
    paintAtlas(ctx, shape)
    map.needsUpdate = true
  }
  draw()
  releaseAfterUpload(map, draw)
  const fonts = ['400 92px "Anton"', '700 60px "Barlow Condensed"']
  if (fonts.some((f) => !document.fonts.check(f)))
    Promise.allSettled(fonts.map((f) => document.fonts.load(f))).then(() => restoreTexture(map))
  return map
}

// Quads that share the printed sheet. Each names its tile and takes its
// centre, half axes and an optional sway for the cloth.
class Prints {
  p = []
  n = []
  uv = []
  i = []
  wave = []
  quad(name, center, right, up, sway) {
    const [x, y, w, h] = tiles[name]
    const [cx, cy, cz] = center
    const normal = new T.Vector3(...right).cross(new T.Vector3(...up)).normalize()
    const nu = sway ? 6 : 1,
      nv = sway ? 5 : 1
    // Cloth is printed on both faces, so a flag also reads from below.
    for (const side of sway ? [1, -1] : [1]) {
      const base = this.p.length / 3
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const a = (2 * i) / nu - 1,
            b = (2 * j) / nv - 1
          // A feather flag is cut to a curve along its top edge.
          const trim = sway ? Math.max(0, b - 0.45) * 0.62 * ((a + 1) / 2) ** 1.6 : 0
          const v = b - trim
          this.p.push(
            cx + right[0] * a + up[0] * v,
            cy + right[1] * a + up[1] * v,
            cz + right[2] * a + up[2] * v,
          )
          this.n.push(normal.x * side, normal.y * side, normal.z * side)
          this.uv.push((x + ((a * side + 1) / 2) * w) / atlasSize, 1 - (y + ((1 - v) / 2) * h) / atlasSize)
          this.wave.push(sway ? ((a + 1) / 2) ** 1.3 : 0, sway ? sway + b * 1.1 + a * 2.1 : 0)
        }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const k = base + j * (nu + 1) + i
          const faces = [k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1]
          this.i.push(...(side > 0 ? faces : faces.reverse()))
        }
    }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('wave', new T.Float32BufferAttribute(this.wave, 2))
    g.setIndex(this.i)
    return g
  }
}

// Three crumbled lumps of packed snow, shared by all of the debris.
const lumps = [0, 1, 2].map((seed) => {
  const rng = random(9173 + seed)
  const g = new T.IcosahedronGeometry(1, 1)
  const { position } = g.attributes
  const bumps = new Map()
  for (let i = 0; i < position.count; i++) {
    const v = [position.getX(i), position.getY(i), position.getZ(i)]
    const key = v.map((x) => x.toFixed(2)).join()
    if (!bumps.has(key)) bumps.set(key, 0.74 + 0.42 * rng())
    position.setXYZ(i, ...v.map((x) => x * bumps.get(key)))
  }
  g.computeVertexNormals()
  return g
})

// Everything that stands in the snow. Solid posts sit clear of the ridden
// width. Heights let a rider pass above the low ones in the air.
export function furnish(shape, height) {
  const b = new Batch(),
    prints = new Prints(),
    boxes = []
  const { line, spec, axis, aside, strip, features } = shape
  const { side: trees, slim } = spec
  // On a narrow piste the signs stand by the trees, off the open side.
  const signs = slim ? 1 : -1
  const rng = random(70211)
  const along = [Math.sin(axis), 0, Math.cos(axis)]
  const right = [Math.cos(axis), 0, -Math.sin(axis)]
  const scale = (v, k) => v.map((x) => x * k)
  // Where a shaped side runs out on the piste, from the centre line.
  const foot = (f, u, side) => f.halfWidth(u) + toe(shape, f, u, side, 0.1)
  const solidBox = (box, top) => boxes.push({ box, top })
  // Positive offsets lie to the rider's left. Prints face back up the hill
  // and read from left to right for a rider on the approach.
  const facing = scale(right, -1)
  const board = (name, [x, z], y, w, h) => {
    b.box(0x344657, x, y, z, w + 0.06, h + 0.06, 0.07, 0, axis)
    const front = [x - along[0] * 0.041, y, z - along[2] * 0.041]
    prints.quad(name, front, scale(facing, w / 2), [0, h / 2, 0])
  }

  // The gate. Padded legs in the same colours as the piste signs, a steel
  // truss and a printed banner high enough to ride under standing up.
  const legs = [-4.3, 4.3].map((d) => aside(spec.gate, d))
  const top = Math.max(...legs.map((p) => height(...p))) + 4.75
  for (const [x, z] of legs) {
    const y = height(x, z)
    for (const k of [-0.15, 0.15])
      b.line(
        steel,
        x + right[0] * k,
        y - 0.4,
        z + right[2] * k,
        x + right[0] * k,
        top,
        z + right[2] * k,
        0.05,
      )
    for (let h = y + 1.9; h < top - 0.4; h += 0.5) {
      const s = Math.round((h - y) / 0.5) % 2 ? 1 : -1
      b.line(
        steel,
        x - right[0] * 0.15 * s,
        h,
        z - right[2] * 0.15 * s,
        x + right[0] * 0.15 * s,
        h + 0.5,
        z + right[2] * 0.15 * s,
        0.022,
        0.022,
        6,
      )
    }
    b.line(orange, x, y - 0.25, z, x, y + 1.72, z, 0.27, 0.27, 18)
    b.line(navy, x, y + 1.72, z, x, y + 1.78, z, 0.25, 0.25, 18)
    for (const band of [0.95, 1.35]) b.line(white, x, y + band, z, x, y + band + 0.14, z, 0.276, 0.276, 18)
    solidBox([x, z, 0.6, 0.6, axis], 4.6)
  }
  for (const h of [0, -1.16]) {
    const [[x, z], [X, Z]] = legs
    b.line(steel, x, top + h, z, X, top + h, Z, 0.05)
  }
  const middle = aside(spec.gate, 0)
  board('banner', middle, top - 0.58, 7.6, 1.11)

  // Rope and bamboo wings funnel the run into the gate.
  for (const [from, to] of [
    [-4.75, slim ? -5.5 : -7.7],
    [4.75, 8.2],
  ]) {
    const a = aside(spec.gate, from),
      z = aside(spec.gate - 7.5, to)
    const n = Math.round(distance(a, z) / 1.7)
    let prior
    for (let i = 0; i <= n; i++) {
      const p = [mix(a[0], z[0], i / n), mix(a[1], z[1], i / n)]
      const y = height(...p)
      const lean = 0.05 * (rng() - 0.5)
      const tip = [p[0] + lean, y + 1.42, p[1] + lean]
      b.line(bamboo, p[0], y - 0.3, p[1], ...tip, 0.021, 0.015, 7)
      b.line(orange, p[0] + lean * 0.8, y + 1.15, p[1] + lean * 0.8, ...tip, 0.024, 0.02, 7)
      if (prior)
        for (const h of [1.28, 0.8]) {
          const sag = 0.07
          const u = [(prior[0] + p[0]) / 2, (prior[1] + y) / 2 + h - sag, (prior[2] + p[1]) / 2]
          b.line(orange, prior[0], prior[1] + h, prior[2], ...u, 0.012, 0.012, 5)
          b.line(orange, ...u, p[0], y + h, p[1], 0.012, 0.012, 5)
          if (h > 1) b.box(i % 2 ? white : orange, u[0], u[1] - 0.12, u[2], 0.02, 0.24, 0.17, 0, rng())
        }
      prior = [p[0], y, p[1]]
    }
    solidBox(strip(a, z, 0.1), 1.45)
  }

  // The information board stands just outside the rope, beside the gate.
  // It is tall enough to read over the rope from the run-in.
  {
    const p = aside(spec.gate - 1.5, signs * (slim ? 7 : 8.1))
    const y = height(...p)
    for (const k of [-1, 1]) {
      const x = p[0] + right[0] * k + along[0] * 0.09,
        z = p[1] + right[2] * k + along[2] * 0.09
      b.line(steel, x, height(x, z) - 0.3, z, x, y + 3.2, z, 0.045)
    }
    board('board', p, y + 2.45, 2.24, 1.6)
    solidBox([...p, 2.3, 0.25, axis], 3.3)
  }

  // Feather flags catch the valley wind beside the gate and each jump. They
  // are not solid. The list lets the replay cameras look past them: x and z
  // of the cloth, half its width with room to sway, and its top.
  const flags = []
  const flag = (p) => {
    const y = height(...p)
    const base = [p[0], y, p[1]]
    b.line(0x2c3640, base[0], y - 0.3, base[2], base[0], y + 1.05, base[2], 0.03, 0.026, 8)
    b.line(0x2c3640, base[0], y + 1.05, base[2], base[0], y + 3.72, base[2], 0.024, 0.012, 8)
    const w = 0.36
    const center = [base[0] + facing[0] * w, y + 2.4, base[2] + facing[2] * w]
    prints.quad('flag', center, scale(facing, w), [0, 1.3, 0], 1 + flags.length * 1.7)
    flags.push([center[0], center[2], 0.5, 3.75])
  }
  flag(aside(spec.gate + 0.5, -5.4))
  flag(aside(spec.gate + 0.5, 5.4))

  // A cut spruce branch pushed into the snow: one leaning stem with uneven
  // sprigs. They leave it in several directions, so no view shows it edge-on.
  const branch = ([x, y, z]) => {
    const size = 0.85 + 0.35 * rng(),
      turn = rng() * Math.PI,
      lean = [(rng() - 0.5) * 0.4, (rng() - 0.5) * 0.4]
    const spot = (reach, h, way = 0) => [
      x + (Math.cos(way) * reach + lean[0] * h) * size,
      y + h * size,
      z + (Math.sin(way) * reach + lean[1] * h) * size,
    ]
    b.line(0x5c4330, ...spot(0, -0.12), ...spot(0, 0.46), 0.011, 0.006, 5)
    for (let i = 0; i < 10; i++) {
      const h = 0.08 + i * 0.038,
        reach = (0.19 - i * 0.012) * (0.75 + 0.5 * rng()),
        way = turn + i * 2.4
      b.line(spruce, ...spot(0, h), ...spot(reach, h + 0.06 + 0.07 * rng(), way), 0.026, 0.006, 5)
    }
    b.line(spruce, ...spot(0, 0.42), ...spot(0, 0.58), 0.026, 0.005, 5)
  }

  for (const f of features) {
    const put = (u, v) => {
      const p = f.place(u, v)
      return [p[0], height(...p), p[1]]
    }
    // A pair of dyed bamboo canes frames the lip from a long way back.
    for (const side of [-1, 1]) {
      const [x, y, z] = put(-0.2, side * (f.width / 2 + 0.28))
      b.line(bamboo, x, y - 0.4, z, x, y + 1.02, z, 0.02, 0.016, 7)
      b.line(f.color, x, y + 0.52, z, x, y + 1.05, z, 0.024, 0.021, 7)
      // Spruce twigs along both edges of the landing.
      for (let u = f.deck; u < f.exit - 3; u += 3.6) branch(put(u, side * (f.halfWidth(u) + 0.16)))
    }
    // Size board at the foot of the ramp, clear of the line through it.
    const far = slim ? f.landWidth / 2 + 2.3 : f.half - 2.4
    const [x, y, z] = put(-f.ramp - 1.5, signs * trees * far)
    b.line(steel, x, y - 0.4, z, x, y + 1.95, z, 0.042)
    b.line(orange, x, y - 0.1, z, x, y + 0.72, z, 0.12, 0.12, 14)
    b.line(white, x, y + 0.4, z, x, y + 0.5, z, 0.124, 0.124, 14)
    board(f.size, [x - along[0] * 0.07, z - along[2] * 0.07], y + 1.64, 0.72, 0.72)
    solidBox([x, z, 0.3, 0.3, axis], 2)
    // Just off the groomed snow, before the first trees.
    const verge = widthAt(line, f.lip + f.deck + 1) / 2 - Math.abs(spec.offset) + 0.8
    flag(f.place(f.deck + 1, trees * Math.min(f.half - 0.9, verge)))
    // Lumps that rolled off while the sides were cut. Scatter the larger
    // blocks near the toe and half bury them.
    for (let k = 0; k < 46; k++) {
      const side = rng() < 0.5 ? -1 : 1
      const u = mix(-f.ramp * 0.7, f.deck + 5, rng())
      const size = 0.04 + 0.13 * rng() ** 3
      const [a, h, c] = put(u, side * (foot(f, u, side) + 0.5 * (rng() - 0.35)))
      const q = new T.Quaternion().setFromEuler(new T.Euler(rng() * 6, rng() * 6, rng() * 6))
      b.add(
        lumps[k % 3],
        0xbccae0,
        a,
        h + pisteThickness + size * 0.25,
        c,
        size,
        size * 0.72,
        size * (0.8 + 0.6 * rng()),
        q,
      )
    }
  }

  // The shaper left a rake and a shovel in the snow beside the last ramp.
  {
    const f = features.at(-1)
    for (const [k, v] of [1.6, 2.5].entries()) {
      const p = f.place(v, trees * (foot(f, v, trees) + 0.35))
      const y = height(...p)
      const tip = [p[0] + right[0] * 0.16 * (k ? 1 : -1), y + 1.36, p[1] + right[2] * 0.16]
      b.line(0x9b6b3d, p[0], y - 0.12, p[1], ...tip, 0.019, 0.019, 8)
      if (k) {
        // Blade down in the snow, with a short grip across the shaft.
        b.box(0x2a3440, ...tip, 0.17, 0.035, 0.035, 0, axis)
        b.box(0x1b6fae, p[0], y + 0.08, p[1], 0.27, 0.34, 0.025, 0.06, axis)
      } else {
        b.box(0x8a99a5, ...tip, 0.78, 0.04, 0.05, 0, axis)
        for (let i = -6; i <= 6; i++)
          b.box(
            0x8a99a5,
            tip[0] + right[0] * i * 0.058,
            tip[1] + 0.05,
            tip[2] + right[2] * i * 0.058,
            0.012,
            0.1,
            0.02,
            0,
            axis,
          )
      }
    }
  }
  return { batch: b, prints, boxes, flags }
}

// Build the park on top of the finished piste. Height lookups made
// after this point include the jumps. The scenery below keeps the survey.
export function snowpark(view, atlas, world, { site = parkSite, now, tell = announce } = {}) {
  const { terrain, scene } = view
  const ground = terrain.height
  const line = parkRun(atlas.runs, site.run)
  const shape = parkShape(line, ground, site)
  const { gate } = shape.spec
  const ride = parkRide(shape, { now, tell })
  const root = group(scene)
  root.name = 'Snowpark'
  mesh(snowMesh(shape, ground, line), parkSnow(terrain.surface, terrain.grain), root).name = 'ParkSnow'
  const { batch, prints, boxes, flags } = furnish(shape, shape.height)
  const props = mesh(batch.geom(), solid, root)
  props.name = 'ParkProps'
  props.visible = false
  const clock = uniform(0)
  const wave = attribute('wave', 'vec2')
  const flutter = wave.y
    .sub(clock.mul(5.1))
    .sin()
    .add(wave.y.mul(1.9).sub(clock.mul(8.3)).sin().mul(0.4))
  const swayNode = positionLocal.add(
    vec3(Math.sin(shape.axis), 0, Math.cos(shape.axis)).mul(flutter.mul(wave.x).mul(0.15)),
  )
  const printsGeo = prints.geometry()
  printsGeo.computeBoundingSphere()
  // Lazily paint & upload the 1024² printed atlas when approaching or looking
  // toward the snowpark so Sestriere boot avoids 5.3 MB VRAM & canvas upload.
  const printsMesh = mesh(printsGeo, new T.MeshLambertNodeMaterial(), props)
  printsMesh.name = 'ParkPrints'
  let printsReady = false
  const camFwd = new T.Vector3()
  const { camera } = view
  function ensurePrints() {
    if (printsReady) return
    printsReady = true
    const cloth = new T.MeshLambertNodeMaterial({ map: printedAtlas(shape) })
    cloth.positionNode = swayNode
    printsMesh.material.dispose()
    printsMesh.material = cloth
  }
  // Keep the route for guests beside the jump lane.
  world.laneBoxes.push(...shape.keepOut)
  terrain.height = shape.height
  // The contact shadow measures its gap from the survey.
  const focus = terrain.focus,
    foot = new T.Vector3()
  terrain.focus = (p, ...rest) => {
    foot.copy(p)
    foot.y -= shape.lift(p.x, p.z)
    focus(foot, ...rest)
  }
  const center = at(line, (gate + shape.features.at(-1).lip) / 2)
  const allBoxes = boxes.map((o) => o.box)
  let minTop = Infinity
  for (let i = 0; i < boxes.length; i++) if (boxes[i].top < minTop) minTop = boxes[i].top
  const airBoxes = []
  return {
    shape,
    ride,
    height: shape.height,
    flags,
    // Solid objects near the rider's altitude.
    boxes(air) {
      if (air < minTop) return allBoxes
      airBoxes.length = 0
      for (let i = 0; i < boxes.length; i++) {
        if (air < boxes[i].top) airBoxes.push(boxes[i].box)
      }
      return airBoxes
    },
    update(p, t) {
      const d = distance(p, center)
      const visible = d < 620
      props.visible = visible
      clock.value = t % 628.318
      if (!printsReady && visible) {
        if (d < 380 || !camera) {
          ensurePrints()
        } else if (camera.position.lengthSq() > 0) {
          camera.getWorldDirection(camFwd)
          const dx = center[0] - camera.position.x,
            dz = center[1] - camera.position.z
          const dist = Math.hypot(dx, dz)
          if (dist <= 120 || (dx * camFwd.x + dz * camFwd.z + 120) / dist > -0.35) ensurePrints()
        }
      }
    },
  }
}
