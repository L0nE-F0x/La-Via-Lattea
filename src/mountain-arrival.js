import { asphalt, equipment, faceUV, grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  float,
  mix as blend,
  positionLocal,
  positionWorld,
  texture,
  vec3,
} from 'three/tsl'
import { arrivalMouths, arrivalRoute } from './arrival-route.js'
import { villageSurface } from './base-ground.js'
import { Batch, clamp, disposeGroup, group, label, mesh, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { at, bearing, distance, nearest, point, prepare, smoothRoad, wrap } from './routes.js'

// The SP23 from above Pattemouche, past Borgata, up to the pass at Sestriere.
// Route © OpenStreetMap contributors, ODbL 1.0. See arrival-route.js.
// The terrain grid stays as surveyed. Where the hillside falls away across
// the road, the pavement sits on a shelf with a stone wall on the low side.
// Width, crossfall, walls and roadside furniture are fitted for the game.
const step = 2 // metres between rows of the mesh
const halfRoad = 3.6
const halfBend = 4.3 // hairpins are wider
const halfCar = 1.035
const clearance = 0.05
const steepest = 0.07 // crossfall
const climb = 0.11 // along the road
const reach = 4 // furthest sideways move on to the surveyed bench
const chunk = 100 // rows per mesh, so far bends can be culled
const white = 0xfafaff
const red = 0xdb3014
const navy = 0x112638
const steel = 0x8d99a5

// Triangular window. Keeps the ends where they are.
function average(values, rows) {
  if (!rows) return values.slice()
  const n = values.length
  return values.map((_, i) => {
    let sum = 0,
      total = 0
    for (let j = -rows; j <= rows; j++) {
      const w = rows + 1 - Math.abs(j)
      sum += values[clamp(i + j, 0, n - 1)] * w
      total += w
    }
    return sum / total
  })
}
function averageLine(points, rows) {
  const xs = average(
      points.map((p) => p[0]),
      rows,
    ),
    zs = average(
      points.map((p) => p[1]),
      rows,
    )
  const last = points.length - 1
  return points.map((p, i) => (i && i < last ? [xs[i], zs[i]] : p.slice()))
}
function resample(line, gap) {
  const n = Math.ceil(line.len / gap)
  return Array.from({ length: n + 1 }, (_, i) => at(line, (line.len * i) / n))
}

// Distance from a point to a building footprint.
function wallGap([x, z], [a, b, w, d, r]) {
  const c = Math.cos(r),
    s = Math.sin(r),
    u = x - a,
    v = z - b
  return Math.hypot(
    Math.max(0, Math.abs(c * u - s * v) - w / 2),
    Math.max(0, Math.abs(s * u + c * v) - d / 2),
  )
}

// The mapped line is good to a few metres, the road bench in the elevation
// grid is about as wide. Slide each row sideways to where the ground is most
// nearly level, and change the shift gently from one row to the next.
function benchShift(height, line, buildings) {
  const west = Math.min(...line.p.map((p) => p[0])) - 60,
    east = Math.max(...line.p.map((p) => p[0])) + 60,
    north = Math.min(...line.p.map((p) => p[1])) - 60,
    south = Math.max(...line.p.map((p) => p[1])) + 60
  const local = buildings.filter(([x, z]) => x > west && x < east && z > north && z < south)

  const gap = 12,
    n = Math.ceil(line.len / gap),
    options = 2 * reach * 2 + 1
  const shift = (k) => k / 2 - reach
  let cost = Array(options).fill(0)
  const from = []
  for (let i = 0; i <= n; i++) {
    const s = (line.len * i) / n,
      p = at(line, s),
      yaw = bearing(at(line, s - 5), at(line, s + 5)) + Math.PI / 2
    const ground = Array.from({ length: 4 * (reach + 4) + 1 }, (_, j) =>
      height(...point(p, yaw, j / 2 - reach - 4)),
    )
    const free = s > 4 && line.len - s > 70
    const walls = free ? local.filter((b) => distance(b, p) < 30 + Math.hypot(b[2], b[3]) / 2) : []
    const next = [],
      back = []
    for (let k = 0; k < options; k++) {
      let low = Infinity,
        high = -Infinity
      for (let j = k; j <= k + 16; j++) {
        low = Math.min(low, ground[j])
        high = Math.max(high, ground[j])
      }
      let best = Infinity
      for (let q = Math.max(0, k - 2); q <= Math.min(options - 1, k + 2); q++) {
        const c = cost[q] + 1.1 * (k - q) ** 2
        if (c < best) {
          best = c
          back[k] = q
        }
      }
      const v = shift(k)
      // The game's houses are plain boxes. Keep the banks out of them.
      let tight = 0
      if (walls.length) {
        const q = point(p, yaw, v)
        for (const b of walls) tight += Math.max(0, 6.4 - wallGap(q, b)) ** 2
      }
      next[k] = best + (free ? high - low + 0.035 * v * v + 3 * tight : v ? 1e6 : 0)
    }
    cost = next
    from.push(back)
  }
  const out = Array(n + 1)
  let k = cost.indexOf(Math.min(...cost))
  for (let i = n; i >= 0; i--) {
    out[i] = shift(k)
    k = from[i][k]
  }
  const eased = average(out, 2)
  eased[0] = out[0]
  eased[n] = out[n]
  return (s) => {
    const f = clamp((s / line.len) * n, 0, n - 1e-6),
      i = Math.floor(f)
    return mix(eased[i], eased[i + 1], f - i)
  }
}

// Pure geometry, shared by the game and the tests. `height` is the terrain
// as the game sees it, `pass` the existing road to Montgenèvre. `steps` are
// the near terrain grids the pavement has to cover.
export function arrivalRoad(height, pass, snow = { pisteHeight: () => 0 }, steps = [1.5, 2], buildings = []) {
  const mapped = prepare({ p: smoothRoad(arrivalRoute) })
  const soft = prepare({ p: averageLine(resample(mapped, step), 3) })
  const shift = benchShift(height, soft, buildings)
  const moved = resample(soft, step).map((p, i, all) => {
    const s = (soft.len * i) / (all.length - 1)
    return point(p, bearing(at(soft, s - 5), at(soft, s + 5)) + Math.PI / 2, shift(s))
  })
  const road = prepare({
    p: resample(prepare({ p: averageLine(moved, 3) }), step),
  })
  const n = road.p.length - 1
  const gap = road.len / n
  const yaws = road.p.map((_, i) => bearing(at(road, road.s[i] - 3), at(road, road.s[i] + 3)))
  const bend = average(
    road.p.map((_, i) => {
      const a = Math.max(0, i - 3),
        b = Math.min(n, i + 3)
      return wrap(yaws[b] - yaws[a]) / ((b - a) * gap)
    }),
    3,
  )
  // Two houses pinch the road above Pattemouche. Narrow the lanes between them.
  const beside = road.p.map((p) => {
    let room = Infinity
    for (const b of buildings) {
      if (Math.abs(b[0] - p[0]) > 50 || Math.abs(b[1] - p[1]) > 50) continue
      room = Math.min(room, wallGap(p, b))
    }
    return room
  })
  const near = (values, i, rows, pick) => pick(...values.slice(Math.max(0, i - rows), i + rows + 1))
  const free = beside.map((_, i) => near(beside, i, 10, Math.min))
  const generous = average(
    bend.map((_, i) => {
      let k = 0
      for (let j = Math.max(0, i - 6); j <= Math.min(n, i + 6); j++) k = Math.max(k, Math.abs(bend[j]))
      return mix(halfRoad, halfBend, smooth(0.028, 0.055, k))
    }),
    6,
  )
  const pinch = average(
    free.map((room) => clamp(room - 0.75, 2.9, halfBend)),
    4,
  )
  const wide = generous.map((w, i) => Math.min(w, pinch[i]))

  const grids = steps.map((size) => villageSurface(height, snow, size))
  const ground = (x, z) => Math.max(...grids.map((f) => f(x, z)))
  const across = (i, v) => point(road.p[i], yaws[i] + Math.PI / 2, v)
  const offsets = Array.from({ length: 11 }, (_, j) => j / 5 - 1)
  const floor = road.p.map((_, i) => {
    const w = wide[i] + 0.2
    return offsets.map((u) => [u * w, ground(...across(i, u * w)) + clearance])
  })
  // A piste shares the bench beside Borgata. Lean further there so boards
  // meet a lip instead of a wall.
  const onPiste = average(
    road.p.map((p, i) => ([-4, 0, 4].some((v) => snow.pisteHeight(...across(i, v)) > 0) ? 1 : 0)),
    5,
  )
  const tilt = average(
    floor.map((row, i) => {
      let a = 0,
        b = 0
      for (const [v, h] of row) {
        a += v * h
        b += v * v
      }
      const most = mix(steepest, 0.1, onPiste[i])
      return clamp(a / b, -most, most)
    }),
    6,
  )
  // Lowest profile above that floor within the gradient limit.
  const least = floor.map((row, i) => Math.max(...row.map(([v, h]) => h - tilt[i] * v)))
  const limited = least.slice()
  for (let i = 1; i <= n; i++) limited[i] = Math.max(limited[i], limited[i - 1] - climb * gap)
  for (let i = n - 1; i >= 0; i--) limited[i] = Math.max(limited[i], limited[i + 1] - climb * gap)
  const eased = average(limited, 8)
  // Make up what the easing took off the crests.
  const short = least.map((h, i) => Math.max(0, h - eased[i]))
  const widest = short.map((_, i) => Math.max(...short.slice(Math.max(0, i - 7), i + 8)))
  const lift = average(widest, 7)
  const level = eased.map((h, i) => h + lift[i])
  // Arrive flush with the first metres of the road to Montgenèvre.
  const join = pass.asphalt(...road.p[n])
  for (let i = 0; i <= n; i++) {
    const t = smooth(26, 1, (n - i) * gap)
    level[i] = mix(level[i], join + 0.012, t)
    tilt[i] *= 1 - t
  }

  // Each side ends in a ploughed bank on the snow or, where the hillside
  // drops away, in a low kerb on top of a wall.
  const sides = [-1, 1].map((side) => {
    const drop = average(
      road.p.map((_, i) => {
        const v = side * (wide[i] + 1)
        return level[i] + tilt[i] * v - ground(...across(i, v))
      }),
      2,
    )
    const wall = drop.map((d) => smooth(0.35, 0.85, d))
    const width = wall.map((t, i) => Math.min(mix(1.5, 1, t), Math.max(0.5, free[i] - wide[i] - 0.15)))
    const end = width.map((w, i) => {
      const v = side * (wide[i] + w)
      const snowline = ground(...across(i, v))
      return mix(snowline - 0.12, level[i] + tilt[i] * v + 0.04, wall[i])
    })
    return { side, wall, width, end }
  })

  const cell = (x) => Math.floor(x / 16)
  const bins = new Map()
  const pad = 13
  for (let i = 0; i < n; i++) {
    const [x, z] = road.p[i],
      [X, Z] = road.p[i + 1]
    for (let a = cell(Math.min(x, X) - pad); a <= cell(Math.max(x, X) + pad); a++)
      for (let b = cell(Math.min(z, Z) - pad); b <= cell(Math.max(z, Z) + pad); b++) {
        const key = a + b * 8192
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key).push(i)
      }
  }
  // Nearest point on the centre line within 13 m, or null.
  function project(x, z) {
    const bin = bins.get(cell(x) + cell(z) * 8192)
    if (!bin) return null
    let best = pad * pad,
      hit = null
    for (const i of bin) {
      const [a, b] = road.p[i],
        u = road.p[i + 1][0] - a,
        w = road.p[i + 1][1] - b,
        t = clamp(((x - a) * u + (z - b) * w) / (u * u + w * w)),
        dx = x - a - t * u,
        dz = z - b - t * w,
        d = dx * dx + dz * dz
      if (d >= best) continue
      best = d
      hit = {
        i,
        t,
        d: Math.sqrt(d),
        v: Math.sign(dx * w - dz * u) * Math.sqrt(d),
      }
    }
    if (hit) hit.s = mix(road.s[hit.i], road.s[hit.i + 1], hit.t)
    return hit
  }
  const along = (values, q) => mix(values[q.i], values[q.i + 1], q.t)
  const openings = arrivalMouths.map((p) => nearest(road, p).s)
  // Ploughed snow outside the edge line, left open at side roads.
  function windrow(s, wall) {
    let open = smooth(road.len - 22, road.len - 12, s)
    for (const m of openings) open = Math.max(open, 1 - smooth(5, 9, Math.abs(s - m)))
    return mix(0.36, 0.2, wall) * (0.86 + 0.2 * Math.sin(s * 0.83) * Math.sin(s * 0.31)) * (1 - open)
  }
  // Height across one row. Null beyond the bank.
  function section(q) {
    const edge = along(wide, q)
    const h = along(level, q) + along(tilt, q) * q.v
    if (q.d <= edge) return h
    const { width, end, wall } = sides[q.v < 0 ? 0 : 1]
    const t = (q.d - edge) / along(width, q)
    if (t > 1) return null
    return mix(h, along(end, q), smooth(0.35, 1, t)) + windrow(q.s, along(wall, q)) * Math.sin(Math.PI * t)
  }
  // One height for the mesh, tyres, headlights and camera. Past the banks
  // it returns to the snow.
  road.asphalt = (x, z) => {
    const q = project(x, z)
    return (q && section(q)) ?? ground(x, z) + 0.02
  }
  const half = (s) => {
    const f = clamp(s / gap, 0, n),
      i = Math.min(n - 1, Math.floor(f))
    return mix(wide[i], wide[i + 1], f - i)
  }
  road.half = half
  // The same height by row, for the mesh and everything fixed to the road.
  const rowHeight = (i, v) =>
    section({
      i: Math.min(i, n - 1),
      t: i < n ? 0 : 1,
      v,
      d: Math.abs(v),
      s: road.s[i],
    })
  // Only the road itself changes the floor for somebody on foot.
  const walk = (x, z) => {
    const q = project(x, z),
      h = q && section(q)
    return h == null ? height(x, z) : Math.max(h, height(x, z))
  }
  const row = (s) => clamp(Math.round(s / gap), 0, n)
  return {
    road,
    mapped,
    level,
    tilt,
    wide,
    pinch,
    sides,
    yaws,
    bend,
    gap,
    half,
    row,
    rowHeight,
    openings,
    project,
    ground,
    across,
    walk,
  }
}

const lateral = [1, 0.62, 0.3] // of the bank, outwards in
const columns = 2 * lateral.length + 9

function surfaceGeometry(street, from, to) {
  const { road, wide, sides, across, rowHeight } = street
  const pos = [],
    stripe = [],
    verge = [],
    station = [],
    idx = []
  for (let i = from; i <= to; i++) {
    const w = wide[i],
      [left, right] = sides
    const row = []
    for (const t of lateral) row.push(-w - left.width[i] * t)
    for (let j = 0; j <= 8; j++) row.push(w * (j / 4 - 1))
    for (const t of lateral.toReversed()) row.push(w + right.width[i] * t)
    for (const [j, v] of row.entries()) {
      const [x, z] = across(i, v)
      // Rounding can put the outermost vertex just past the bank.
      const outer = j === 0 ? left.end[i] : j === columns - 1 ? right.end[i] : undefined
      pos.push(x, outer ?? rowHeight(i, v), z)
      stripe.push(v)
      verge.push(Math.abs(v) - w)
      station.push(road.s[i])
      const k = (i - from) * columns + j
      if (i > from && j) idx.push(k - columns - 1, k - 1, k - columns, k - columns, k - 1, k)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  for (const [name, data, size] of [
    ['position', pos, 3],
    ['stripe', stripe, 1],
    ['verge', verge, 1],
    ['station', station, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.computeVertexNormals()
  return g
}

// Dressed stone under the low edge of the shelf.
function wallGeometry(street, from, to) {
  const { road, wide, sides, across, ground } = street
  const pos = [],
    normal = [],
    idx = []
  for (const { side, width, end, wall } of sides) {
    let open = false
    for (let i = from; i <= to; i++) {
      const v = side * (wide[i] + width[i])
      const [x, z] = across(i, v)
      const foot = ground(x, z)
      if (wall[i] < 0.02 || end[i] - foot < 0.03) {
        open = false
        continue
      }
      const [a, b] = across(i, v + side * 0.16)
      const k = pos.length / 3
      // A slight batter, sunk well into the snow on coarser grids too.
      pos.push(x, end[i] + 0.01, z, a, Math.min(foot, ground(a, b)) - 0.9, b)
      for (let j = 0; j < 2; j++) normal.push((a - x) / 0.16, 0.1, (b - z) / 0.16)
      if (open) {
        if (side > 0) idx.push(k - 2, k, k - 1, k, k + 1, k - 1)
        else idx.push(k - 2, k - 1, k, k, k - 1, k + 1)
      }
      open = true
    }
  }
  if (!idx.length) return null
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  return g
}

// The outer terrain rings are too coarse to follow a road bench. Raise the
// distant pavement a little so the hillside does not break through it.
function settled() {
  const range = positionWorld.distance(cameraPosition)
  const rise = range.smoothstep(80, 190).mul(0.22).add(range.smoothstep(640, 1300).mul(2.4))
  return positionLocal.add(vec3(0, rise, 0))
}

// Salted asphalt with slush between the wheels, the same family as the pass.
// The paint is part of the surface, so it never floats or flickers.
function roadMaterial(grain) {
  const material = new T.MeshLambertNodeMaterial()
  const sample = (scale) => (grain ? texture(grain, positionWorld.xz.div(scale)) : vec3(0.5))
  const slush = sample(35).r,
    grit = sample(4.5).g
  const v = attribute('stripe', 'float'),
    st = v.abs(),
    verge = attribute('verge', 'float'),
    s = attribute('station', 'float')
  const grooves = st.sub(1.75).abs().sub(0.73).abs().smoothstep(0.02, 0.45)
  const lane = vec3(0.096, 0.109, 0.134)
    .mul(slush.add(0.51))
    .mul(grit.mul(0.58).add(grooves.mul(0.52)).add(0.48))
  const dash = s.mod(12).lessThan(4.5).select(float(1), float(0))
  const middle = st.smoothstep(0.05, 0.085).oneMinus().mul(dash)
  const border = verge.add(0.24).abs().smoothstep(0.05, 0.09).oneMinus()
  const worn = grit.smoothstep(0.2, 0.62).mul(0.45).add(0.5)
  const painted = blend(lane, vec3(0.78, 0.79, 0.77), middle.max(border).mul(worn))
  const shoulder = verge.add(slush.mul(0.36)).add(grit.mul(0.2)).smoothstep(0.1, 0.5)
  const ploughed = vec3(0.83, 0.87, 0.93).mul(grit.mul(0.3).add(float(0.8)))
  material.colorNode = blend(painted, ploughed, shoulder)
  asphalt(material, shoulder)
  material.positionNode = settled()
  return material
}

function stoneMaterial(grain) {
  const material = new T.MeshLambertNodeMaterial()
  const w = positionWorld
  const sample = (scale) => (grain ? texture(grain, w.xz.add(w.y.mul(1.7)).div(scale)) : vec3(0.5))
  // Uneven courses about 35 cm high with snow caught in the joints.
  const course = w.y.add(sample(2.7).r.mul(0.12)).div(0.35).fract().sub(0.5).abs()
  const joint = course.smoothstep(0.4, 0.49)
  const face = blend(vec3(0.15, 0.145, 0.14), vec3(0.34, 0.32, 0.295), sample(1.3).g)
  material.colorNode = blend(face, vec3(0.5, 0.53, 0.58), joint.mul(0.5))
  material.positionNode = settled()
  return relief(material, faceUV().div(1.8), grainTile.rock, 1.05)
}

export function createMountainArrival(view, atlas, world) {
  const { scene, terrain } = view
  const street = arrivalRoad(
    terrain.height,
    world.road,
    world.snow,
    terrain.nearStep ? [terrain.nearStep] : undefined,
    world.roadSurvey ?? world.buildings,
  )
  const { road, wide, pinch, sides, bend, yaws, gap, half, row, rowHeight, openings, project, walk, across } =
    street
  const last = road.p.length - 1
  const root = group(scene)
  root.name = 'MountainArrival'
  const asphalt = roadMaterial(terrain.grain),
    stone = stoneMaterial(terrain.grain),
    iron = equipment('metal', 0.49, 0.29, 0.87)

  // Safe speed in m/s from the bends, with room to brake before each one.
  const cruise = 20
  const pace = bend.map((_, i) => {
    const k = Math.max(1e-4, ...bend.slice(Math.max(0, i - 4), i + 5).map(Math.abs))
    return clamp(Math.sqrt(4.5 / k), 7.5, cruise)
  })
  for (let i = last - 1; i >= 0; i--) pace[i] = Math.min(pace[i], Math.sqrt(pace[i + 1] ** 2 + 2 * 4 * gap))
  const speedLimit = (s) => pace[row(s)]
  // Keep every wheel on the pavement with a hand's width to spare.
  const limit = (s) => half(s) - halfCar - 0.22
  const closed = (s) => openings.every((m) => Math.abs(s - m) > 7) && s < road.len - 24

  // Posts near the player. The whole list would cost every contact test.
  const furniture = [],
    posts = []
  // Distance from the centre line to something standing on the bank. The
  // bank is narrower beside a house or on top of a wall.
  const verge = (side, i, out) => side.side * (wide[i] + Math.min(out, side.width[i] * 0.85))
  function steelRail(b, from, to) {
    for (const edge of sides) {
      const { side, wall } = edge
      // First vertex of the previous row. Posts add their own in between.
      let open = -1
      for (let i = from; i <= to; i++) {
        if (wall[i] < 0.5 || pinch[i] < halfRoad || !closed(road.s[i])) {
          open = -1
          continue
        }
        const v = verge(edge, i, 0.6)
        const [x, z] = across(i, v),
          y = rowHeight(i, v)
        if (i % 2 === 0 && i < to) {
          const [a, c] = across(i, v + side * 0.06)
          b.box(steel, a, y + 0.2, c, 0.09, 1.04, 0.09, 0, yaws[i])
          furniture.push([a, c, 0.1, gap * 2, yaws[i]])
        }
        const k = b.p.length / 3
        const c = new T.Color(steel)
        const u = -side * Math.cos(yaws[i]),
          w = side * Math.sin(yaws[i])
        for (const [h, out, up] of [
          [0.42, 0, -0.5],
          [0.5, 0.05, -0.2],
          [0.57, 0, 0.1],
          [0.64, 0.05, 0.3],
          [0.72, 0, 0.6],
        ]) {
          b.p.push(x + u * out, y + h, z + w * out)
          b.n.push(u, up, w)
          b.c.push(c.r, c.g, c.b)
        }
        if (open >= 0)
          for (let j = 0; j < 4; j++) b.i.push(open + j, k + j, open + j + 1, open + j + 1, k + j, k + j + 1)
        open = k
      }
    }
  }
  function markers(b, from, to) {
    for (let i = from; i < to; i++) {
      const s = road.s[i]
      if (!closed(s) || pinch[i] < halfRoad) continue
      // Snow poles on the banks every 36 m.
      if (i % 18 === 6)
        for (const edge of sides) {
          if (edge.wall[i] >= 0.5) continue
          const v = verge(edge, i, 0.95)
          const [x, z] = across(i, v),
            y = rowHeight(i, v)
          furniture.push([x, z, 0.09, 0.09, yaws[i]])
          b.line(red, x, y - 0.4, z, x, y + 1.7, z, 0.034, 0.034, 8)
          b.line(white, x, y + 1.2, z, x, y + 1.46, z, 0.039, 0.039, 8)
        }
      // Chevrons around the outside of the hairpins.
      if (i % 5 === 2 && Math.abs(bend[i]) > 0.042) {
        const inward = Math.sign(bend[i]),
          v = verge(sides[inward > 0 ? 0 : 1], i, 1.02)
        const [x, z] = across(i, v),
          y = rowHeight(i, v),
          face = yaws[i] + (inward * Math.PI) / 2
        furniture.push([x, z, 0.62, 0.1, face])
        b.line(navy, x, y - 0.5, z, x, y + 1.3, z, 0.035, 0.035, 8)
        const [a, c] = point([x, z], face, 0.05)
        b.box(white, a, y + 1.22, c, 0.62, 0.62, 0.03, 0, face)
        // The same mark reads along the bend from both directions.
        const [e, f] = point([x, z], face, 0.075)
        for (const t of [-1, 1]) b.box(navy, e, y + 1.22 + t * 0.12, f, 0.13, 0.36, 0.02, 0, face, t * 0.72)
      }
    }
  }
  const parts = []
  for (let from = 0; from < last; from += chunk) {
    const to = Math.min(last, from + chunk)
    const part = group(root)
    const surface = mesh(surfaceGeometry(street, from, to), asphalt, part)
    surface.name = 'SP23'
    surface.castShadow = false
    // The far-field rise happens on the GPU.
    surface.geometry.computeBoundingSphere()
    surface.geometry.boundingSphere.radius += 3
    const masonry = wallGeometry(street, from, to)
    if (masonry) {
      const m = mesh(masonry, stone, part)
      m.name = 'SP23 walls'
      m.castShadow = false
      masonry.computeBoundingSphere()
      masonry.boundingSphere.radius += 3
    }
    const b = new Batch()
    steelRail(b, from, to)
    markers(b, from, to)
    const detail = group(part)
    if (b.i.length) mesh(b.geom(), iron, detail).name = 'SP23 roadside'
    parts.push({
      part,
      detail,
      middle: at(road, road.s[from] + (chunk * gap) / 2),
    })
  }

  // Place names on the right-hand bank, facing uphill traffic.
  const signs = []
  function placeName(text, s) {
    const i = row(s),
      v = -(wide[i] + 1.5),
      face = yaws[i] + Math.PI
    const [x, z] = across(i, v),
      y = Math.max(terrain.height(x, z), street.ground(x, z)),
      top = rowHeight(i, -wide[i]) + 1.95
    const b = new Batch()
    for (const u of [-0.62, 0.62]) {
      const [a, c] = point([x, z], face + Math.PI / 2, u)
      b.line(navy, a, Math.min(y, terrain.height(a, c)) - 0.5, c, a, top + 0.2, c, 0.035, 0.035, 8)
    }
    b.box(white, x, top, z, 1.56, 0.42, 0.04, 0, face)
    const board = group(parts[Math.min(parts.length - 1, Math.floor(i / chunk))].detail)
    mesh(b.geom(), iron, board).name = text
    if (typeof document !== 'undefined') {
      const ink = label(text, '#f4f2ea', '#16181c')
      ink.side = T.FrontSide
      const plate = mesh(new T.PlaneGeometry(1.48, 0.278), ink, board, ...[x, top, z])
      plate.position.x += Math.sin(face) * 0.026
      plate.position.z += Math.cos(face) * 0.026
      plate.rotation.y = face
      plate.castShadow = false
    }
    furniture.push([x, z, 1.56, 0.12, face])
    signs.push({ text, s, p: [x, z] })
  }
  const borgata = nearest(road, atlas.areas[1].p).s
  placeName('SESTRIERE 5', 60)
  placeName('BORGATA', borgata - 245)
  placeName('SESTRIERE', nearest(road, [309, -194]).s)
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })

  // Keep trunks off the road and their branches out of the chase camera.
  const clear = (x, z) => {
    const q = project(x, z)
    return !!q && q.d < along(q) + 5
  }
  const along = (q) => mix(wide[q.i], wide[q.i + 1], q.t)
  const wooded = terrain.forestClear
  terrain.forestClear = (x, z) => clear(x, z) || !!wooded?.(x, z)

  // Park in the right-hand lane. The driver steps out on to snow beside it.
  function stop(s, side = -1) {
    const i = row(s),
      yaw = yaws[i]
    const car = point(at(road, s), yaw + Math.PI / 2, -Math.min(1.75, limit(s)))
    const spot = across(i, side * (wide[i] + sides[side < 0 ? 0 : 1].width[i] + 0.9))
    return { p: spot, yaw: bearing(spot, car), car: { p: car, yaw, s } }
  }
  let seen = null
  function update(p) {
    if (seen && distance(p, seen) < 25) return
    seen = p.slice()
    for (const { part, detail, middle } of parts) {
      const d = distance(p, middle)
      part.visible = d < 2600
      detail.visible = d < 520
    }
    posts.length = 0
    for (const box of furniture) if (distance(box, p) < 125) posts.push(box)
  }
  return {
    road,
    name: 'SP23 · Colle di Sestriere',
    note: 'Up past Borgata to Sestriere',
    start: stop(14, 1),
    end: stop(road.len - 16, -1),
    // A shorter drive can begin anywhere, for example `startAt(stages[1].s)`.
    stages: [
      { name: 'Above Pattemouche', s: 14 },
      { name: 'Borgata', s: borgata },
    ],
    startAt: (s) => stop(s, 1),
    cruise,
    lane: -1.75,
    limit,
    speedLimit,
    walk,
    clear,
    posts,
    signs,
    group: root,
    update,
    dispose() {
      disposeGroup(root)
      root.removeFromParent()
      for (const m of [asphalt, stone, iron]) m.dispose()
    },
  }
}
