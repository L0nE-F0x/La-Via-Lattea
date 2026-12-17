import * as T from 'three/webgpu'
import { attribute, mix as blend, positionWorld, texture, uniform, vec2, vec3 } from 'three/tsl'
import { Batch, clamp, group, mesh, mix, solid } from './geometry.js'
import { at, bearing, distance, nearest, point, widthAt } from './routes.js'
import { boxSite, parkRun } from './park-shape.js'
import { pisteThickness } from './snow-surface.js'
import { boxFeel, boxRide } from './box-ride.js'
import { releaseAfterUpload, restoreTexture } from './texture-memory.js'

const navy = 0x112638,
  orange = 0xf0390c,
  steel = 0x8d9aa6,
  bamboo = 0xb98a4c,
  green = 0x1c8a4b

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
// No change of curvature at either end, so the snow lifts the board gently.
const smoother = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * t * (t * (6 * t - 15) + 10)
}

export { boxSite }

// One beginner box: a snow ramp that meets the deck flush, five panels of
// 2.4 m and a small drop off the end. `front` and `end` are the heights of
// the deck above the snow. Everything below takes its numbers from here.
export const boxSize = {
  length: 12,
  width: 1.5,
  front: 0.38,
  end: 0.27,
  // Length of the snow ramp, and the last part that runs level with the deck.
  ramp: 9,
  flush: 1.6,
  panel: 2.4,
}

// Snow packed against the front corners runs out beside the deck.
const tail = 1.6
const shoulder = 0.34
const batter = 1.1
// Contacts keep 33 cm from a wall. Beside a box the board can come closer.
const inset = 2 * (0.33 - boxFeel.room)

// The geometry without any drawing. `u` runs down the box from the front edge
// of the deck and `v` across it, positive to the rider's left.
export function boxShape(line, ground, site = boxSite, size = boxSize) {
  const { length, width, ramp, flush } = size
  const half = width / 2
  const yaw = bearing(at(line, site.at - 24), at(line, site.at + length + 24))
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const origin = point(at(line, site.at), yaw + Math.PI / 2, site.offset)
  const place = (u, v = 0) => [origin[0] + sin * u + cos * v, origin[1] + cos * u - sin * v]
  const local = (x, z) => {
    const dx = x - origin[0],
      dz = z - origin[1]
    return [sin * dx + cos * dz, cos * dx - sin * dz]
  }

  // The deck is rigid: straight along the hill and level across it. Rest it
  // on the highest snow under either edge, and raise it over any bump.
  const under = (u) => Math.max(...[-half, 0, half].map((v) => ground(...place(u, v))))
  const top = under(0) + size.front,
    bottom = under(length) + size.end
  const grade = (top - bottom) / length
  let spare = Infinity
  for (let u = 0; u <= length; u += 0.4) spare = Math.min(spare, top - grade * u - under(u))
  const base = top + Math.max(0, 0.16 - spare)
  const plane = (u) => base - grade * u
  const inside = (u, v) => u >= 0 && u <= length && Math.abs(v) <= half

  // How much of the rise from the hill to the deck the snow has taken up.
  const risen = (u) => (u < 0 ? smoother(-ramp, -flush, u) : 1 - smooth(0, tail, u))
  const rampHalf = (u) => half + mix(1.1, shoulder, u < 0 ? smoother(-ramp, -flush, u) : 1)
  const reach = [-ramp, tail]
  const side = half + 1.1 + batter
  const covers = (u, v) => u > reach[0] && u < reach[1] && Math.abs(v) < side
  function snow(u, v, hill) {
    const over = Math.max(0, Math.abs(v) - rampHalf(u))
    const rise = (plane(u) - hill) * risen(u) * smooth(batter, 0, over)
    return hill + Math.max(0, rise)
  }

  const corners = [reach[0], length].flatMap((u) => [-side, side].map((v) => place(u, v)))
  const bounds = [Math.min, Math.max].flatMap((pick) => [0, 1].map((i) => pick(...corners.map((p) => p[i]))))
  const [minX, minZ, maxX, maxZ] = bounds
  const ox = origin[0],
    oz = origin[1]
  const reachMin = reach[0],
    reachMax = reach[1]

  // The hill with the ramp on it. Everything in the game may use this one: it
  // is smooth, and only ever adds snow. The deck is not part of it, because a
  // rider beside the box would feel its edge through the board.
  function height(x, z) {
    const hill = ground(x, z)
    if (!(x > minX && x < maxX && z > minZ && z < maxZ)) return hill
    const dx = x - ox,
      dz = z - oz
    const u = sin * dx + cos * dz
    if (!(u > reachMin && u < reachMax)) return hill
    const v = cos * dx - sin * dz
    return Math.abs(v) < side ? snow(u, v, hill) : hill
  }
  function lift(x, z) {
    if (!(x > minX && x < maxX && z > minZ && z < maxZ)) return 0
    const dx = x - ox,
      dz = z - oz
    const u = sin * dx + cos * dz
    if (!(u > reachMin && u < reachMax)) return 0
    const v = cos * dx - sin * dz
    if (!(Math.abs(v) < side)) return 0
    const hill = ground(x, z)
    return snow(u, v, hill) - hill
  }
  // Height of the deck at a point, or null beside it.
  function deck(x, z) {
    if (!(x > minX && x < maxX && z > minZ && z < maxZ)) return null
    const dx = x - ox,
      dz = z - oz
    const u = sin * dx + cos * dz
    if (!(u >= 0 && u <= length)) return null
    const v = cos * dx - sin * dz
    return Math.abs(v) <= half ? plane(u) : null
  }
  // What carries a board that is lined up with the box.
  const support = (x, z) => deck(x, z) ?? height(x, z)

  // Distances along the run and from the middle of the box, positive to the
  // side it stands on.
  const trees = Math.sign(site.offset) || 1
  const aside = (u, d) => place(u, trees * d)
  function strip(a, b, thickness) {
    const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    return [x, z, thickness, distance(a, b), bearing(a, b)]
  }
  // Guests keep to the main lane. The first strip steers them across before
  // the ramp and the second holds them clear until after the roll-off.
  const verge = widthAt(line, site.at) / 2 - Math.abs(site.offset)
  const lane = 3.2
  const middle = (verge - lane) / 2,
    broad = verge + lane
  const keepOut = [
    strip(aside(-ramp - 34, verge - 1), aside(-ramp - 8, -lane), 0.5),
    strip(aside(-ramp - 9, middle), aside(length + 18, middle), broad),
  ]

  const [x, z] = place(length / 2)
  return {
    line,
    site,
    size,
    yaw,
    heading: [sin, cos],
    place,
    local,
    aside,
    trees,
    half,
    side,
    reach,
    rampHalf,
    grade,
    plane,
    inside,
    height,
    lift,
    deck,
    support,
    // Downhill gradient of the deck in world axes, as fallLine gives it.
    slope: { dx: grade * sin, dz: grade * cos, grade, yaw },
    // The footprint as a solid, with the board's own clearance taken off.
    wall: [x, z, width - inset, length - inset, yaw],
    keepOut,
    bounds,
  }
}

// How a site measures up, in metres. Bypass is open piste beside the deck.
export function boxReport(shape, ground) {
  const { line, site, size } = shape
  let right = Infinity,
    left = Infinity,
    gap = [Infinity, -Infinity]
  for (let u = -size.ramp; u <= size.length; u += 0.5) {
    const { s } = nearest(line, shape.place(u))
    right = Math.min(right, widthAt(line, s) / 2 + site.offset - shape.half)
    left = Math.min(left, widthAt(line, s) / 2 - site.offset - shape.half)
    if (u < 0) continue
    for (const v of [-shape.half, 0, shape.half]) {
      const h = shape.plane(u) - ground(...shape.place(u, v))
      gap = [Math.min(gap[0], h), Math.max(gap[1], h)]
    }
  }
  return { right, left, gap, grade: shape.grade }
}

// The ramp as a sheet over the piste, like the jumps in snowpark.js. It uses
// the height under the board and its buried edge never shows.
const inner = [0, 0.3, 0.6, 0.85, 1]
const outer = [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 1]
export function rampMesh(shape, ground) {
  const { line, site, reach, place, heading } = shape
  const columns = [
    ...outer.toReversed().map((e) => [-1, e]),
    ...inner
      .slice(1)
      .toReversed()
      .map((k) => [-k, 0]),
    ...inner.map((k) => [k, 0]),
    ...outer.map((e) => [1, e]),
  ]
  const rows = []
  for (let u = reach[0] - 0.4; u < 0; u += 0.3) rows.push(u)
  rows.push(0, 0.04)
  for (let u = 0.25; u < reach[1] + 0.2; u += 0.25) rows.push(u)
  const position = [],
    normal = [],
    index = [],
    stripe = [],
    trailS = [],
    edge = [],
    paint = []
  const level = (u, v) => {
    const [x, z] = place(u, v)
    const h = shape.height(x, z)
    // Under the deck the snow drops away, so the two never share a surface.
    const hidden = u > 0 && Math.abs(v) < shape.half ? 0.05 * smooth(0, 0.04, u) : 0
    return h + pisteThickness - 0.07 * (1 - clamp((h - ground(x, z)) / 0.12)) - hidden
  }
  for (const u of rows) {
    const ridden = shape.rampHalf(u)
    // Differences stay on their own side of the join with the deck.
    const d = 0.1
    const next = u <= 0 ? Math.min(u + d, 0) : u + d
    for (const [k, e] of columns) {
      const v = k * ridden + Math.sign(k) * e * (batter + 0.1)
      const [x, z] = place(u, v)
      position.push(x, level(u, v), z)
      const du = (level(u - d, v) - level(next, v)) / (next - u + d)
      const dv = (level(u, v - d) - level(u, v + d)) / (2 * d)
      const l = Math.hypot(du, 1, dv)
      const [s, c] = heading
      normal.push((du * s + dv * c) / l, 1 / l, (du * c - dv * s) / l)
      const along = site.at + u,
        across = site.offset + v
      stripe.push(across)
      trailS.push(along)
      const margin = widthAt(line, along) / 2 - Math.abs(across)
      edge.push(mix(margin, Math.min(margin, 5 - 6 * e), clamp(shape.lift(x, z) / 0.3)))
      paint.push(u, shape.half + 0.16 - Math.abs(v))
    }
  }
  const n = columns.length
  for (let i = 1; i < rows.length; i++)
    for (let j = 1; j < n; j++) {
      const k = i * n + j
      index.push(k - n - 1, k - 1, k - n, k - n, k - 1, k)
    }
  const g = new T.BufferGeometry()
  for (const [name, data, count] of [
    ['position', position, 3],
    ['normal', normal, 3],
    ['stripe', stripe, 1],
    ['trailS', trailS, 1],
    ['pisteEdge', edge, 1],
    ['paint', paint, 2],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, count))
  g.setIndex(index)
  return g
}

// The piste's own snow with two green guide lines sprayed up the ramp.
function rampSnow(surface, grain) {
  const material = new T.MeshLambertNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const mark = attribute('paint', 'vec2')
  const speckle = texture(grain, positionWorld.xz.div(1.7)).g
  const x = mark.y.add(speckle.sub(0.5).mul(0.08))
  // Widen the line to a pixel before it can shimmer in the distance.
  const soft = mark.y.fwidth().mul(0.75).max(0.018)
  const line = x.abs().sub(0.07).smoothstep(soft.negate(), soft).oneMinus()
  const run = mark.x.smoothstep(-5.4, -4.6).mul(mark.x.smoothstep(-0.12, -0.04).oneMinus())
  const coverage = speckle.smoothstep(0.1, 0.62).mul(0.4).add(0.52)
  const pigment = new T.Color(green)
  const snow = surface.colorNode
  material.colorNode = blend(
    snow,
    snow.mul(vec3(pigment.r, pigment.g, pigment.b).mul(1.35)),
    line.mul(run).mul(coverage),
  )
  material.normalNode = surface.normalNode
  material.positionNode = surface.positionNode
  return material
}

const sheet = [2048, 512]
const tiles = { deck: [0, 0, 2048, 256], side: [0, 264, 2048, 80], sign: [0, 352, 256, 160] }
function paintSheet(ctx, { site, size }) {
  const tile = (name, fill) => {
    const [x, y, w, h] = tiles[name]
    ctx.setTransform(1, 0, 0, 1, x, y)
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    return [w, h]
  }
  const face = (weight, px, family = 'Barlow Condensed') =>
    (ctx.font = `${weight} ${px}px "${family}",sans-serif`)
  ctx.textBaseline = 'middle'
  // The plastic top, read from the approach: the left of the tile is the
  // front of the deck. Sun yellow keeps its edges clear against the snow.
  let [w, h] = tile('deck', '#ffbe36')
  ctx.fillStyle = '#112638'
  for (const y of [0, h - 20]) ctx.fillRect(0, y, w, 20)
  ctx.fillStyle = '#1c8a4b'
  ctx.fillRect(0, 0, 70, h)
  ctx.fillStyle = '#f0390c'
  ctx.fillRect(w - 70, 0, 70, h)
  // Long scuffs from boards that came before. Keep them repeatable.
  let seed = 7
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 150; i++) {
    const length = 60 + 420 * rng()
    ctx.fillStyle = rng() < 0.6 ? 'rgba(255,244,205,.17)' : 'rgba(92,54,6,.13)'
    ctx.fillRect(rng() * (w - length), 26 + rng() * (h - 54), length, 1 + 2 * rng())
  }
  ctx.fillStyle = '#112638'
  ctx.textAlign = 'center'
  face(400, 150, 'Anton')
  // Across the direction of travel, as on the sides. It reads from the run.
  ctx.fillText('VIA LATTEA', w / 2, h / 2 + 6, 900)
  const panels = Math.round(size.length / size.panel)
  for (let i = 1; i < panels; i++) {
    const x = (w * i) / panels
    ctx.fillStyle = 'rgba(17,38,56,.55)'
    ctx.fillRect(x - 2, 20, 4, h - 40)
    ctx.fillStyle = 'rgba(255,250,230,.75)'
    for (const dx of [-14, 14])
      for (const y of [44, h / 2, h - 44]) {
        ctx.beginPath()
        ctx.arc(x + dx, y, 4, 0, 7)
        ctx.fill()
      }
  }
  ;[w, h] = tile('side', '#112638')
  ctx.fillStyle = '#f0390c'
  ctx.fillRect(0, 0, w, 10)
  ctx.fillStyle = '#fafaff'
  face(400, 50, 'Anton')
  // One word to a panel, clear of the posts between them.
  const bay = w / panels
  for (const i of [1, panels - 2]) ctx.fillText('VIA LATTEA', bay * (i + 0.5), 45, bay - 70)
  face(700, 46)
  ctx.fillStyle = '#ffc83d'
  ctx.fillText(site.name.toUpperCase(), bay * (Math.floor(panels / 2) + 0.5), 46, bay - 70)
  ;[w, h] = tile('sign', '#c3cfdb')
  ctx.fillStyle = '#112638'
  ctx.fillRect(0, 0, w, 46)
  ctx.fillStyle = '#fafaff'
  face(400, 29, 'Anton')
  ctx.fillText(site.name.toUpperCase(), w / 2, 25, w - 20)
  ctx.fillStyle = '#1c8a4b'
  ctx.beginPath()
  ctx.arc(46, 103, 33, 0, 7)
  ctx.fill()
  ctx.fillStyle = '#fafaff'
  face(700, 42)
  ctx.fillText('XS', 46, 105)
  ctx.fillStyle = '#112638'
  ctx.textAlign = 'left'
  face(700, 34)
  ctx.fillText('First slides', 92, 84, 156)
  face(700, 27)
  ctx.fillText(`${size.length} m · one at a time`, 92, 122, 156)
}
function printedSheet(shape) {
  const canvas = document.createElement('canvas')
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const draw = () => {
    ;[canvas.width, canvas.height] = sheet
    const ctx = canvas.getContext('2d')
    paintSheet(ctx, shape)
    map.needsUpdate = true
  }
  draw()
  releaseAfterUpload(map, draw)
  const fonts = ['400 92px "Anton"', '700 60px "Barlow Condensed"']
  if (fonts.some((f) => !document.fonts.check(f)))
    Promise.allSettled(fonts.map((f) => document.fonts.load(f))).then(() => restoreTexture(map))
  return map
}

// The box, its canes and its sign. Heights all come from the shape, with the
// same clearance as the drawn piste, so the board rests on the plastic.
export function boxModel(shape, ground) {
  const { size, place, plane, half, yaw, aside, heading } = shape
  const { length, panel } = size
  const b = new Batch()
  const prints = { p: [], n: [], uv: [], i: [] }
  const tilt = Math.atan(shape.grade)
  const deck = (u) => plane(u) + pisteThickness
  // Towards the rider's left, like every positive offset.
  const left = [heading[1], 0, -heading[0]]
  function quad(name, corners, normal) {
    const [x, y, w, h] = tiles[name]
    const k = prints.p.length / 3
    // Corners run from the top left of the tile, clockwise on the page.
    for (const [i, c] of corners.entries()) {
      prints.p.push(...c)
      prints.n.push(...normal)
      const s = i === 1 || i === 2 ? 1 : 0,
        t = i > 1 ? 1 : 0
      prints.uv.push((x + 0.5 + s * (w - 1)) / sheet[0], 1 - (y + 0.5 + t * (h - 1)) / sheet[1])
    }
    prints.i.push(k, k + 2, k + 1, k, k + 3, k + 2)
  }
  const at3 = (u, v, dy = 0) => {
    const [x, z] = place(u, v)
    return [x, deck(u) + dy, z]
  }
  const lean = Math.sin(tilt)
  const up = [lean * heading[0], Math.cos(tilt), lean * heading[1]]
  // The body runs from just under the plastic down into the snow.
  {
    const [x, z] = place(length / 2)
    const tall = 0.9
    b.box(
      navy,
      x,
      deck(length / 2) - 0.03 - tall / 2,
      z,
      size.width - 0.04,
      tall,
      length / Math.cos(tilt),
      tilt,
      yaw,
    )
  }
  // Text runs down the deck and stands on the rider's right, so a rider on
  // the main lane reads it on the way past.
  quad('deck', [at3(0, half), at3(length, half), at3(length, -half), at3(0, -half)], up)
  for (const s of [-1, 1]) {
    // Steel coping on the corner, then a printed panel down into the snow.
    b.line(steel, ...at3(0, s * half, -0.022), ...at3(length, s * half, -0.022), 0.024, 0.024, 8)
    const face = s * (half - 0.012)
    const skirt = 0.46
    const [from, to] = s > 0 ? [length, 0] : [0, length]
    quad(
      'side',
      [at3(from, face, -0.035), at3(to, face, -0.035), at3(to, face, -skirt), at3(from, face, -skirt)],
      left.map((x) => x * s),
    )
    for (let u = 0; u <= length + 0.01; u += panel) {
      const [x, z] = place(clamp(u, 0.05, length - 0.05), s * (half + 0.002))
      const y = deck(u)
      b.box(steel, x, y - 0.4, z, 0.035, 0.72, 0.07, 0, yaw)
    }
  }
  // The back is the last thing a rider clears. It shows from below.
  {
    const [x, z] = place(length + 0.005)
    b.box(orange, x, deck(length) - 0.5, z, size.width - 0.04, 0.9, 0.03, 0, yaw)
  }
  for (const u of [0.005, length - 0.005])
    b.line(steel, ...at3(u, -half, -0.022), ...at3(u, half, -0.022), 0.024, 0.024, 8)

  // Bamboo canes with dyed tops mark both corners of the deck and the foot of
  // the ramp. A rider can brush through one.
  const flags = []
  const snow = (p) => shape.height(...p) + pisteThickness
  for (const [u, reach] of [
    [-size.ramp + 0.4, half + 1.35],
    [-0.25, half + 0.52],
    [length + 0.2, half + 0.42],
  ])
    for (const s of [-1, 1]) {
      const [x, z] = place(u, s * reach)
      const y = snow([x, z])
      const color = u > 0 ? orange : green
      b.line(bamboo, x, y - 0.4, z, x, y + 1.02, z, 0.02, 0.016, 7)
      b.line(color, x, y + 0.52, z, x, y + 1.06, z, 0.026, 0.022, 7)
      flags.push([x, z, 0.06, 1.1])
    }

  // The sign stands by the trees, facing the approach and clear of the lane.
  const posts = []
  const [sx, sz] = aside(-size.ramp - 2, half + 2.3)
  const y = snow([sx, sz])
  const [w, h, level] = [1.28, 0.8, 1.78]
  for (const k of [-0.5, 0.5]) {
    const x = sx + left[0] * k + heading[0] * 0.07,
      z = sz + left[2] * k + heading[1] * 0.07
    b.line(steel, x, snow([x, z]) - 0.5, z, x, y + level + h / 2, z, 0.036)
  }
  b.box(0x344657, sx, y + level, sz, w + 0.06, h + 0.06, 0.06, 0, yaw)
  const front = (k, dy) => [
    sx - left[0] * k - heading[0] * 0.034,
    y + level + dy,
    sz - left[2] * k - heading[1] * 0.034,
  ]
  quad(
    'sign',
    [front(-w / 2, h / 2), front(w / 2, h / 2), front(w / 2, -h / 2), front(-w / 2, -h / 2)],
    [-heading[0], 0, -heading[1]],
  )
  posts.push({ box: [sx, sz, 1.1, 0.25, yaw], top: level + h / 2 })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(prints.p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(prints.n, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(prints.uv, 2))
  g.setIndex(prints.i)
  return { batch: b, prints: g, posts, flags }
}

// Plastic with the soft dark patch a board leaves under itself. The piste
// draws its own for a rider on the snow.
function deckPlastic(map, foot) {
  const material = new T.MeshLambertNodeMaterial({ map })
  const d = positionWorld.xz.sub(foot.place)
  const along = d.dot(foot.heading),
    across = d.dot(vec2(foot.heading.y, foot.heading.x.negate()))
  const gap = vec2(along.div(0.92), across.div(0.3)).length()
  const shade = gap.smoothstep(0.35, 1.25).oneMinus().mul(foot.strength).mul(0.42)
  material.colorNode = texture(map).rgb.mul(shade.oneMinus())
  return material
}

// Build the box on the finished piste. Call it after snowpark() and before
// the game reads terrain.height: lookups made later include the ramp.
export function parkBox(view, atlas, world, { site = boxSite, size = boxSize, now } = {}) {
  const { terrain, scene } = view
  const ground = terrain.height
  const line = parkRun(atlas.runs, site.run)
  const shape = boxShape(line, ground, site, size)
  const ride = boxRide(shape, { now })
  const { batch, prints, posts, flags } = boxModel(shape, ground)
  const root = group(scene)
  root.name = 'ParkBox'
  root.visible = false
  mesh(rampMesh(shape, ground), rampSnow(terrain.surface, terrain.grain), root).name = 'BoxRamp'
  mesh(batch.geom(), solid, root).name = 'BoxFrame'
  const foot = {
    place: uniform(new T.Vector2()),
    heading: uniform(new T.Vector2(0, 1)),
    strength: uniform(0),
  }
  prints.computeBoundingSphere()
  // Lazily paint & upload the 2048x512 printed deck sheet when approaching or
  // looking toward the box so Sestriere boot avoids 5.3 MB VRAM & upload cost.
  const printsMesh = mesh(prints, new T.MeshLambertNodeMaterial(), root)
  printsMesh.name = 'BoxPrints'
  let printsReady = false
  const camFwd = new T.Vector3()
  const { camera } = view
  function ensurePrints() {
    if (printsReady) return
    printsReady = true
    const mat = deckPlastic(printedSheet(shape), foot)
    printsMesh.material.dispose()
    printsMesh.material = mat
  }
  world.laneBoxes.push(...shape.keepOut)
  terrain.height = shape.height
  // The contact shadow measures its gap from the survey. On the deck it moves
  // from the snow to the plastic.
  const focus = terrain.focus,
    spot = new T.Vector3()
  terrain.focus = (p, kind, heading, ...rest) => {
    const deck = shape.deck(p.x, p.z)
    const gap = deck === null ? Infinity : p.y - deck - pisteThickness
    const on = gap > -boxFeel.step && gap < 2
    foot.strength.value = on && kind !== 'none' && kind !== 'seat' ? clamp(1.05 - 2 * gap) : 0
    if (on) {
      foot.place.value.set(p.x, p.z)
      foot.heading.value.set(Math.sin(heading), Math.cos(heading))
    }
    spot.copy(p)
    spot.y -= shape.lift(p.x, p.z)
    focus(spot, on && gap < 0.3 ? 'none' : kind, heading, ...rest)
  }
  const middle = shape.place(size.length / 2)
  const allPosts = posts.map((o) => o.box)
  let minTop = Infinity
  for (let i = 0; i < posts.length; i++) if (posts[i].top < minTop) minTop = posts[i].top
  const airPosts = []
  return {
    shape,
    ride,
    height: shape.height,
    flags,
    // Posts near the rider's altitude, for contacts and for the cameras.
    boxes(air) {
      if (air < minTop) return allPosts
      airPosts.length = 0
      for (let i = 0; i < posts.length; i++) {
        if (air < posts[i].top) airPosts.push(posts[i].box)
      }
      return airPosts
    },
    update(p) {
      const d = distance(p, middle)
      const visible = d < 620
      root.visible = visible
      if (!printsReady && visible) {
        if (d < 380 || !camera) {
          ensurePrints()
        } else if (camera.position.lengthSq() > 0) {
          camera.getWorldDirection(camFwd)
          const dx = middle[0] - camera.position.x,
            dz = middle[1] - camera.position.z
          const dist = Math.hypot(dx, dz)
          if (dist <= 60 || (dx * camFwd.x + dz * camFwd.z + 60) / dist > -0.35) ensurePrints()
        }
      }
    },
  }
}
