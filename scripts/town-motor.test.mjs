import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three/webgpu'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { entrances } from '../src/entrances.js'
import { forest } from '../src/forest.js'
import { liftLines } from '../src/lift-lines.js'
import { townMask } from '../src/quarter.js'
import { mountainRoad } from '../src/road.js'
import { at, bearing, distance, nearest, point, prepare, wrap } from '../src/routes.js'
import { createTownDrive } from '../src/sestriere-drive.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { garage, highway, roundabout, streets } from '../src/town-lanes.js'
import { createTownMotor, tuning } from '../src/town-motor.js'
import { resolveVillagePlaces } from '../src/village-landmarks.js'
import { height as survey } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const pass = mountainRoad(atlas.road, survey)
const H = pass.terrain
const snow = createSnowSurface(atlas.runs)
const lines = liftLines(atlas, H)
const cover = gunzipSync(readFileSync('public/cover.vl'))
function land(x, z) {
  const k = Math.floor((x + 20000) / 5) + Math.floor((z + 9000) / 5) * 5600
  return (cover[k >>> 2] >>> ((k & 3) * 2)) & 3
}
const inTown = townMask(atlas.quarter)
const forestClear = (x, z) => lines.liftClear(x, z) || inTown(x, z) || snow.contains(x, z)
const doors = entrances(atlas, lines, H).map((d) => fitDoor(d, villageSurface(H, snow, 1.5)))
const west = ([x, z]) => x > -450 && x < 130 && z > 80 && z < 560
// Every wall, door step, lift tower and landmark near the streets. The tower
// list is round in the game and square here, which is the stricter check.
const walls = [
  ...lines.footprints,
  ...lines.buildings,
  ...lines.lanes,
  ...doors.map((d) => d.block),
  ...resolveVillagePlaces(atlas, H, snow, 1.5).flatMap((p) => p.boxes),
].filter((b) => west(b) || Math.hypot(b[2], b[3]) > 60)
const terrain = { height: H, land, nearStep: 1.5, forestClear }
const view = { scene: new T.Scene(), terrain, trunks: [] }
const world = { road: pass, snow, solids: walls, lanes: [] }
const town = createTownDrive(view, atlas, world)
const motor = createTownMotor(view, atlas, world, town)
const trunks = []
const plant = forest({ height: H, land, forestClear: terrain.forestClear }, false)
plant(
  -180,
  400,
  (x, z) => trunks.push([x, z, 0.75]),
  (x, z) => trunks.push([x, z, 0.75]),
)
view.trunks = trunks
const lane = (way) => motor.lanes.find((l) => l.way === way).line
const dt = 1 / 120

// Distance from a point to a box, and the car body as a lattice of points.
function gap(p, [x, z, w, d, r]) {
  const c = Math.cos(r),
    s = Math.sin(r),
    u = p[0] - x,
    v = p[1] - z
  return Math.hypot(
    Math.max(0, Math.abs(c * u - s * v) - w / 2),
    Math.max(0, Math.abs(s * u + c * v) - d / 2),
  )
}
const lattice = []
for (const u of [-1.035, -0.35, 0.35, 1.035]) for (const v of [-2.2, -1.1, 0, 1.1, 2.2]) lattice.push([u, v])
// Half a centimetre inside the paint, so that touching is not overlapping.
const body = (s) =>
  lattice.map(([u, v]) => point(point(s.p, s.yaw, v * 0.9977), s.yaw + Math.PI / 2, u * 0.995))
const solid = [...walls, ...motor.boxes, ...motor.posts, ...town.posts]
function room(s) {
  const near = solid.filter((b) => distance(b, s.p) < 12 + Math.hypot(b[2], b[3]) / 2)
  let least = 20
  for (const p of body(s)) for (const b of near) least = Math.min(least, gap(p, b))
  for (const t of trunks) if (distance(t, s.p) < 8) least = Math.min(least, distance(t, s.p) - 1.1)
  return least
}

// Drive like somebody on a keyboard: left, right or nothing, throttle or brake.
function pilot(state, path, { cruise = 7, arrive = 1.2, bodies = [], seconds = 90 } = {}) {
  const line = prepare({ p: path })
  let s = 0
  const log = { time: 0, least: Infinity, hits: 0, fastest: 0, turns: 0, streets: new Set() }
  for (let i = 0; i < seconds * 120; i++) {
    // Progress along the path never jumps to a later crossing.
    let best = Infinity
    for (let q = s; q < Math.min(line.len, s + 6); q += 0.1) {
      const d = distance(at(line, q), state.p)
      if (d < best) {
        best = d
        s = q
      }
    }
    if (line.len - s < arrive) return { ...log, done: true }
    const aim = at(line, Math.min(line.len, s + 3.2 + Math.max(0, state.speed) * 0.42))
    const turn = wrap(bearing(state.p, aim) - state.yaw)
    const ahead = at(line, Math.min(line.len, s + 11)),
      now = at(line, Math.min(line.len, s + 2))
    const corner = Math.abs(wrap(bearing(now, ahead) - state.yaw))
    const want = Math.min(cruise, mix(cruise, 2.4, Math.min(1, corner / 0.8)), 1.2 + (line.len - s) * 0.5)
    const need = Math.atan((2 * 2.62 * Math.sin(turn)) / Math.max(2, distance(state.p, aim)))
    const steer = need - state.wheel > 0.03 ? 1 : need - state.wheel < -0.03 ? -1 : Math.sign(state.wheel) * 0
    motor.step(
      state,
      dt,
      {
        steer: Math.abs(need) > 0.02 ? steer || need / 0.6 : 0,
        push: state.speed < want,
        brake: state.speed > want + 0.8,
      },
      bodies,
    )
    log.time += dt
    log.fastest = Math.max(log.fastest, state.speed)
    log.hits = Math.max(log.hits, state.hit)
    log.streets.add(state.street)
    if (i % 6 === 0) log.least = Math.min(log.least, room(state))
  }
  return { ...log, done: false, at: state.p, s, len: line.len }
}
const mix = (a, b, t) => a + (b - a) * t
// Points on the right-hand side of a street between two of its distances.
function keep(line, from = 0, to = line.len, right = 1.2) {
  const out = [],
    way = Math.sign(to - from)
  for (let s = from; way * (to - s) > 0; s += 2 * way) {
    const yaw = bearing(at(line, s - way), at(line, s + way))
    out.push(point(at(line, s), yaw - Math.PI / 2, right))
  }
  return out
}
const fraiteve = town.road
const portici = lane(232561016),
  possetto = lane(155527577),
  link = lane(232561018),
  piazza = lane(359734973)
const ps = (p) => nearest(pass, p).s

test('street centre lines stay on the survey and clear of every wall', () => {
  assert.equal(streets.length, 6)
  for (const l of motor.lanes) {
    for (let s = 0; s <= l.line.len; s += 1) {
      const p = at(l.line, s)
      assert(p[0] < 10, 'east of the square')
      assert(Math.min(...walls.map((b) => gap(p, b))) > l.half + 1.3 + 2, `${l.name} at ${s}`)
    }
    assert(l.line.len > 24)
  }
  const ringGap = Array.from({ length: 48 }, (_, i) =>
    point(roundabout.p, (i * Math.PI) / 24, roundabout.radius),
  )
  for (const p of ringGap) assert(Math.min(...walls.map((b) => gap(p, b))) > 6)
  for (const b of [...motor.boxes, ...motor.posts]) {
    assert(b[0] < 12 && Math.min(...walls.map((w) => gap(b, w))) > 2, 'street furniture in a wall')
    assert(!(b[0] > 40 && b[0] < 120 && b[1] > 365 && b[1] < 452), 'in the pedestrian square')
  }
})

test('snow stays below the streets and the streets stay smooth', () => {
  const { cells, west: X, north: Z, cols } = motor.sites.mesh
  let checked = 0
  for (const [step, least] of [
    [1.5, 0.02],
    [2, 0.02],
  ]) {
    const drawn = villageSurface(H, snow, step)
    for (const k of cells) {
      const p = [X + (k % cols) + 0.37, Z + Math.floor(k / cols) + 0.41]
      if (motor.sites.paved(...p) > 0) continue
      const lift = motor.ground(...p) - drawn(...p)
      assert(lift > least, `${step} m grid at ${p}: ${lift}`)
      assert(lift < 0.95, `floating at ${p}: ${lift}`)
      checked++
    }
  }
  assert(checked > 9000, checked + ' points')
  for (const k of cells) {
    const p = [X + (k % cols) + 0.5, Z + Math.floor(k / cols) + 0.5]
    if (motor.sites.paved(...p) > -0.6) continue
    for (const a of [0, Math.PI / 4, Math.PI / 2, 2.36]) {
      const rise = motor.ground(...point(p, a, 0.5)) - motor.ground(...point(p, a, -0.5))
      assert(Math.abs(rise) < 0.2, `grade ${rise} at ${p}`)
      const bump =
        motor.ground(...point(p, a, 0.6)) + motor.ground(...point(p, a, -0.6)) - 2 * motor.ground(...p)
      assert(Math.abs(bump) < 0.11, `bump ${bump} at ${p}`)
    }
  }
})

test('tyres touch the triangles on screen', () => {
  const m = motor.group.getObjectByName('Town streets')
  const { position, normal } = m.geometry.attributes
  for (let i = 0; i < normal.count; i++) assert(normal.getY(i) > 0.3, 'normal ' + i)
  m.updateMatrixWorld(true)
  const ray = new T.Raycaster()
  for (const l of motor.lanes)
    for (let s = 9; s < l.line.len - 9; s += 7.3)
      for (const v of [-1.9, 0.4, 1.9]) {
        const [x, z] = point(at(l.line, s), bearing(at(l.line, s - 1), at(l.line, s + 1)) + Math.PI / 2, v)
        const y = motor.ground(x, z)
        ray.set(new T.Vector3(x, y + 4, z), new T.Vector3(0, -1, 0))
        const [hit] = ray.intersectObject(m)
        assert(hit && Math.abs(hit.point.y - y) < 0.02, `${l.name} at ${s}`)
      }
  assert(m.geometry.index.count / 3 < 16000)
  assert(position.count < 9000)
})

test('yaw comes only from rolling wheels', () => {
  const s = motor.state()
  const yaw = s.yaw
  for (let i = 0; i < 240; i++) motor.step(s, dt, { steer: 1 })
  assert.equal(s.yaw, yaw)
  assert.deepEqual(s.p, motor.start.p)
  assert(s.wheel > 0.5)
  // Left is left going forwards, and the nose swings the other way in reverse.
  for (let i = 0; i < 150; i++) motor.step(s, dt, { steer: 1, push: true })
  assert(wrap(s.yaw - yaw) > 0.1 && s.speed > 1)
  const r = motor.state()
  let back = 0
  for (let i = 0; i < 130; i++) {
    motor.step(r, dt, { steer: 1, brake: true })
    back = Math.min(back, r.speed)
    if (i < 18) assert.equal(r.speed, 0, 'a pause before reverse')
  }
  assert(back < -1, 'reverse after a standstill')
  assert(wrap(r.yaw - yaw) < -0.1)
})

test('the turning circle matches the wheelbase', () => {
  // Circle at walking pace across the mouths of two streets.
  const s = motor.state({ p: [-150, 395.5], yaw: bearing([-150, 395.5], [-140, 402]), speed: 0 })
  const tight = 2.62 / Math.tan(tuning.lock)
  let swept = 0,
    rolled = 0
  for (let i = 0; i < 200; i++) {
    const yaw = s.yaw
    motor.step(s, dt, { steer: 1, push: s.speed < 1.6 })
    if (s.wheel < tuning.lock - 0.01) continue
    swept += Math.abs(wrap(s.yaw - yaw))
    rolled += s.speed * dt
  }
  assert(swept > 0.2 && Math.abs(rolled / swept - tight) < 0.25, 'radius ' + rolled / swept)
})

test('braking stops inside town distances and snow takes longer', () => {
  const stop = (p, yaw) => {
    const s = motor.state({ p, yaw })
    s.speed = 8
    const from = [...s.p]
    let i = 0
    while (s.speed > 0 && i++ < 1200) motor.step(s, dt, { brake: true })
    assert.equal(s.hit, 0)
    return distance(from, s.p)
  }
  const mid = at(link, 90)
  const asphalt = stop(mid, bearing(mid, at(link, 94)))
  const aisle = at(piazza, 70)
  const onSnow = stop(aisle, bearing(aisle, at(piazza, 74)))
  assert(asphalt > 3.5 && asphalt < 7, 'asphalt ' + asphalt)
  assert(onSnow > asphalt * 1.5 && onSnow < 16, 'snow ' + onSnow)
})

test('a keyboard drive runs from Via Fraiteve round the streets and the roundabout', () => {
  const s = motor.state(motor.starts.fraiteve)
  const cross = at(pass, ps([-157.4, 388.8]))
  const ring = (from, sweep) =>
    Array.from({ length: Math.ceil(Math.abs(sweep) / 0.2) }, (_, i) =>
      point(roundabout.p, from + i * 0.2 * Math.sign(sweep), roundabout.radius),
    )
  const first = [...keep(fraiteve, 4, fraiteve.len, 0.1), cross, ...keep(portici, 9)]
  const a = pilot(s, first, { cruise: 7 })
  assert(a.done, JSON.stringify(a))
  const b = pilot(s, [
    ...keep(possetto, possetto.len - 4, 7),
    ...keep(pass, ps([-140.3, 401.5]) - 9, 143, 1.8),
    ...keep(piazza, 7, piazza.len - 8),
  ])
  assert(b.done, JSON.stringify(b))
  // Join the circle heading east and go all the way round, anticlockwise on the map.
  const entry = bearing(roundabout.p, at(piazza, piazza.len - 2))
  const c = pilot(s, [...ring(entry + 0.35, 2 * Math.PI + 1.2)], { cruise: 5 })
  assert(c.done, JSON.stringify(c))
  assert(c.streets.has(roundabout.name))
  for (const r of [a, b, c]) {
    assert(r.hits < 0.8, 'touch ' + r.hits)
    assert(r.least > 0.08, 'clearance ' + r.least)
  }
  const seen = new Set([...a.streets, ...b.streets])
  for (const name of ['Via Fraiteve', 'SP23', 'Via Portici', 'Via Vincenzo Possetto', 'Parcheggio Piazza'])
    assert(seen.has(name), name)
})

test('the western loop uses the SP23 and the link road', () => {
  const s = motor.state({
    p: point(at(pass, 240), bearing(at(pass, 240), at(pass, 243)) - Math.PI / 2, 1.8),
    yaw: bearing(at(pass, 238), at(pass, 242)),
  })
  const r = pilot(
    s,
    [
      ...keep(pass, 240, 392, 1.8),
      ...keep(link, link.len - 7, 3),
      ...keep(portici, portici.s.at(-1) * 0.42, 20),
    ],
    {
      cruise: 9,
    },
  )
  assert(r.done, JSON.stringify(r))
  assert(r.hits < 0.8 && r.least > 0.08)
  assert(r.fastest > 7)
})

test('the car parks in an open bay and in the garage, then backs out', () => {
  const lot = motor.lanes[5].line
  for (const kind of ['open', 'covered']) {
    const bay = motor.bays.filter((b) => b.kind === kind && b.name.endsWith('Possetto')).at(-2)
    const s = motor.state({ p: at(lot, 2 + 9), yaw: bearing(at(lot, 10), at(lot, 12)) })
    const t = nearest(lot, bay.p).s
    // Swing wide, then nose straight in.
    const side = kind === 'open' ? 1 : -1
    const drift = [...keep(lot, 11, t - 6.5, side * -0.9)]
    const path = [
      ...drift,
      point(bay.p, bay.yaw, 4.6),
      point(bay.p, bay.yaw, 2),
      point(bay.p, bay.yaw + Math.PI, 0.6),
    ]
    const r = pilot(s, path, { cruise: 3, arrive: 0.55 })
    for (let i = 0; i < 240; i++) motor.step(s, dt, { brake: s.speed > 0.05 })
    assert(r.hits < 1.5, kind + ' touch ' + r.hits)
    // Straighten up by shuffling, as a driver would.
    for (let go = 0; go < 6 && !s.parked; go++) {
      const out = go % 2 === 0
      for (let i = 0; i < 700; i++) {
        const dx = s.p[0] - bay.p[0],
          dz = s.p[1] - bay.p[1]
        const u = Math.cos(bay.yaw) * dx - Math.sin(bay.yaw) * dz,
          v = Math.sin(bay.yaw) * dx + Math.cos(bay.yaw) * dz
        const lean = wrap(s.yaw - bay.yaw - Math.PI)
        const steer = out
          ? Math.max(-1, Math.min(1, lean * 5 + u * 1.3))
          : Math.max(-1, Math.min(1, -lean * 5 + u * 1.5))
        if (out ? v > 4.6 : v < 0.1) break
        motor.step(s, dt, { steer, push: !out && s.speed < 1, brake: out && s.speed > -1.2 })
      }
      for (let i = 0; i < 90; i++) motor.step(s, dt, { push: s.speed < -0.02, brake: s.speed > 0.05 })
    }
    assert(s.parked, `${kind} bay: ${JSON.stringify(s)} ${JSON.stringify(bay)}`)
    assert.equal(s.parked.kind, kind)
    assert(room(s) > 0.02)
    const door = motor.exit(s)
    assert(door, 'a door opens')
    assert(Math.min(...solid.map((b) => gap(door.p, b))) > 0.5)
    assert(distance(door.p, s.p) > 1.4)
    // The parked state survives storage.
    const saved = JSON.parse(JSON.stringify(s))
    const again = motor.state(saved)
    assert.deepEqual([again.p, again.yaw, again.speed], [s.p, s.yaw, 0])
    assert.deepEqual([again.street, again.parked], [s.street, s.parked])
    for (let i = 0; i < 420; i++) motor.step(again, dt, { brake: true })
    assert(again.speed < 0 || again.touch, 'reverse')
    assert(distance(again.p, s.p) > 3, 'backed out ' + distance(again.p, s.p))
  }
})

test('nothing can be driven through from any direction', () => {
  const targets = [...motor.boxes, ...motor.posts.slice(0, 12)]
  let touches = 0
  for (const b of targets)
    for (let k = 0; k < 8; k++) {
      const yaw = (k * Math.PI) / 4,
        p = point(b, yaw + Math.PI, 7)
      if (!motor.free(p, yaw)) continue
      const s = motor.state({ p, yaw })
      s.speed = 9
      for (let i = 0; i < 260; i++) {
        motor.step(s, dt, { push: true, steer: Math.sin(i / 23 + k) })
        touches += +(s.hit > 0.5)
        if (i % 4 === 0) assert(room(s) > 0, 'inside a wall')
      }
      // From a standstill, one of the two pedals always moves it again.
      for (let i = 0; i < 400 && s.speed > 0; i++) motor.step(s, dt, { brake: true })
      const from = [...s.p]
      let moved = 0
      for (const keys of [{ brake: true }, { push: true }])
        for (let i = 0; i < 300; i++) {
          motor.step(s, dt, keys)
          moved = Math.max(moved, distance(from, s.p))
        }
      assert(moved > 0.8, `stuck at ${s.p}`)
    }
  assert(touches > 10, touches + ' touches')
})

test('wild keys never leave the streets or produce a bad number', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const from of [motor.starts.piazza, motor.starts.fraiteve, { p: at(link, 60), yaw: 0.2 }]) {
    const s = motor.state(from)
    let input = {}
    for (let i = 0; i < 120 * 90; i++) {
      if (i % 40 === 0)
        input = { steer: Math.round(random() * 2 - 1), push: random() < 0.7, brake: random() < 0.3 }
      const before = [...s.p]
      motor.step(s, dt, input)
      assert(Number.isFinite(s.p[0] + s.p[1] + s.yaw + s.speed + s.slip + s.wheel))
      assert(distance(before, s.p) < 0.5, 'jump')
      assert(
        body(s).every(([x, z]) => motor.edge(x, z) < 0.25),
        `off the street at ${s.p}`,
      )
      assert(s.p[0] < 13)
    }
    // A recoverable position: the car can still be moved from here.
    const at0 = [...s.p]
    let moved = 0
    for (const keys of [{ push: true }, { brake: true }])
      for (let i = 0; i < 300; i++) {
        motor.step(s, dt, keys)
        moved = Math.max(moved, distance(at0, s.p))
      }
    assert(moved > 0.8, 'stuck at ' + at0)
  }
})

test('guests come first and traffic is solid', () => {
  const s = motor.state()
  const guest = { x: 0, z: 0, radius: 0.3, vx: 0, vz: 0 }
  ;[guest.x, guest.z] = point(s.p, s.yaw, 22)
  let closest = Infinity
  for (let i = 0; i < 1200; i++) {
    motor.step(s, dt, { push: true }, [guest])
    const nose = point(s.p, s.yaw, 2.2)
    closest = Math.min(closest, distance(nose, [guest.x, guest.z]))
  }
  assert(closest > 0.6, 'nose ' + closest + ' m from a guest')
  assert(s.speed < 0.1 && s.waiting !== undefined)
  assert.equal(s.hit, 0)
  // Drive on once the way is clear.
  for (let i = 0; i < 240; i++) motor.step(s, dt, { push: true }, [])
  assert(s.speed > 2)
  const bus = [...point(s.p, s.yaw, 14), 2.5, 8, s.yaw + 1.2]
  const list = () => [bus]
  motor.obstacles.push(list)
  let inside = 0
  for (let i = 0; i < 600; i++) {
    motor.step(s, dt, { push: true })
    inside += +body(s).some((p) => gap(p, bus) === 0)
  }
  motor.obstacles.length = 0
  assert.equal(inside, 0, 'inside the bus')
  assert(distance(s.p, bus) < 6, 'reached the bus')
})

test('getting out needs a stopped car off the main road', () => {
  const s = motor.state()
  assert(motor.exit(s))
  s.speed = 3
  assert.equal(motor.exit(s), null)
  const on = at(pass, 300)
  const yaw = bearing(at(pass, 299), at(pass, 301))
  assert.equal(motor.exit(motor.state({ p: on, yaw })), null)
  const d = motor.pass(motor.state({ p: point(on, yaw - Math.PI / 2, 1.8), yaw }))
  assert.equal(d.dir, 1)
  assert(Math.abs(d.s - 300) < 1 && Math.abs(d.offset + 1.8) < 0.1)
  assert.equal(motor.pass(s), null)
  // Bad storage falls back to the start.
  for (const bad of [null, {}, { p: [59, 412], yaw: 0 }, { p: [NaN, 1], yaw: 0 }])
    assert.deepEqual(motor.state(bad).p, motor.start.p)
})

test('trees leave the streets, and the car parks, and nothing else', () => {
  assert(trunks.length > 20)
  for (const t of trunks) assert(motor.sites.added(...t) > 3.5, 'tree at ' + t)
  for (const b of motor.bays) assert(motor.free(b.p, b.yaw), 'bay ' + b.number)
  for (const { p } of atlas.areas) assert.equal(motor.walk(...p), H(...p))
})

test('the streets hide far away and come back', () => {
  motor.update([-12369, 3318])
  assert.equal(motor.group.visible, false)
  motor.update([59, 412])
  assert.equal(motor.group.visible, true)
  assert(garage.walls.length === 3 && highway.half === 4.3)
})
