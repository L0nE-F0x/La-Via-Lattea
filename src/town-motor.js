import { asphalt } from './surface-detail.js'
import { clad, wallUV } from './alpine-surface.js'
import { streetLight } from './village-spill.js'
import * as T from 'three/webgpu'
import { attribute, mix as blend, positionWorld, texture, vec3 } from 'three/tsl'
import { frontAxle, rearAxle } from './base-ground.js'
import { playerRadius } from './contacts.js'
import { Batch, clamp, disposeGroup, group, mesh, mix } from './geometry.js'
import { at, bearing, distance, nearest, point, prepare, wrap } from './routes.js'
import { kandaharBays, kandaharDetails, kandaharStart } from './kandahar.js'
import { centreNetwork, walkingSigns, squareLamps } from './sestriere-centre.js'
import { bays, boxDistance, garage, highway, markerPoles, roundabout, townLanes } from './town-lanes.js'
import { releaseAfterUpload } from './texture-memory.js'

// The crossover's footprint and wheelbase, in metres.
export const carSize = { half: 1.035, reach: 2.2, wheelbase: frontAxle - rearAxle }
export const tuning = {
  top: 13.9, // 50 km/h, the limit in town
  reverse: 4,
  push: 4.4,
  backing: 2.8,
  brake: 8.2,
  coast: 0.55,
  lock: 0.6, // radians at the front wheels
  grip: { asphalt: 0.68, snow: 0.34 },
}
const gravity = 9.81
const { half, reach, wheelbase } = carSize
const corners = [
  [half, reach],
  [-half, reach],
  [half, -reach],
  [-half, -reach],
  [half, 0],
  [-half, 0],
]
const spot = (p, yaw, u, v) => [
  p[0] + Math.cos(yaw) * u + Math.sin(yaw) * v,
  p[1] - Math.sin(yaw) * u + Math.cos(yaw) * v,
]

// Shortest way to slide the car off a box [x, z, across, along, yaw].
// Returns [nx, nz, depth], or null when a side separates them.
export function carBox(p, yaw, box) {
  const dx = p[0] - box[0],
    dz = p[1] - box[1]
  const far = Math.hypot(box[2], box[3]) / 2 + 2.45
  if (dx * dx + dz * dz > far * far) return null
  const r = box[4] ?? 0
  const ax = [Math.cos(yaw), -Math.sin(yaw)],
    az = [Math.sin(yaw), Math.cos(yaw)],
    bx = [Math.cos(r), -Math.sin(r)],
    bz = [Math.sin(r), Math.cos(r)]
  let best = null
  for (const [x, z] of [ax, az, bx, bz]) {
    const along = (a) => Math.abs(a[0] * x + a[1] * z)
    const room = half * along(ax) + reach * along(az) + (box[2] / 2) * along(bx) + (box[3] / 2) * along(bz)
    const d = dx * x + dz * z
    const depth = room - Math.abs(d)
    if (depth <= 0) return null
    if (!best || depth < best[2]) best = [d < 0 ? -x : x, d < 0 ? -z : z, depth]
  }
  return best
}
export function carCircle(p, yaw, [x, z, r]) {
  const dx = x - p[0],
    dz = z - p[1]
  if (dx * dx + dz * dz > (2.45 + r) ** 2) return null
  const u = Math.cos(yaw) * dx - Math.sin(yaw) * dz,
    v = Math.sin(yaw) * dx + Math.cos(yaw) * dz
  const a = clamp(u, -half, half),
    b = clamp(v, -reach, reach)
  let nu = a - u,
    nv = b - v,
    d = Math.hypot(nu, nv)
  if (d >= r) return null
  let depth = r - d
  if (d < 1e-6) {
    // The centre is inside the car. Leave by the nearer side.
    const side = half - Math.abs(u) < reach - Math.abs(v)
    nu = side ? -Math.sign(u || 1) : 0
    nv = side ? 0 : -Math.sign(v || 1)
    depth = r + (side ? half - Math.abs(u) : reach - Math.abs(v))
    d = 1
  }
  nu /= d
  nv /= d
  return [Math.cos(yaw) * nu + Math.sin(yaw) * nv, -Math.sin(yaw) * nu + Math.cos(yaw) * nv, depth]
}

// Steer the front wheels, roll the rear axle and let the tyres slide when the
// bend asks for more than the surface holds. Yaw only comes from rolling.
function roll(car, dt, { steer, push, brake }, grip, slope) {
  const t = tuning
  const v = car.speed
  // The rack slows with speed, so a held key stays usable at 50 km/h.
  const most = Math.min(t.lock, Math.atan((1.15 * grip * gravity * wheelbase) / Math.max(v * v, 1)))
  const target = clamp(steer, -1, 1) * most
  const rate = (Math.abs(target) < Math.abs(car.wheel) || target * car.wheel < 0 ? 2.6 : 1.5) * dt
  car.wheel += clamp(target - car.wheel, -rate, rate)

  const hold = grip * gravity
  let a = 0
  if (push && !brake) a = v < -0.05 ? t.brake : t.push * (1 - Math.max(0, v / t.top) ** 2)
  else if (brake) a = v > 0.05 ? -t.brake : car.reversing ? -t.backing * clamp(1 + v / t.reverse) : 0
  a *= push ? Number(push) : brake ? Number(brake) : 1
  a = clamp(a, -hold, hold)
  // The brake pedal only finds reverse once the car has stood still.
  if (brake && !push && Math.abs(v) <= 0.05) car.rest += dt
  else car.rest = 0
  if (push || !brake) car.reversing = false
  else if (car.rest > 0.18) car.reversing = true
  let next = v + a * dt
  if (brake && !push && v > 0.05) next = Math.max(0, next)
  if (push && v < 0) next = Math.min(next, 0.02)
  // Rolling resistance and the hill act on a moving car. At rest it holds.
  if (Math.abs(next) > 0.05 || push || car.reversing) {
    next -= gravity * slope * dt
    const drag = (t.coast + car.drag) * dt
    next -= clamp(next, -drag, drag) * (push || car.reversing ? 0.35 : 1)
  } else next = 0
  car.speed = clamp(next, -t.reverse, t.top)

  const yawRate = (car.speed * Math.tan(car.wheel)) / wheelbase
  const tyres = clamp(yawRate * car.speed - car.slip * 7, -hold, hold)
  car.slip += (tyres - yawRate * car.speed) * dt
  car.slip *= Math.exp(-dt * 1.5)
  if (Math.abs(car.speed) < 0.05) car.slip *= Math.exp(-dt * 12)
  // Roll from the rear axle, half of the turn before and half after.
  const rear = point(car.p, car.yaw, rearAxle)
  const middle = car.yaw + (yawRate * dt) / 2
  const axle = point(point(rear, middle, car.speed * dt), middle + Math.PI / 2, car.slip * dt)
  car.yaw = wrap(car.yaw + yawRate * dt)
  car.p = point(axle, car.yaw, -rearAxle)
}

function push(car, [nx, nz, depth], soft = 0) {
  car.p = [car.p[0] + nx * depth, car.p[1] + nz * depth]
  const f = Math.sin(car.yaw) * nx + Math.cos(car.yaw) * nz,
    s = Math.cos(car.yaw) * nx - Math.sin(car.yaw) * nz
  const closing = -(car.speed * f + car.slip * s)
  if (closing <= 0) return
  car.hit = Math.max(car.hit, closing * (1 - soft))
  car.speed += closing * f
  car.slip += closing * s
}

// Thin paint that follows the pavement.
function stripe(b, height, from, to, width, color = 0xe9eef5) {
  const yaw = bearing(from, to),
    n = Math.max(1, Math.ceil(distance(from, to) / 0.8))
  const g = new T.BufferGeometry(),
    pos = [],
    idx = []
  for (let i = 0; i <= n; i++) {
    const c = [mix(from[0], to[0], i / n), mix(from[1], to[1], i / n)]
    for (const s of [-1, 1]) {
      const [x, z] = point(c, yaw + Math.PI / 2, (s * width) / 2)
      pos.push(x, height(x, z) + 0.018, z)
    }
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1)
  }
  g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  b.add(g, color)
  g.dispose()
}

// Pack multiple text sign plates into a single CanvasTexture atlas + 1 merged Mesh.
export function signBatch(owner, plates, side = T.DoubleSide) {
  if (typeof document === 'undefined' || !plates.length) return null
  const slots = new Map()
  const entries = []
  for (const p of plates) {
    const key = p.text + '\0' + p.bg + '\0' + p.fg
    if (!slots.has(key)) {
      slots.set(key, entries.length)
      entries.push({ text: p.text, bg: p.bg, fg: p.fg })
    }
  }
  const cols = entries.length > 8 ? 2 : 1
  const rows = Math.ceil(entries.length / cols)
  const slotW = 512,
    slotH = 96
  const canvas = document.createElement('canvas')
  const width = cols * slotW,
    height = rows * slotH
  function paintSigns(target) {
    target.width = width
    target.height = height
    const ctx = target.getContext('2d')
    ctx.font = '700 60px "Barlow Condensed",sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < entries.length; i++) {
      const { text, bg, fg } = entries[i]
      const cx = (i % cols) * slotW,
        cy = Math.floor(i / cols) * slotH
      ctx.fillStyle = bg
      ctx.fillRect(cx, cy, slotW, slotH)
      ctx.fillStyle = fg
      ctx.fillText(text, cx + 256, cy + 46, 470)
    }
  }
  paintSigns(canvas)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  releaseAfterUpload(map, (tex) => {
    paintSigns(tex.image)
    tex.needsUpdate = true
  })
  const mat = new T.MeshBasicMaterial({ map, side })
  const pos = [],
    norm = [],
    uv = [],
    idx = []
  for (const p of plates) {
    const slot = slots.get(p.text + '\0' + p.bg + '\0' + p.fg)
    const col = slot % cols,
      row = Math.floor(slot / cols)
    const u0 = (col * slotW + 1) / canvas.width,
      u1 = ((col + 1) * slotW - 1) / canvas.width
    const v1 = 1 - (row * slotH + 1) / canvas.height,
      v0 = 1 - ((row + 1) * slotH - 1) / canvas.height
    const hw = p.w * 0.5,
      hh = p.h * 0.5
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw)
    const base = pos.length / 3
    for (const [lx, ly, tu, tv] of [
      [-hw, hh, u0, v1],
      [hw, hh, u1, v1],
      [-hw, -hh, u0, v0],
      [hw, -hh, u1, v0],
    ]) {
      pos.push(p.x + lx * c, p.y + ly, p.z - lx * s)
      norm.push(s, 0, c)
      uv.push(tu, tv)
    }
    idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  const m = mesh(geo, mat, owner)
  m.castShadow = false
  m.updateMatrix()
  m.updateMatrixWorld(true)
  m.matrixAutoUpdate = false
  return m
}

export function surfaceMesh(town, grain, owner, spaces = bays, streetPaint = null) {
  const { west, north, cols, cells, level, verge } = town.mesh
  const index = new Map(),
    pos = [],
    kerb = [],
    track = [],
    packed = [],
    idx = []
  const tileSize = 120
  const tileIdx = new Map()
  const tileBounds = new Map()
  const spaceMeta = spaces.map((b) => ({
    x: b.p[0],
    z: b.p[1],
    hw: b.w * 0.5,
    hl: b.l * 0.5,
    r: Math.hypot(b.w, b.l) * 0.5 + 0.5,
    c: Math.cos(b.yaw),
    s: Math.sin(b.yaw),
  }))
  const hit = { lane: null }
  const rx0 = roundabout.p[0],
    rz0 = roundabout.p[1],
    rRad = roundabout.radius
  const vertex = (k) => {
    const existing = index.get(k)
    if (existing !== undefined) return existing
    const x = west + (k % cols),
      z = north + Math.floor(k / cols)
    let d = Infinity,
      lot = 0
    if (town.streets) {
      hit.lane = null
      d = town.streets(x, z, hit) + (hit.lane?.half ?? 0)
      lot = +!!hit.lane?.lot
    } else
      for (let i = 0; i < town.lanes.length; i++) {
        const l = town.lanes[i]
        const q = l.dist ? l.dist(x, z, d * d) : nearest(l.line, [x, z]).d
        if (q < d) {
          d = q
          lot = +!!l.lot
        }
      }
    const ring = Math.abs(Math.hypot(x - rx0, z - rz0) - rRad)
    if (town.sp && ring < d) {
      d = ring
      lot = 0
    }
    if (town.lotEdge && town.lotEdge(x, z) < 0.5) lot = 2
    else {
      for (let i = 0; i < spaceMeta.length; i++) {
        const b = spaceMeta[i]
        const dx = x - b.x,
          dz = z - b.z
        if (Math.abs(dx) > b.r || Math.abs(dz) > b.r) continue
        const u = Math.abs(b.c * dx - b.s * dz) - b.hw
        const v = Math.abs(b.s * dx + b.c * dz) - b.hl
        if (Math.hypot(u > 0 ? u : 0, v > 0 ? v : 0) + Math.min(0, u > v ? u : v) < 0.5) {
          lot = 1
          break
        }
      }
    }
    pos.push(x, level[k], z)
    kerb.push(Math.min(verge[k], 3))
    track.push(d)
    packed.push(lot)
    const id = pos.length / 3 - 1
    index.set(k, id)
    return id
  }
  for (const k of cells) {
    const a = vertex(k),
      b = vertex(k + 1),
      c = vertex(k + cols),
      d = vertex(k + cols + 1)
    idx.push(a, c, b, b, c, d)
    const x = pos[a * 3],
      z = pos[a * 3 + 2]
    const tk = Math.floor(x / tileSize) + Math.floor(z / tileSize) * 65536
    let list = tileIdx.get(tk)
    let box = tileBounds.get(tk)
    if (!list) {
      list = []
      tileIdx.set(tk, list)
      box = new T.Box3()
      tileBounds.set(tk, box)
    }
    list.push(a, c, b, b, c, d)
    for (const v of [a, b, c, d]) {
      const o = v * 3
      const vx = pos[o],
        vy = pos[o + 1],
        vz = pos[o + 2]
      if (vx < box.min.x) box.min.x = vx
      if (vx > box.max.x) box.max.x = vx
      if (vy < box.min.y) box.min.y = vy
      if (vy > box.max.y) box.max.y = vy
      if (vz < box.min.z) box.min.z = vz
      if (vz > box.max.z) box.max.z = vz
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  const posAttr = new T.Float32BufferAttribute(pos, 3)
  const kerbAttr = new T.Float32BufferAttribute(kerb, 1)
  const trackAttr = new T.Float32BufferAttribute(track, 1)
  const packedAttr = new T.Float32BufferAttribute(packed, 1)
  g.setAttribute('position', posAttr)
  g.setAttribute('kerb', kerbAttr)
  g.setAttribute('track', trackAttr)
  g.setAttribute('packed', packedAttr)
  g.computeVertexNormals()
  const normalAttr = g.attributes.normal
  const material = new T.MeshLambertNodeMaterial()
  const sample = (scale) => (grain ? texture(grain, positionWorld.xz.div(scale)) : vec3(0.5))
  const slush = sample(31).g,
    grit = sample(4.1).g
  const wheels = attribute('track', 'float').sub(0.86).abs().smoothstep(0.12, 0.62)
  const lane = vec3(0.096, 0.109, 0.134)
    .mul(slush.add(0.51))
    .mul(grit.mul(0.58).add(wheels.mul(0.56)).add(0.48))
  const snowy = vec3(0.83, 0.87, 0.93).mul(grit.mul(0.3).add(0.8))
  // Rolled snow stays in the car parks, grey where the tyres turn.
  const rolled = blend(vec3(0.33, 0.36, 0.41), snowy, slush.mul(0.55).add(grit.mul(0.3)))
  const shoulder = attribute('kerb', 'float').add(slush.mul(0.7)).add(grit.mul(0.22)).smoothstep(-0.16, 0.42)
  const pack = attribute('packed', 'float')
  const ploughed = blend(lane, rolled, grit.mul(0.2).add(0.135))
  const base = blend(blend(lane, rolled, pack.min(1).mul(0.72)), ploughed, pack.sub(1).max(0))
  // A ploughed shoulder ends inside a grid cell. Match the actual
  // underlying surface at its fringe, including paved parking aprons.
  const fringe = streetPaint
    ? blend(snowy, streetPaint(snowy), attribute('kerb', 'float').smoothstep(-0.08, 1.12))
    : snowy
  material.colorNode = blend(base, fringe, shoulder)
  asphalt(material, shoulder.max(pack.min(1).mul(0.72)))
  streetLight(material)
  if (tileIdx.size <= 1) {
    const m = mesh(g, material, owner)
    m.name = 'Town streets'
    m.castShadow = false
    m.updateMatrix()
    m.updateMatrixWorld(true)
    m.matrixAutoUpdate = false
    return m
  }
  const container = group(owner)
  container.name = 'Town streets'
  container.geometry = g
  for (const [tk, list] of tileIdx) {
    const tileGeo = new T.BufferGeometry()
    tileGeo.setAttribute('position', posAttr)
    tileGeo.setAttribute('normal', normalAttr)
    tileGeo.setAttribute('kerb', kerbAttr)
    tileGeo.setAttribute('track', trackAttr)
    tileGeo.setAttribute('packed', packedAttr)
    tileGeo.setIndex(list)
    tileGeo.boundingBox = tileBounds.get(tk)
    tileGeo.boundingSphere = new T.Sphere()
    tileGeo.boundingBox.getBoundingSphere(tileGeo.boundingSphere)
    const tm = mesh(tileGeo, material, container)
    tm.castShadow = false
  }
  container.updateMatrixWorld(true)
  container.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  return container
}

export function paintBays(detail, ground, bays) {
  // Neighbours share a divider. Emit it only once.
  const seen = new Set()
  for (const b of bays) {
    const place = (u, v) => spot(b.p, b.yaw, u, v)
    const blue = b.name === 'Piazzale Kandahar'
    for (const s of [-1, 1]) {
      const u = (s * b.w) / 2,
        from = place(u, -b.l / 2),
        to = place(u, b.l / 2)
      const key = place(u, 0)
        .map((v) => v.toFixed(2))
        .join(',')
      if (seen.has(key)) continue
      seen.add(key)
      stripe(detail, ground, from, to, blue ? 0.132 : 0.1, blue ? 0x4a9ada : undefined)
    }
    if (b.kind === 'kerb')
      for (const s of [-1, 1])
        stripe(detail, ground, place(-b.w / 2, (s * b.l) / 2), place(b.w / 2, (s * b.l) / 2), 0.1)
  }
}

export function createTownMotor(view, atlas, world, drive, valley) {
  const { scene, terrain } = view
  const pass = world.road
  const town = townLanes(terrain.height, pass, drive, world.snow)
  const extra = valley ? kandaharBays(bays.length + 1) : []
  const uptown = valley && centreNetwork(terrain.height, world.snow, town, valley)
  const network = !uptown
    ? town
    : {
        ...town,
        lotEdge: uptown.lotEdge,
        lanes: [...town.lanes, ...uptown.lanes, uptown.link],
        edge: (x, z) => Math.min(town.edge(x, z), uptown.edge(x, z)),
        paved: (x, z) => Math.min(town.paved(x, z), uptown.paved(x, z), uptown.edge(x, z) + 0.4),
        street: (x, z) => uptown.street(x, z) ?? town.street(x, z),
        surface: (x, z) => Math.max(town.surface(x, z), uptown.surface(x, z)),
        walk: (x, z) => Math.max(town.walk(x, z), uptown.surface(x, z)),
        clear: (x, z) => town.clear(x, z) || uptown.clear(x, z),
      }
  const { surface: ground, edge, passDistance } = network
  const parking = [...bays, ...extra]
  const root = group(scene)
  root.name = 'TownMotor'
  surfaceMesh(town, terrain.grain, root, bays, terrain.streetPaint)
  if (uptown) surfaceMesh(uptown, terrain.grain, root, [], terrain.streetPaint).name = 'Sestriere centre streets'

  const detail = new Batch()
  const posts = uptown
    ? [
        ...walkingSigns.map(([[x, z], yaw]) => [x, z, 0.1, 0.1, yaw]),
        ...squareLamps.map(([x, z]) => [x, z, 0.42, 0.42, 0]),
      ]
    : []
  const red = 0xdb3014,
    white = 0xfafaff,
    navy = 0x112638
  for (const { p, yaw } of markerPoles(town)) {
    const [x, z] = p,
      y = ground(x, z)
    posts.push([x, z, 0.09, 0.09, yaw])
    detail.line(red, x, y - 0.3, z, x, y + 1.55, z, 0.034, 0.034, 8)
    detail.line(white, x, y + 1.12, z, x, y + 1.36, z, 0.039, 0.039, 8)
  }
  paintBays(detail, ground, parking)
  // A dashed give-way line across the mouth of every street on the SP23.
  const mouths = []
  for (const l of town.lanes)
    for (const end of [0, l.line.len]) {
      if (passDistance(...at(l.line, end)) > 2) continue
      const way = end ? -1 : 1
      let s = end
      while (passDistance(...at(l.line, s)) < highway.ribbon + 1.2) s += 0.25 * way
      const yaw = bearing(at(l.line, s), at(l.line, s + 2 * way))
      mouths.push({ name: l.name, p: at(l.line, s), yaw, half: l.half })
      for (let u = -l.half + 0.3; u < l.half - 0.3; u += 0.9)
        stripe(detail, ground, spot(at(l.line, s), yaw, u, 0), spot(at(l.line, s), yaw, u + 0.5, 0), 0.28)
    }

  // Covered bays: timber on a concrete upstand under a snow-laden roof.
  const { walls, columns, centre, size, yaw: along } = garage
  let lowest = Infinity,
    highest = -Infinity
  for (let i = -1; i <= 1; i += 0.25)
    for (let j = -1; j <= 1; j += 0.25) {
      const h = ground(...spot(centre, along, (i * size[0]) / 2, (j * size[1]) / 2))
      lowest = Math.min(lowest, h)
      highest = Math.max(highest, h)
    }
  const soffit = highest + 2.35
  for (const [x, z, w, d, yaw] of walls) {
    detail.box(0x8d949c, x, lowest + 0.25, z, w + 0.06, 1.3, d + 0.06, 0, yaw)
    detail.box(0x78492a, x, (lowest + 0.9 + soffit) / 2, z, w, soffit - lowest - 0.9, d, 0, yaw)
  }
  for (const [x, z, w, d, yaw] of columns)
    detail.box(0x543323, x, (lowest - 0.4 + soffit) / 2, z, w, soffit - lowest + 0.4, d, 0, yaw)
  const [gx, gz] = spot(centre, along, -0.2, 0)
  detail.box(0x543323, gx, soffit + 0.14, gz, size[0] + 1, 0.28, size[1] + 0.9, 0, along)
  detail.box(white, gx, soffit + 0.43, gz, size[0] + 0.9, 0.32, size[1] + 0.8, 0, along)

  // Use the garage survey for the fascia, slats and bay numbers so they
  // stay aligned with the parking check, even on a sloping site.
  const trim = (u, v, y, w, d, h, tint) => {
    const [x, z] = spot(centre, along, u, v)
    detail.box(tint, x, y, z, w, h, d, 0, along)
  }
  const front = -size[0] / 2,
    back = size[0] / 2
  trim(front - 0.73, 0, soffit + 0.11, 0.09, size[1] + 1, 0.31, 0x213747)
  trim(front - 0.78, 0, soffit - 0.015, 0.03, size[1] + 1, 0.04, 0xffb85e)
  for (let i = 0; i < 64; i++) {
    const v = (i - 31.5) * 0.2
    trim(
      back - 0.112,
      v,
      (lowest + 0.9 + soffit) / 2,
      0.047,
      0.181,
      soffit - lowest - 0.9,
      [0x916441, 0xa2744e, 0x80543b, 0x996947][i % 4],
    )
  }
  for (let i = 0; i < 5; i++) {
    const v = (i - 2) * 3.2
    trim(0, v, soffit - 0.06, size[0] + 1, 0.21, 0.12, 0x432d29)
    trim(front - 0.04, v, soffit - 0.1, 0.36, 0.35, 0.19, 0x735039)
    if (i > 0 && i < 4) {
      trim(front, v, lowest + 0.15, 0.29, 0.29, 1, 0x334355)
      for (const dy of [0.74, 0.92, 1.1]) trim(front, v, lowest + dy, 0.267, 0.267, 0.08, 0xefab38)
    }
  }
  const signPlates = []
  for (const [i, bay] of bays.filter((b) => b.kind === 'covered').entries()) {
    const v = (i - 1.5) * 3.2
    trim(0, v, soffit - 0.04, 1.8, 0.24, 0.08, 0x223346)
    trim(0, v, soffit - 0.09, 1.7, 0.15, 0.035, 0xffedba)
    trim(back - 0.17, v, lowest + 0.54, 0.08, 3, 0.22, 0x213747)
    trim(back - 0.17, v, lowest + 0.54, 0.1, 1.6, 0.11, 0xf2b743)
    if (typeof document === 'undefined') continue
    const text = 'P   /   ' + bay.number + '    POSSETTO'
    for (const [u, y, w] of [
      [back - 0.16, soffit - 0.6, 1.95],
      [front - 0.79, soffit + 0.135, 1.15],
    ]) {
      const [x, z] = spot(centre, along, u, v)
      signPlates.push({ text, bg: '#1d476a', fg: '#fff6d9', x, y, z, w, h: w * 0.19, yaw: along - Math.PI / 2 })
    }
  }

  // Name boards stand behind the bank, facing both ways along the street.
  const boards = []
  const board = (text, p, yaw, height = 1.86, color = '#1d3157') =>
    boards.push({ text, p, yaw, height, color })
  const beside = (line, s, side, gap) => {
    const yaw = bearing(at(line, s - 1), at(line, s + 1))
    return [point(at(line, s), yaw + (side * Math.PI) / 2, gap), yaw]
  }
  const lane = (way) => town.lanes.find((l) => l.way === way).line
  board('VIA PORTICI', ...beside(lane(232561016), 16, 1, 4.9))
  board('VIA V. POSSETTO', ...beside(lane(155527577), 15, 1, 4.9))
  board('SP23 ↗', ...beside(lane(232561018), 22, 1, 4.9))
  board('P  PIAZZA', ...beside(lane(359734973), 20, 1, 4.9), 1.86, '#1b5fae')
  board('P  POSSETTO', ...beside(town.lanes[5].line, 8.5, -1, 4.9), 1.86, '#1b5fae')
  // The car turns round here. The SP23 carries on as the Montgenèvre drive.
  board('ROTONDA ↩', ...beside(town.sp, town.sp.len - 1, -1, 7), 1.86, '#5b2430')
  for (const { text, p, yaw, height, color } of boards) {
    const [x, z] = p,
      y = terrain.height(x, z)
    for (const u of [-0.62, 0.62]) {
      const [X, Z] = point(p, yaw + Math.PI / 2, u)
      detail.line(navy, X, y - 0.4, Z, X, y + height + 0.19, Z, 0.035, 0.035, 8)
    }
    detail.box(white, x, y + height, z, 1.5, 0.36, 0.05, 0, yaw)
    posts.push([x, z, 1.5, 0.12, yaw])
    if (typeof document === 'undefined') continue
    for (const turn of [0, Math.PI]) {
      signPlates.push({
        text,
        bg: '#f4f2ea',
        fg: color,
        x: x + Math.sin(yaw + turn) * 0.031,
        y: y + height,
        z: z + Math.cos(yaw + turn) * 0.031,
        w: 1.42,
        h: 0.28,
        yaw: yaw + turn,
      })
    }
  }
  const signMesh = signBatch(root, signPlates, T.FrontSide)
  const lotBoxes = uptown ? kandaharDetails(detail, ground) : []
  const color = attribute('color', 'vec3')
  const timber = color.r.greaterThan(color.b.mul(1.6)).and(color.g.lessThan(0.38))
  const coat = clad(color, wallUV().div(1.75), timber.select(1, 3), timber.select(0.86, 0.32))
  const detailMesh = mesh(detail.geom(), coat, root)
  detailMesh.name = 'Town street details'
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })

  // The marker posts that scenery.js plants every 35 m beside the SP23.
  const markers = []
  for (let d = 0; d <= highway.to + 35; d += 35) {
    const r = bearing(at(pass, d), at(pass, d + 2))
    for (const s of [-1, 1]) markers.push([...point(at(pass, d), r + 1.57, 5.13 * s), 0.108, 0.136, r])
  }
  const boxes = [...walls, ...columns, ...lotBoxes]
  const fixed = [...boxes, ...posts, ...markers, ...(drive.posts ?? [])]

  const wooded = terrain.forestClear
  terrain.forestClear = (x, z) => network.clear(x, z) || !!wooded?.(x, z)

  // Follow the aisle towards the roundabout, with the square behind the car.
  const aisle = lane(359734973)
  const startAt = nearest(aisle, [-69, 422.1]).s
  const startYaw = bearing(at(aisle, startAt), at(aisle, startAt + 6))
  const start = { p: point(at(aisle, startAt), startYaw - Math.PI / 2, 0.9), yaw: startYaw }
  const upper = { p: [...drive.start.car.p], yaw: drive.start.car.yaw }
  const approach = prepare({
    p: pass.p.slice(
      0,
      pass.s.findIndex((d) => d > highway.to + 30),
    ),
  })
  // Where the car is on the SP23, in the form the resort traffic expects.
  function onPass(state) {
    if (passDistance(...state.p) > highway.half + 0.8) return null
    const { s } = nearest(approach, state.p)
    const along = bearing(at(pass, Math.max(0, s - 3)), at(pass, s + 3))
    const dir = Math.cos(state.yaw - along) >= 0 ? 1 : -1
    const yaw = dir > 0 ? along : wrap(along + Math.PI)
    const c = at(pass, s)
    const offset = (state.p[0] - c[0]) * Math.cos(yaw) - (state.p[1] - c[1]) * Math.sin(yaw)
    return { dir, s, speed: Math.abs(state.speed ?? 0), offset, yaw: state.yaw }
  }

  return {
    start,
    starts: { piazza: start, fraiteve: upper, kandahar: extra[9], aisle: kandaharStart },
    centre: uptown,
    ...streetCar(view, atlas, world, network, { fixed, bays: parking, start }),
    ground,
    walk: network.walk,
    street: network.street,
    edge,
    pass: onPass,
    bays: parking,
    posts,
    boxes,
    roof: { centre, size, yaw: along, soffit },
    mouths,
    lanes: network.lanes,
    sites: network,
    note: 'Sestriere · Drive where you like',
    group: root,
    update(p) {
      root.visible = distance(p, [-170, 400]) < 1100
    },
    dispose() {
      signMesh?.material.map?.dispose()
      signMesh?.material.dispose()
      disposeGroup(root)
      root.removeFromParent()
    },
  }
}

// Both the pass town and the smaller village drives use the same tyre,
// obstacle and parking model. The streets supply their own ground and kerbs.
export function streetCar(view, atlas, world, town, { fixed, bays, start }) {
  const { surface: ground, edge, paved, passDistance } = town
  // Live collections stream around the player, so read them every step.
  const obstacles = []
  const around = (p) => {
    const near = []
    for (const list of [fixed, world.solids, world.lanes, world.laneBoxes, ...obstacles.map((f) => f())])
      for (const b of list ?? [])
        if (Math.abs(b[0] - p[0]) + Math.abs(b[1] - p[1]) < 9 + (b[2] + b[3]) * 0.75) near.push(b)
    return near
  }
  const rounds = (p, bodies) => {
    const near = []
    for (const t of view.trunks ?? [])
      if (Math.abs(t[0] - p[0]) + Math.abs(t[1] - p[1]) < 9)
        near.push([t[0], t[1], t[2] - playerRadius + 0.08])
    for (const [x, z, , r] of atlas.towers ?? [])
      if (Math.abs(x - p[0]) + Math.abs(z - p[1]) < 9 + r * 1.5) near.push([x, z, r])
    for (const b of bodies)
      if (b.radius > 0 && Math.abs(b.x - p[0]) + Math.abs(b.z - p[1]) < 9)
        near.push([b.x, b.z, b.radius + 0.2])
    return near
  }
  // The deepest thing the car is touching, or null.
  function contact(p, yaw, solids, circles) {
    let worst = null
    const keep = (c, kind) => {
      if (c && c[2] > (worst?.c[2] ?? 1e-4)) worst = { c, kind }
    }
    for (const b of solids) keep(carBox(p, yaw, b), 'wall')
    for (const c of circles) keep(carCircle(p, yaw, c), 'round')
    for (const [u, v] of corners) {
      const [x, z] = spot(p, yaw, u, v),
        d = edge(x, z)
      if (d <= 0) continue
      const gx = edge(x + 0.05, z) - edge(x - 0.05, z),
        gz = edge(x, z + 0.05) - edge(x, z - 0.05),
        g = Math.hypot(gx, gz)
      if (g > 1e-5) keep([-gx / g, -gz / g, d], 'bank')
    }
    return worst
  }
  const free = (p, yaw, bodies = []) => !contact(p, yaw, around(p), rounds(p, bodies))

  // Bare state from the caller gains what the car needs to remember.
  function ready(s) {
    s.speed ??= 0
    s.wheel ??= 0
    s.slip ??= 0
    s.rest ??= 0
    s.drag ??= 0
    s.hit = 0
    return s
  }
  // Somebody on foot in the swept path ahead. Guests always come first.
  function inTheWay(s, bodies, grip) {
    if (Math.abs(s.speed) < 0.02) return false
    const way = Math.sign(s.speed),
      bend = Math.tan(s.wheel) / wheelbase
    const range = 0.7 + (s.speed * s.speed) / (1.5 * Math.min(tuning.brake, grip * gravity))
    return bodies.some((b) => {
      if (!(b.radius > 0)) return false
      const dx = b.x + (b.vx ?? 0) * 0.4 - s.p[0],
        dz = b.z + (b.vz ?? 0) * 0.4 - s.p[1]
      const ahead = (dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) * way,
        across = dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)
      const gap = ahead - reach - b.radius
      return (
        gap > -reach && gap < range && Math.abs(across - (bend * ahead * ahead) / 2) < half + b.radius + 0.35
      )
    })
  }

  function bayAt(s) {
    for (const b of bays) {
      if (distance(b.p, s.p) > 1.6) continue
      const turn = wrap(s.yaw - b.yaw),
        c = Math.abs(Math.cos(turn)),
        q = Math.abs(Math.sin(turn))
      if (c < 0.95) continue
      const dx = s.p[0] - b.p[0],
        dz = s.p[1] - b.p[1]
      const u = Math.abs(Math.cos(b.yaw) * dx - Math.sin(b.yaw) * dz),
        v = Math.abs(Math.sin(b.yaw) * dx + Math.cos(b.yaw) * dz)
      if (u + half * c + reach * q < b.w / 2 + 0.15 && v + reach * c + half * q < b.l / 2 + 0.15)
        return { name: b.name, kind: b.kind, bay: b.number }
    }
    return null
  }

  function step(state, dt, { steer = 0, push: go = false, brake = false } = {}, bodies = []) {
    const s = ready(state)
    const before = [...s.p],
      facing = s.yaw
    const verge = paved(...s.p)
    const loose = town.fraiteve(...s.p) > 0 && (verge > -0.9 || lotAt(...s.p))
    s.surface = loose ? 'snow' : 'asphalt'
    const grip = tuning.grip[s.surface]
    // Deep snow at the kerb drags at the wheels.
    s.drag = verge > -0.7 && town.fraiteve(...s.p) > 0 ? 1.6 : 0
    s.waiting = inTheWay(s, bodies, grip)
    if (s.waiting) {
      go = false
      brake = s.speed > 0
      if (s.speed < 0) go = true
    }
    const ahead = ground(...point(s.p, s.yaw, 1.3)),
      behind = ground(...point(s.p, s.yaw, -1.3))
    roll(s, dt, { steer, push: go, brake }, grip, (ahead - behind) / 2.6)

    const solids = around(s.p),
      circles = rounds(s.p, bodies)
    let touch = null
    for (let i = 0; i < 6; i++) {
      const c = contact(s.p, s.yaw, solids, circles)
      if (!c) break
      touch = c.kind
      push(s, c.c, c.kind === 'bank' ? 0.6 : 0)
    }
    s.touch = touch
    // Wedged between two things: stay where the car last fitted.
    s.blocked = false
    if (touch && contact(s.p, s.yaw, solids, circles)) {
      s.p = before
      s.yaw = facing
      s.speed = s.slip = 0
      s.blocked = true
    }
    s.street = town.street(...s.p) ?? s.street ?? null
    s.parked = Math.abs(s.speed) < 0.05 ? bayAt(s) : null
    const limit = town.sp && nearest(town.sp, s.p)
    s.hint =
      limit && limit.d < highway.half && limit.s > town.sp.len - 22
        ? 'Turn round here · The SP23 continues on the drive to Montgenèvre'
        : s.waiting
          ? 'Guest crossing'
          : null
    return s
  }
  const lots = town.lanes.filter((l) => l.lot)
  function lotAt(x, z) {
    if (town.lotEdge && town.lotEdge(x, z) <= 0) return true
    return (
      passDistance(x, z) > highway.ribbon &&
      (lots.some((l) => nearest(l.line, [x, z]).d < l.half) ||
        bays.some((b) => boxDistance([...b.p, b.w, b.l, b.yaw], x, z) < 0))
    )
  }

  // The driver's door first, then the passenger side and behind the car.
  function exit(state, bodies = []) {
    if (Math.abs(state.speed ?? 0) > 0.3) return null
    const solids = around(state.p),
      circles = rounds(state.p, bodies)
    for (const [u, v] of [
      [half + 0.75, 0.25],
      [-half - 0.75, 0.25],
      [half + 0.75, -1.3],
      [-half - 0.75, -1.3],
      [0, -reach - 0.8],
    ]) {
      const p = spot(state.p, state.yaw, u, v)
      if (passDistance(...p) < highway.ribbon + 0.4) continue
      if (solids.some((b) => boxDistance(b, ...p) < playerRadius + 0.12)) continue
      if (circles.some(([x, z, r]) => Math.hypot(p[0] - x, p[1] - z) < r + playerRadius + 0.05)) continue
      if (Math.abs(ground(...p) - ground(...state.p)) > 0.8) continue
      return { p, yaw: state.yaw }
    }
    return null
  }

  function fresh(from = start) {
    const s = ready({ p: [...from.p], yaw: from.yaw, speed: 0 })
    s.street = town.street(...s.p)
    s.parked = bayAt(s)
    return s
  }
  function restore(saved) {
    const p = saved?.p
    if (!Array.isArray(p) || ![p[0], p[1], saved.yaw].every(Number.isFinite)) return fresh()
    return free(p, saved.yaw) ? fresh(saved) : fresh()
  }

  return { state: (saved) => (saved ? restore(saved) : fresh()), step, exit, free, parked: bayAt, obstacles }
}
