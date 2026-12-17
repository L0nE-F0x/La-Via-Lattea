import { Batch, group } from './geometry.js'
import { at, bearing, distance, nearest, point, prepare, smoothRoad } from './routes.js'
import { boxDistance, paveStreets } from './town-lanes.js'
import { paintBays, streetCar, surfaceMesh } from './town-motor.js'
import { villageDrives } from './village-drives.js'
import { createVillageWayfinding } from './village-wayfinding.js'

// Keep the parking approach straight. The small cleared apron is also room
// for a three-point turn, including at the sites on a mountainside.
export function villageLayout(area) {
  const {
    name,
    lanes: paths,
    lot: [x, z, yaw],
  } = villageDrives[area]
  const lanes = paths.map(({ name, p }) => ({ name, line: prepare({ p: smoothRoad(p) }), half: 3.35 }))
  const origin = point([x, z], yaw + Math.PI / 2, -5.35)
  const spot = (u, v) => point(point(origin, yaw, v), yaw + Math.PI / 2, u)
  const bays = [-8, 0, 8].map((v, k) => ({
    name,
    kind: 'kerb',
    p: spot(5.35, v),
    yaw,
    w: 3.6,
    l: 8,
    number: k + 1,
  }))
  const start = { p: spot(5.35, -19), yaw }
  const sites = [
    { kind: 'entry', p: spot(-5.4, -5), yaw: yaw + Math.PI - 0.54 },
    { kind: 'parking', p: spot(8.8, -9), yaw: yaw + Math.PI + 0.54 },
    { kind: 'map', p: spot(8.8, 5.5), yaw: yaw - Math.PI / 2 - 0.25 },
  ]
  const pad = [...spot(3, -1), 9.4, 45, yaw]
  const points = lanes.flatMap((l) => l.line.p)
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1])
  const west = Math.floor(Math.min(...xs)) - 25,
    north = Math.floor(Math.min(...zs)) - 25
  const cols = Math.ceil(Math.max(...xs)) - west + 26,
    rows = Math.ceil(Math.max(...zs)) - north + 26
  function near(x, z, d = 0) {
    return x > west - d && z > north - d && x < west + cols + d && z < north + rows + d
  }
  // The 1 m mesh samples this function many times. Index short stretches
  // so a hairpin on the far side never participates in a kerb test.
  const tiles = new Map()
  const key = (x, z) => Math.floor(x / 32) * 4096 + Math.floor(z / 32)
  for (const { line, half } of lanes) {
    for (let i = 1; i < line.p.length; i++) {
      const [x, z] = line.p[i - 1],
        [a, b] = line.p[i]
      const dx = a - x,
        dz = b - z,
        rr = dx * dx + dz * dz
      if (!rr) continue
      const segment = { x, z, dx, dz, rr, half }
      for (let u = Math.floor((Math.min(x, a) - 16) / 32); u <= Math.floor((Math.max(x, a) + 16) / 32); u++)
        for (
          let v = Math.floor((Math.min(z, b) - 16) / 32);
          v <= Math.floor((Math.max(z, b) + 16) / 32);
          v++
        ) {
          const id = u * 4096 + v
          if (!tiles.has(id)) tiles.set(id, [])
          tiles.get(id).push(segment)
        }
    }
  }
  function paved(x, z) {
    let d = boxDistance(pad, x, z)
    const segments = tiles.get(key(x, z))
    if (!segments) return d
    for (const seg of segments) {
      const u = x - seg.x,
        v = z - seg.z,
        t = Math.min(1, Math.max(0, (u * seg.dx + v * seg.dz) / seg.rr))
      const a = u - t * seg.dx,
        b = v - t * seg.dz
      d = Math.min(d, Math.sqrt(a * a + b * b) - seg.half)
    }
    return d
  }
  function street(x, z) {
    if (!near(x, z) || paved(x, z) > 4) return null
    let best = Infinity,
      street = name
    for (const l of lanes) {
      const d = nearest(l.line, [x, z]).d
      if (d < best) {
        best = d
        street = l.name
      }
    }
    return street
  }
  return { name, area, lanes, bays, start, sites, near, paved, street, bounds: { west, north, cols, rows } }
}

function build(view, atlas, world, plan) {
  const { name, area, lanes, bays, start, sites, paved, street, bounds } = plan
  const { height, grain } = view.terrain
  const { grid, mesh } = paveStreets(height, world.snow, paved, bounds)
  const ground = (x, z) => Math.max(height(x, z), grid(x, z))
  const town = {
    lanes,
    mesh,
    street,
    surface: ground,
    paved,
    edge: (x, z) => paved(x, z) - 0.45,
    passDistance: () => 99,
    fraiteve: () => 99,
  }
  const root = group(view.scene)
  root.name = name + ' · Streets'
  surfaceMesh(town, grain, root, bays, view.terrain.streetPaint)
  const signs = createVillageWayfinding(root, {
    name,
    area,
    sites: sites.map((s) => ({ ...s, y: ground(...s.p) })),
  })
  const details = new Batch()
  paintBays(details, ground, bays)
  const posts = []
  // Alternating snow poles mark curves and the ends of the playable streets.
  function marker(p, yaw) {
    const [x, z] = p,
      y = ground(x, z)
    posts.push([x, z, 0.1, 0.1, yaw])
    details.line(0xbc3928, x, y - 0.28, z, x, y + 1.42, z, 0.042, 0.042, 6)
    details.line(0xfff8ed, x, y + 1.03, z, x, y + 1.31, z, 0.047, 0.047, 6)
  }
  for (const { line, half } of lanes) {
    for (let s = 10; s < line.len - 8; s += 25) {
      const yaw = bearing(at(line, s - 2), at(line, s + 2))
      for (const sign of [-1, 1]) {
        const q = point(at(line, s), yaw + Math.PI / 2, sign * (half + 0.68))
        if (paved(...q) > 0.55 && distance(q, bays[1].p) > 30) marker(q, yaw)
      }
    }
    for (const t of [0, line.len]) {
      const yaw = bearing(at(line, t ? t - 3 : 3), at(line, t))
      const end = point(at(line, t), yaw, half + 0.5)
      if (paved(...end) < 0.35) continue
      for (const d of [-1.65, 0, 1.65]) marker(point(end, yaw + Math.PI / 2, d), yaw)
    }
  }
  details.bake(root).name = 'Village parking and poles'
  const boxes = [...signs.boxes, ...posts]
  const [x, z, yaw] = villageDrives[area].entry
  const motor = streetCar(view, atlas, world, town, { fixed: boxes, bays, start })
  return {
    ...motor,
    entry: { p: [x, z], yaw },
    name,
    area,
    group: root,
    ground,
    street,
    lanes,
    bays,
    start,
    boxes,
    signs,
    pass: () => null,
  }
}

export function villageMotors(view, atlas, world) {
  const plans = villageDrives.map((v, i) => v && villageLayout(i)).slice(1)
  const prior = view.terrain.forestClear
  view.terrain.forestClear = (x, z) =>
    plans.some((l) => l.near(x, z) && l.paved(x, z) < 4.5) || !!prior?.(x, z)
  // Reserve the structures before the guest route index is built. The
  // expensive terrain meshes and sign textures wait until a village is near.
  for (const l of plans) for (const s of l.sites) world.laneBoxes.push([...s.p, 2.85, 0.8, s.yaw])
  const obstacles = []
  const boxes = []
  const active = []
  function get(i) {
    const l = plans[i - 1]
    if (!l.motor) {
      l.motor = build(view, atlas, world, l)
      l.motor.obstacles.push(...obstacles)
    }
    return l.motor
  }
  function update([x, z], hour) {
    active.length = boxes.length = 0
    for (const l of plans) {
      if (!l.near(x, z, 420)) {
        if (l.motor) l.motor.group.visible = false
        continue
      }
      const m = get(l.area)
      m.group.visible = true
      m.signs.update(hour)
      active.push(l)
      for (const b of m.boxes) if (Math.abs(b[0] - x) + Math.abs(b[1] - z) < 95) boxes.push(b)
    }
  }
  function floor(x, z) {
    for (const l of active) if (l.near(x, z)) return l.motor.ground(x, z)
    return -Infinity
  }
  return {
    get,
    boxes,
    update,
    obstacles,
    floor,
    onRoad: (x, z) => plans.some((l) => l.near(x, z) && l.paved(x, z) < 4),
  }
}
