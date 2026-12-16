import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three/webgpu'
import { arrivalRoute } from '../src/arrival-route.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { entrances } from '../src/entrances.js'
import { forest } from '../src/forest.js'
import { liftLines } from '../src/lift-lines.js'
import { arrivalRoad, createMountainArrival } from '../src/mountain-arrival.js'
import { townMask } from '../src/quarter.js'
import { mountainRoad } from '../src/road.js'
import { at, bearing, distance, nearest, point, prepare, wrap } from '../src/routes.js'
import { createTownDrive } from '../src/sestriere-drive.js'
import { createSnowSurface } from '../src/snow-surface.js'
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
const build = (nearStep) => {
  const terrain = { height: H, land, nearStep, forestClear }
  const view = { scene: new T.Scene(), terrain }
  const world = { road: pass, snow, buildings: lines.buildings }
  const town = createTownDrive(view, atlas, world)
  const before = terrain.forestClear
  return {
    nearStep,
    terrain,
    town,
    before,
    arrival: createMountainArrival(view, atlas, world),
  }
}
const desktop = build(1.5),
  touch = build(2)
const { arrival, town, terrain } = desktop
const { road } = arrival

const doors = entrances(atlas, lines, H).map((d) => fitDoor(d, villageSurface(H, snow, 1.5)))
const solids = [
  ...lines.footprints,
  ...lines.buildings,
  ...lines.lanes,
  ...doors.map((d) => d.block),
  ...atlas.towers.map(([x, z, , r]) => [x, z, 2 * r, 2 * r, 0]),
  ...resolveVillagePlaces(atlas, H, snow, 1.5).flatMap((p) => p.boxes),
].filter((b) => nearest(road, b).d < 30 + Math.hypot(b[2], b[3]) / 2)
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
const room = (p) => Math.min(...solids.map((b) => gap(p, b)))
const heading = (s) => bearing(at(road, s - 3), at(road, s + 3))
const spot = (s, v) => point(at(road, s), heading(s) + Math.PI / 2, v)

test('the drive follows the mapped SP23 from above Pattemouche to the pass', () => {
  const mapped = prepare({ p: arrivalRoute })
  assert(road.len > 5000 && road.len < mapped.len + 20, 'length ' + road.len)
  for (let s = 0; s <= road.len; s += 2) assert(nearest(mapped, at(road, s)).d < 3.2, 'off the map at ' + s)
  for (let i = 1; i < road.p.length; i++) {
    const d = distance(road.p[i - 1], road.p[i])
    assert(d > 1.2 && d < 2.2, 'spacing ' + d)
  }
  assert(H(...at(road, road.len)) - H(...at(road, 0)) > 280)
  assert(distance(road.p.at(-1), pass.p[0]) < 0.6)
  assert(Math.abs(wrap(heading(road.len) - bearing(at(pass, 0), at(pass, 6)))) < 0.3)
  assert(nearest(road, atlas.areas[1].p).d < 420, 'past Borgata')
})

test('the bends are round and the speed limit leaves room to brake', () => {
  for (let s = 8; s < road.len - 8; s += 2) {
    const k = Math.abs(wrap(heading(s + 4) - heading(s - 4))) / 8
    assert(k < 0.1, `radius ${1 / k} at ${s}`)
    const v = arrival.speedLimit(s)
    assert(v >= 7.5 && v <= arrival.cruise)
    assert(v * v * k < 8, `sideways ${v * v * k} at ${s}`)
    assert(v ** 2 - arrival.speedLimit(s + 2) ** 2 < 2 * 2 * 4.3 + 0.01, 'braking at ' + s)
  }
})

test('a car clears every wall, pylon and landmark', () => {
  let tightest = Infinity,
    where
  for (let s = 0; s <= road.len; s += 1) {
    const limit = arrival.limit(s)
    assert(limit > 1.8 && limit < 3.3, 'steering room at ' + s)
    for (const v of [-limit, 0, limit])
      for (const u of [-1.035, 1.035])
        for (const d of [-2.2, 0, 2.2]) {
          const r = room(point(point(spot(s, v), heading(s), d), heading(s) + Math.PI / 2, u))
          if (r < tightest) [tightest, where] = [r, s]
        }
  }
  assert(tightest > 0.6, `nearest wall ${tightest} at ${where}`)
})

test('no lift line, tower or cabin hangs over the road', () => {
  for (const l of atlas.lifts)
    for (let s = 0; s <= l.len; s += 2) assert(nearest(road, at(l, s)).d > 12, l.name + ' at ' + s)
})

test('snow never comes through the pavement around the car', () => {
  for (const { nearStep, arrival } of [desktop, touch]) {
    const drawn = villageSurface(H, snow, nearStep)
    const { road } = arrival
    for (let s = 0; s <= road.len; s += 0.7) {
      const p = at(road, s),
        yaw = bearing(at(road, s - 3), at(road, s + 3))
      for (let k = -8; k <= 8; k++) {
        const q = point(p, yaw + Math.PI / 2, (k / 8) * road.half(s))
        const lift = road.asphalt(...q) - drawn(...q)
        assert(lift > 0.01, `${nearStep} m grid at ${s}, ${k}: ${lift}`)
      }
      assert(road.asphalt(...p) - H(...p) < 2.2, 'shelf too high at ' + s)
    }
  }
})

test('the road is smooth enough to drive', () => {
  for (let s = 1; s < road.len - 1; s += 0.5)
    for (const v of [-arrival.limit(s), 0, arrival.limit(s)]) {
      const p = spot(s, v),
        yaw = heading(s)
      const grade = (a) => (road.asphalt(...point(p, a, 1)) - road.asphalt(...point(p, a, -1))) / 2
      assert(Math.abs(grade(yaw)) < 0.15, `grade ${grade(yaw)} at ${s}, ${v}`)
      assert(Math.abs(grade(yaw + Math.PI / 2)) < 0.12, `crossfall ${grade(yaw + Math.PI / 2)} at ${s}, ${v}`)
      const step = road.asphalt(...point(p, yaw, 0.25)) - road.asphalt(...point(p, yaw, -0.25))
      assert(Math.abs(step) < 0.09, `step ${step} at ${s}, ${v}`)
    }
})

test('tyres touch the drawn triangles, which all face the sky', () => {
  const surfaces = [],
    walls = []
  arrival.group.traverse((o) => {
    if (o.name === 'SP23') surfaces.push(o)
    if (o.name === 'SP23 walls') walls.push(o)
  })
  assert(surfaces.length > 20 && walls.length > 5)
  arrival.group.updateMatrixWorld(true)
  let triangles = 0
  for (const m of surfaces) {
    const { normal } = m.geometry.attributes
    for (let i = 0; i < normal.count; i++) assert(normal.getY(i) > 0.25, 'normal ' + normal.getY(i))
  }
  arrival.group.traverse((o) => o.isMesh && (triangles += o.geometry.index.count / 3))
  assert(triangles < 190000, triangles + ' triangles')
  const ray = new T.Raycaster()
  let worst = 0
  for (let s = 2; s < road.len; s += 17.3)
    for (const v of [-arrival.limit(s) - 0.78, -0.8, 0.8, arrival.limit(s) + 0.78]) {
      const [x, z] = spot(s, v),
        y = road.asphalt(x, z)
      ray.set(new T.Vector3(x, y + 3, z), new T.Vector3(0, -1, 0))
      const [hit] = ray.intersectObjects(surfaces)
      assert(hit, 'pavement under the tyre at ' + s)
      worst = Math.max(worst, Math.abs(hit.point.y - y))
    }
  assert(worst < 0.03, 'contact error ' + worst)
})

test('the last metres meet the road to Montgenèvre without a ledge', () => {
  const s = road.len
  for (let v = -3.4; v <= 3.4; v += 0.2) {
    const p = spot(s, v)
    const step = road.asphalt(...p) - pass.asphalt(...p)
    assert(step > -0.03 && step < 0.07, `ledge ${step} at ${v}`)
  }
})

test('the square, Via Fraiteve and the pistes keep their space', () => {
  for (let s = 0; s <= road.len; s += 1)
    for (const v of [-6, 0, 6]) {
      const [x, z] = spot(s, v)
      assert(!(x > 40 && x < 120 && z > 365 && z < 452), 'in the square at ' + s)
      assert(x > 5, 'west of the junction at ' + s)
      assert(!town.clear(x, z), 'on Via Fraiteve at ' + s)
    }
  // Ciclabile bassa uses the same bench beside Borgata. Nothing else does.
  const shared = []
  for (let s = 0; s <= road.len; s++)
    if ([-3.6, 0, 3.6].some((v) => snow.contains(...spot(s, v)))) shared.push(s)
  assert(shared.length < 110, shared.length + ' m shared with a piste')
  assert(shared.at(-1) - shared[0] < 130, 'one crossing only')
  for (const s of shared) {
    const p = spot(s, 0)
    assert(road.asphalt(...p) - H(...p) < 1, 'high crossing at ' + s)
  }
  for (const { p } of atlas.areas) assert.equal(arrival.walk(...p), H(...p))
  for (const { p } of atlas.huts) assert.equal(arrival.walk(...p), H(...p))
})

test('trees leave the road and only the road', () => {
  const planted = (clear, [x, z]) => {
    const out = []
    forest({ height: H, land, forestClear: clear }, true)(
      x,
      z,
      (a, b) => out.push([a, b]),
      (a, b) => out.push([a, b]),
    )
    return out
  }
  let removed = 0
  for (const s of [600, 2400, 4000]) {
    const before = planted(desktop.before, at(road, s)),
      after = planted(terrain.forestClear, at(road, s))
    const kept = new Set(after.map(String))
    for (const p of after) assert(nearest(road, p).d > 8, 'trunk on the verge')
    for (const p of before) {
      if (kept.has(String(p))) continue
      removed++
      assert(nearest(road, p).d < 10, 'cleared a tree off the road')
    }
  }
  assert(removed > 20, removed + ' trees cleared')
})

test('every stop is open snow beside a car on the right-hand side', () => {
  const stops = [arrival.start, arrival.end, ...arrival.stages.map(({ s }) => arrival.startAt(s))]
  for (const stop of stops) {
    assert(room(stop.p) > 1, 'standing room at ' + stop.car.s)
    assert(Math.abs(arrival.walk(...stop.p) - H(...stop.p)) < 0.5, 'standing on the snow')
    assert(nearest(road, stop.p).d > arrival.road.half(stop.car.s) + 1)
    const apart = distance(stop.p, stop.car.p)
    assert(apart > 2.4 && apart < 9, 'car ' + apart + ' m away')
    assert(Math.abs(wrap(stop.car.yaw - heading(stop.car.s))) < 0.03)
  }
  assert(arrival.start.car.s < arrival.end.car.s)
  assert(distance(arrival.end.p, [9.1, 347.1]) < 30)
  assert(arrival.lane < 0 && Math.abs(arrival.lane) < arrival.limit(0))
})

test('poles, rails and signs stay outside the lanes and follow the player', () => {
  for (let s = 0; s < road.len; s += 90) {
    arrival.update(at(road, s))
    for (const b of arrival.posts) {
      const q = nearest(road, b)
      assert(q.d > road.half(q.s) + 0.4, `post in the lane at ${q.s}`)
      assert(room(b) > 0.05, 'post in a wall at ' + q.s)
      assert(distance(b, at(road, s)) < 125)
    }
  }
  assert(arrival.signs.length === 3)
  for (const { p } of arrival.signs) assert(!snow.contains(...p))
  arrival.update([-12369, 3318])
  assert(arrival.group.children.every((part) => !part.visible))
  assert.equal(arrival.posts.length, 0)
  arrival.update(at(road, 100))
  assert(arrival.group.children[0].visible)
  assert(!arrival.group.children.at(-1).visible)
})

test('roadside triangles are whole, with no gaps in the rails', () => {
  let count = 0
  arrival.group.traverse((o) => {
    if (o.name !== 'SP23 roadside') return
    const { position } = o.geometry.attributes,
      index = o.geometry.index.array
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(position, index[i + j]))
      assert(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) < 3.3, 'stretched triangle')
      if (Math.abs(a.distanceTo(b) - 2) < 0.35 || Math.abs(b.distanceTo(c) - 2) < 0.35) count++
    }
  })
  // Two rows of rail triangles per span and eight per two-metre row.
  const { sides, pinch, road: r } = arrivalRoad(H, pass, snow, [1.5], lines.buildings)
  const rows = sides.flatMap(({ wall }) =>
    wall.filter((w, i) => w >= 0.5 && pinch[i] >= 3.6 && r.s[i] < r.len),
  )
  assert(count > rows.length * 6, `${count} rail triangles for ${rows.length} rows`)
})

test('the road never moves the survey or the routes it was given', () => {
  const fresh = JSON.parse(readFileSync('public/atlas.json'))
  assert.deepEqual(atlas.road, fresh.road)
  const again = arrivalRoad(H, pass, snow, [1.5], lines.buildings)
  assert.deepEqual(again.road.p, road.p)
  for (let s = 0; s < road.len; s += 200) assert.equal(H(...at(road, s)), pass.terrain(...at(road, s)))
})
