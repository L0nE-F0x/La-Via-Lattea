import { asphalt } from './surface-detail.js'
import * as T from 'three/webgpu'
import { attribute, float, mix as blend, positionWorld, texture, vec3 } from 'three/tsl'
import { villageSurface } from './base-ground.js'
import { Batch, clamp, disposeGroup, group, label, mesh, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { at, bearing, distance, nearest, point, prepare, smoothRoad } from './routes.js'

import { viaFraiteve } from './town-survey.js'
export { viaFraiteve }

// Game fit, not survey: metres from the SP23, sideways shift of the centre
// line and half the paved width. The usable gap between the two surveyed rows
// narrows uphill of the turn onto Via Portici.
const fit = [
  [0, 0, 2.75],
  [18, 0, 2.75],
  [23, -0.2, 2.4],
  [30, -1.25, 1.95],
  [35, -1.35, 1.95],
  [42, -1.1, 2.28],
  [54, -1.1, 2.28],
  [69, -1.1, 2.28],
  [75, -1.1, 2.28],
  [83, -1.12, 2.04],
  [91, -1.16, 1.98],
  [97, -1.05, 2.08],
  [108, -0.47, 2.22],
  [124, -0.15, 2.55],
  [141, 0, 2.75],
  [260, 0, 2.75],
]
// The car stops here, on the shelf above the cut for the SP23. The last few
// metres down to the pass are drawn but not driven.
const giveWay = 20
// The surface itself carries on to meet the edge of the SP23.
const mouth = 5
const halfCar = 1.035
const clearance = 0.05
const steepest = 0.07 // crossfall
const climb = 0.115 // along the street
const snowWhite = 0xfafaff
const navy = 0x112638
const red = 0xdb3014

function fitted(s, k) {
  let i = 1
  while (i < fit.length - 1 && fit[i][0] < s) i++
  const a = fit[i - 1],
    b = fit[i]
  return mix(a[k], b[k], smooth(a[0], b[0], s))
}

function average(values, reach) {
  return values.map((_, i) => {
    let sum = 0,
      total = 0
    for (let j = -reach; j <= reach; j++) {
      const w = reach + 1 - Math.abs(j)
      sum += values[clamp(i + j, 0, values.length - 1)] * w
      total += w
    }
    return sum / total
  })
}

// Pure geometry, shared by the game and the tests. `height` is the terrain
// as the game sees it, `pass` the existing road to Montgenèvre.
export function streetRoad(height, pass, snow = { pisteHeight: () => 0 }) {
  const survey = prepare({ p: smoothRoad(viaFraiteve.nodes.map(([, x, z]) => [x, z])) })
  // One-metre centre line from the north end down to the SP23.
  const count = Math.round(survey.len - mouth)
  const raw = Array.from({ length: count + 1 }, (_, i) => {
    const s = mix(survey.len, mouth, i / count)
    const yaw = bearing(at(survey, s - 4), at(survey, s + 4))
    return point(at(survey, s), yaw + Math.PI / 2, fitted(s, 1))
  })
  const xs = average(
      raw.map((p) => p[0]),
      3,
    ),
    zs = average(
      raw.map((p) => p[1]),
      3,
    )
  const full = prepare({ p: raw.map((p, i) => (i && i < count ? [xs[i], zs[i]] : p)) })
  const surveyed = (s) => mix(survey.len, mouth, clamp(s / full.len))
  const half = (s) => fitted(surveyed(s), 2)
  // The part a car may use ends at the give-way line.
  const len = full.len * ((survey.len - giveWay) / (survey.len - mouth))
  const road = prepare({ p: [...full.p.filter((_, i) => full.s[i] < len - 0.01), at(full, len)] })

  // The ground as drawn by the near terrain ring on desktop and on touch.
  const desktop = villageSurface(height, snow, 1.5),
    touch = villageSurface(height, snow, 2)
  const ground = (x, z) => Math.max(desktop(x, z), touch(x, z))

  const yaws = full.p.map((_, i) => bearing(at(full, full.s[i] - 3), at(full, full.s[i] + 3)))
  const across = (i, v) => point(full.p[i], yaws[i] + Math.PI / 2, v)
  const offsets = Array.from({ length: 13 }, (_, j) => j / 6 - 1)
  const floor = full.p.map((_, i) => {
    const w = half(full.s[i]) + 0.15
    return offsets.map((u) => [u * w, ground(...across(i, u * w)) + clearance])
  })
  // Follow the hillside with a gentle crossfall, then raise the street just
  // enough for snow on the uphill side not to come through.
  const tilt = average(
    floor.map((row, i) => {
      // Lean further into the cut beside the SP23.
      const most = mix(steepest, 0.1, smooth(full.len - 28, full.len - 14, full.s[i]))
      let a = 0,
        b = 0
      for (const [v, h] of row) {
        a += v * h
        b += v * v
      }
      return clamp(a / b, -most, most)
    }),
    6,
  )
  // The lowest profile above that floor within the gradient limit. The cut
  // beside the SP23 falls away faster than a street could.
  const least = floor.map((row, i) => Math.max(...row.map(([v, h]) => h - tilt[i] * v)))
  const gap = full.len / count
  const limited = least.slice()
  for (let i = 1; i <= count; i++) limited[i] = Math.max(limited[i], limited[i - 1] - climb * gap)
  for (let i = count - 1; i >= 0; i--) limited[i] = Math.max(limited[i], limited[i + 1] - climb * gap)
  const eased = average(limited, 5)
  // Make up what the easing took off the crests.
  const short = least.map((h, i) => Math.max(0, h - eased[i]))
  const widest = short.map((_, i) => Math.max(...short.slice(Math.max(0, i - 5), i + 6)))
  const lift = average(widest, 4)
  const level = eased.map((h, i) => h + lift[i])

  // Project on to the centre line. Scan every eighth metre, then refine.
  function project(x, z) {
    let best = Infinity,
      near = 0
    for (let i = 0; i <= count; i += 8) {
      const d = (full.p[i][0] - x) ** 2 + (full.p[i][1] - z) ** 2
      if (d < best) {
        best = d
        near = i
      }
    }
    best = Infinity
    const hit = { i: 0, t: 0, d: 0, v: 0 }
    for (let i = Math.max(0, near - 9); i < Math.min(count, near + 9); i++) {
      const [a, b] = full.p[i],
        u = full.p[i + 1][0] - a,
        w = full.p[i + 1][1] - b,
        t = clamp(((x - a) * u + (z - b) * w) / (u * u + w * w))
      const dx = x - a - t * u,
        dz = z - b - t * w
      const d = dx * dx + dz * dz
      if (d >= best) continue
      best = d
      hit.i = i
      hit.t = t
      hit.v = Math.sign(dx * w - dz * u) * Math.sqrt(d)
    }
    hit.d = Math.sqrt(best)
    hit.s = mix(full.s[hit.i], full.s[hit.i + 1], hit.t)
    return hit
  }
  const box = full.p.reduce(
    ([w, e, n, s], [x, z]) => [Math.min(w, x), Math.max(e, x), Math.min(n, z), Math.max(s, z)],
    [Infinity, -Infinity, Infinity, -Infinity],
  )
  const outside = (x, z) => x < box[0] - 8 || x > box[1] + 8 || z < box[2] - 8 || z > box[3] + 8
  // The ploughed bank tapers where a wall leaves it less room.
  const bank = (s) => mix(0.45, 1.5, smooth(1.95, 2.75, half(s)))
  function plane(q) {
    return mix(level[q.i], level[q.i + 1], q.t) + mix(tilt[q.i], tilt[q.i + 1], q.t) * q.v
  }
  // One height for the mesh, tyres, headlights and camera. Past the banks
  // it returns to the snow.
  road.asphalt = (x, z) => {
    const base = ground(x, z) + 0.02
    if (outside(x, z)) return base
    const q = project(x, z)
    const edge = half(q.s),
      width = bank(q.s)
    if (q.d >= edge + width) return base
    let h = plane(q)
    if (q.d > edge) {
      // Pile the ploughed snow outside the kerb line. It stays off the
      // carriageway and leaves the junction open.
      const t = (q.d - edge) / width
      const uneven = 0.82 + 0.28 * Math.sin(q.s * 0.91 + Math.sign(q.v)) * Math.sin(q.s * 0.37)
      const open = smooth(full.len - 10, full.len - 4, q.s)
      h = mix(h, base, smooth(0, 1, t)) + 0.24 * width * Math.sin(Math.PI * t) ** 2 * uneven * (1 - open)
    }
    // Run out flush over the shoulder of the SP23 and tuck the skewed end
    // under its lanes, so the traffic keeps its own pavement.
    if (q.s > full.len - 18) {
      const d = nearest(pass, [x, z]).d
      if (d < 13) h = mix(pass.asphalt(x, z) + mix(-0.05, 0.02, smooth(3.2, 3.7, d)), h, smooth(5, 13, d))
    }
    return h
  }
  road.half = half
  // Only the raised pavement changes the floor for somebody on foot.
  const walk = (x, z) => {
    if (outside(x, z)) return height(x, z)
    const q = project(x, z)
    return q.d < half(q.s) + bank(q.s) ? road.asphalt(x, z) : height(x, z)
  }
  return { road, full, half, bank, project, walk, ground, across, yaws }
}

// Rows of vertices across the street: bank, kerb line, two wheel tracks.
function surfaceMesh(street, material, owner) {
  const { full, half, bank, road, across, ground } = street
  const pos = [],
    stripe = [],
    verge = [],
    idx = []
  const columns = 15
  for (let i = 0; i < full.p.length; i++) {
    const s = full.s[i],
      w = half(s),
      b = bank(s)
    const lateral = [-w - b, -w - b * 0.55, -w - b * 0.25]
    for (let j = 0; j <= 8; j++) lateral.push(w * (j / 4 - 1))
    lateral.push(w + b * 0.25, w + b * 0.55, w + b)
    for (const [j, v] of lateral.entries()) {
      const [x, z] = across(i, v)
      const outer = j === 0 || j === columns - 1
      let h = road.asphalt(x, z)
      if (outer) h = Math.min(h, ground(x, z)) - 0.12
      pos.push(x, h, z)
      stripe.push(v)
      verge.push(Math.abs(v) - w)
      const k = i * columns + j
      if (i && j) idx.push(k - columns - 1, k - 1, k - columns, k - columns, k - 1, k)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('stripe', new T.Float32BufferAttribute(stripe, 1))
  g.setAttribute('verge', new T.Float32BufferAttribute(verge, 1))
  g.computeVertexNormals()
  const m = mesh(g, material, owner)
  m.name = 'Via Fraiteve'
  m.castShadow = false
  return m
}

// Salted asphalt with slush between the wheels, the same family as the pass.
function streetMaterial(grain) {
  const material = new T.MeshLambertNodeMaterial()
  const sample = (scale) => (grain ? texture(grain, positionWorld.xz.div(scale)) : vec3(0.5))
  const slush = sample(31).g,
    grit = sample(4.1).g
  const st = attribute('stripe', 'float').abs()
  const grooves = st.sub(0.86).abs().smoothstep(0.12, 0.62)
  const lane = vec3(0.096, 0.109, 0.134)
    .mul(slush.add(0.51))
    .mul(grit.mul(0.58).add(grooves.mul(0.56)).add(0.48))
  const shoulder = attribute('verge', 'float').add(slush.mul(0.7)).add(grit.mul(0.22)).smoothstep(-0.16, 0.42)
  const ploughed = vec3(0.83, 0.87, 0.93).mul(grit.mul(0.3).add(float(0.8)))
  material.colorNode = blend(lane, ploughed, shoulder)
  asphalt(material, shoulder)
  return material
}

export function createTownDrive(view, atlas, world) {
  const { scene, terrain } = view
  const street = streetRoad(terrain.height, world.road, world.snow)
  const { road, full, half, bank, project, walk } = street
  const root = group(scene)
  root.name = 'TownDrive'
  surfaceMesh(street, streetMaterial(terrain.grain), root)

  const place = (s, v) => {
    const yaw = bearing(at(road, s - 3), at(road, s + 3))
    return { p: point(at(road, s), yaw + Math.PI / 2, v), yaw }
  }
  // Keep every wheel on the pavement with a hand's width to spare.
  const limit = (s) => half(clamp(s, 0, road.len)) - halfCar - 0.12

  const detail = new Batch()
  const posts = []
  for (let s = 9; s < road.len - 4; s += 18) {
    // No marker poles in the narrow passage between the shops.
    if (half(s) < 2.7 || s < 62 || Math.abs(s - 89) < 8) continue
    for (const side of [-1, 1]) {
      const { p, yaw } = place(s, side * (half(s) + bank(s) * 0.62))
      const [x, z] = p,
        y = road.asphalt(x, z)
      posts.push([x, z, 0.09, 0.09, yaw])
      detail.line(red, x, y - 0.3, z, x, y + 1.55, z, 0.034, 0.034, 8)
      detail.line(snowWhite, x, y + 1.12, z, x, y + 1.36, z, 0.039, 0.039, 8)
    }
  }
  // A row of give-way triangles points at the driver arriving at the SP23.
  const tooth = new T.BufferGeometry()
  tooth.setAttribute('position', new T.Float32BufferAttribute([-0.2, 0, 0.3, 0.2, 0, 0.3, 0, 0, -0.3], 3))
  tooth.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  const line = full.len - (giveWay - mouth) + 3.2
  const lineYaw = bearing(at(full, line - 2), at(full, line + 2))
  const turnTooth = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), lineYaw)
  for (let v = -2; v <= 2.01; v += 0.8) {
    const [x, z] = point(at(full, line), lineYaw + Math.PI / 2, v)
    detail.add(tooth, snowWhite, x, road.asphalt(x, z) + 0.022, z, 1, 1, 1, turnTooth)
  }
  tooth.dispose()
  // Street name on a low post behind the bank, facing the junction.
  const signAt = place(road.len - 8, -(half(road.len - 8) + bank(road.len - 8) + 0.35))
  const signYaw = signAt.yaw
  const [sx, sz] = signAt.p,
    sy = terrain.height(sx, sz)
  for (const u of [-0.62, 0.62]) {
    const [x, z] = point(signAt.p, signYaw + Math.PI / 2, u)
    detail.line(navy, x, sy - 0.4, z, x, sy + 2.05, z, 0.035, 0.035, 8)
  }
  detail.box(snowWhite, sx, sy + 1.86, sz, 1.5, 0.36, 0.05, 0, signYaw)
  detail.bake(root).name = 'Via Fraiteve details'
  if (typeof document !== 'undefined') {
    const name = label('VIA FRAITEVE', '#f4f2ea', '#1d3157')
    name.side = T.FrontSide
    // Merge both opposing street-name faces into one draw call.
    const pos = [],
      norm = [],
      uv = [],
      idx = []
    for (const turn of [0, Math.PI]) {
      const yaw = signYaw + turn
      const cx = sx + Math.sin(yaw) * 0.031,
        cy = sy + 1.86,
        cz = sz + Math.cos(yaw) * 0.031
      const c = Math.cos(yaw),
        s = Math.sin(yaw)
      const base = pos.length / 3
      for (const [lx, ly, u, v] of [
        [-0.71, 0.14, 0, 1],
        [0.71, 0.14, 1, 1],
        [-0.71, -0.14, 0, 0],
        [0.71, -0.14, 1, 0],
      ]) {
        pos.push(cx + lx * c, cy + ly, cz - lx * s)
        norm.push(s, 0, c)
        uv.push(u, v)
      }
      idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    const plate = mesh(g, name, root)
    plate.castShadow = false
  }
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  posts.push([sx, sz, 1.5, 0.12, signYaw])

  // Keep trunks off the street and their branches out of the chase camera.
  const clear = (x, z) => {
    const q = project(x, z)
    return q.d < half(q.s) + 4.5
  }
  const wooded = terrain.forestClear
  terrain.forestClear = (x, z) => clear(x, z) || !!wooded?.(x, z)

  // Step out on to open snow beside the bank, looking down the street.
  function stop(s, dir, along, side) {
    const car = place(s, -dir * Math.min(0.9, limit(s)))
    const spot = place(s + along, side * (half(s + along) + bank(s + along) + 0.9))
    return {
      p: spot.p,
      yaw: bearing(spot.p, car.p),
      car: { p: car.p, yaw: car.yaw + (dir > 0 ? 0 : Math.PI), s },
    }
  }
  return {
    road,
    name: viaFraiteve.name,
    note: 'Via Fraiteve · Down to the shops',
    start: stop(4, 1, 1.5, 1),
    end: stop(road.len - 3, 1, 2, -1),
    cruise: 11,
    limit,
    walk,
    clear,
    posts,
    group: root,
    update(p) {
      root.visible = distance(p, [-130, 270]) < 1100
    },
    dispose() {
      disposeGroup(root)
      root.removeFromParent()
    },
  }
}
