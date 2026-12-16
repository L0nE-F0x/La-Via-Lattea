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
import { at, bearing, distance, nearest, point, prepare } from '../src/routes.js'
import { createTownDrive, streetRoad, viaFraiteve } from '../src/sestriere-drive.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { VILLAGE_SITES, resolveVillagePlaces } from '../src/village-landmarks.js'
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
const terrain = { height: H, land, nearStep: 1.5, forestClear }
const view = { scene: new T.Scene(), terrain }
const town = createTownDrive(view, atlas, { road: pass, snow })
const { road } = town
const street = streetRoad(H, pass, snow)

// Every wall, pylon, lane fence, doorstep, tower and landmark in the atlas.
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

test('the drive follows the whole mapped street and stays clear of the pass', () => {
  assert.equal(viaFraiteve.way, 37716138)
  assert.equal(VILLAGE_SITES[0].areaName, 'Sestriere')
  const mapped = prepare({ p: viaFraiteve.nodes.map(([, x, z]) => [x, z]) })
  assert(road.len > 230 && road.len < mapped.len, 'length ' + road.len)
  for (let s = 0; s <= road.len; s++) assert(nearest(mapped, at(road, s)).d < 1.7, 'off the map at ' + s)
  assert.deepEqual(at(road, road.len), road.p.at(-1))
  for (let i = 1; i < road.p.length; i++) assert(distance(road.p[i - 1], road.p[i]) > 0.001)
  // The nose of the car ends outside the 4.3 m lanes the traffic uses.
  assert(nearest(pass, at(road, road.len)).d - 2.2 > 8)
})

test('a car has room on both sides at every steering offset', () => {
  let tightest = Infinity
  for (let s = 0; s <= road.len; s += 0.5) {
    const limit = town.limit(s)
    assert(limit > 0.75, 'steering room at ' + s)
    for (const v of [-limit, 0, limit])
      for (const u of [-1.035, 0, 1.035])
        for (const d of [-2.2, -1.1, 0, 1.1, 2.2]) {
          const p = point(point(spot(s, v), heading(s), d), heading(s) + Math.PI / 2, u)
          tightest = Math.min(tightest, room(p))
        }
  }
  assert(tightest > 0.3, 'nearest wall ' + tightest)
})

test('snow never comes through the pavement around the car', () => {
  // The two fine grids surround the player. The 6 and 8 m rings start at
  // least 90 m away, where a few centimetres of snow may show at a crest.
  for (const [step, least] of [
    [1.5, 0.03],
    [2, 0.03],
    [6, -0.15],
    [8, -0.3],
  ]) {
    const drawn = villageSurface(H, snow, step)
    for (let s = 0; s <= road.len; s += 0.5)
      for (let k = -8; k <= 8; k++) {
        const p = spot(s, (k / 8) * town.road.half(s))
        const lift = road.asphalt(...p) - drawn(...p)
        assert(lift > least, `${step} m grid at ${s}, ${k}: ${lift}`)
        if (step <= 2) assert(lift < 0.8, `floating at ${s}, ${k}: ${lift}`)
      }
  }
})

test('the street is smooth enough to drive', () => {
  for (let s = 1; s < road.len - 1; s += 0.5)
    for (const v of [-town.limit(s), 0, town.limit(s)]) {
      const p = spot(s, v),
        yaw = heading(s)
      const grade = (a) => (road.asphalt(...point(p, a, 1)) - road.asphalt(...point(p, a, -1))) / 2
      assert(Math.abs(grade(yaw)) < 0.14, `grade ${grade(yaw)} at ${s}`)
      assert(Math.abs(grade(yaw + Math.PI / 2)) < 0.11, `crossfall ${grade(yaw + Math.PI / 2)} at ${s}`)
      const step = road.asphalt(...point(p, yaw, 0.25)) - road.asphalt(...point(p, yaw, -0.25))
      assert(Math.abs(step) < 0.09, 'step at ' + s)
    }
})

test('tyres touch the drawn triangles, which all face the sky', () => {
  const m = town.group.getObjectByName('Via Fraiteve')
  const { position, normal } = m.geometry.attributes
  for (let i = 0; i < normal.count; i++) assert(normal.getY(i) > 0.3, 'normal ' + i)
  m.updateMatrixWorld(true)
  m.geometry.computeBoundingSphere()
  const ray = new T.Raycaster()
  let worst = 0
  for (let s = 2; s < road.len; s += 3.7)
    for (const v of [-town.limit(s) - 0.78, -0.8, 0.8, town.limit(s) + 0.78]) {
      const [x, z] = spot(s, v),
        y = road.asphalt(x, z)
      ray.set(new T.Vector3(x, y + 4, z), new T.Vector3(0, -1, 0))
      const [hit] = ray.intersectObject(m)
      assert(hit, 'pavement under the tyre at ' + s)
      worst = Math.max(worst, Math.abs(hit.point.y - y))
    }
  assert(worst < 0.02, 'contact error ' + worst)
  let triangles = 0
  town.group.traverse((o) => o.isMesh && (triangles += o.geometry.index.count / 3))
  assert(triangles < 14000, triangles + ' triangles')
  assert(position.count < 5000)
})

test('the mouth meets the edge of the pass without a ledge', () => {
  const { full, half } = street
  const s = full.len
  const yaw = bearing(at(full, s - 2), at(full, s))
  for (let v = -half(s); v <= half(s); v += 0.25) {
    const p = point(full.p.at(-1), yaw + Math.PI / 2, v)
    const step = road.asphalt(...p) - pass.asphalt(...p)
    const d = nearest(pass, p).d
    assert(Math.abs(step) < 0.06, `ledge ${step} at ${v}`)
    // The pass keeps its own surface under every lane the traffic uses.
    if (d < 3.2) assert(step < -0.04, 'covering the pass at ' + v)
    if (d > 3.8) assert(step > 0.01, 'buried at ' + v)
  }
})

test('trees leave the street and only the street', () => {
  const planted = (clear) => {
    const out = []
    const visit = forest({ height: H, land, forestClear: clear }, false)
    visit(
      -130,
      270,
      (x, z) => out.push([x, z]),
      (x, z) => out.push([x, z]),
    )
    return out
  }
  const before = planted(forestClear),
    after = planted(terrain.forestClear)
  assert(before.some((p) => nearest(road, p).d < 3))
  assert(after.every((p) => nearest(road, p).d > 6.4))
  const kept = new Set(after.map(String))
  for (const p of before) if (nearest(road, p).d > 7.5 && p[1] < 380) assert(kept.has(String(p)))
})

test('both stops are open snow with a parked car on the pavement', () => {
  for (const stop of [town.start, town.end]) {
    assert(room(stop.p) > 1.2, 'standing room')
    assert.equal(town.walk(...stop.p), H(...stop.p))
    assert(nearest(pass, stop.p).d > 7, 'off the pass')
    assert(Math.abs(nearest(road, stop.car.p).d) <= town.limit(stop.car.s) + 0.01)
    const apart = distance(stop.p, stop.car.p)
    assert(apart > 2.4 && apart < 8, 'car ' + apart + ' m away')
  }
  assert(distance(town.start.p, at(road, 0)) < 8)
  assert(distance(town.end.p, at(road, road.len)) < 10)
})

test('boots stand on the raised street and the rest of town is untouched', () => {
  for (let s = 2; s < road.len; s += 5) {
    const p = spot(s, 0)
    assert.equal(town.walk(...p), road.asphalt(...p))
  }
  for (const { p } of atlas.areas) assert.equal(town.walk(...p), H(...p))
  for (const [x, z, , , yaw] of town.posts) {
    assert(room([x, z]) > 0.1, 'post in a wall')
    assert(nearest(road, [x, z]).d > 2.8, 'post in the lane')
    assert(Number.isFinite(yaw))
  }
  for (const door of doors)
    if (nearest(road, door.block).d < 12)
      assert(nearest(road, door.block).d > street.half(nearest(road, door.block).s) + 1.3, door.name)
})

test('the street hides far away and comes back', () => {
  town.update([-12369, 3318])
  assert.equal(town.group.visible, false)
  town.update([59, 412])
  assert.equal(town.group.visible, true)
})
