import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { entrances } from '../src/entrances.js'
import { liftLines } from '../src/lift-lines.js'
import { mountainRoad } from '../src/road.js'
import { at, bearing, distance, nearest, point, prepare, wrap } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { resolveVillagePlaces } from '../src/village-landmarks.js'
import { height as survey } from './height.mjs'
import { villageMotors } from '../src/village-motor.js'
import { villageDrives } from '../src/village-drives.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const pass = mountainRoad(atlas.road, survey)
const H = pass.terrain
const snow = createSnowSurface(atlas.runs)
const lines = liftLines(atlas, H)
const doors = entrances(atlas, lines, H).map((d) => fitDoor(d, villageSurface(H, snow, 1.5)))
const walls = [
  ...lines.footprints,
  ...lines.buildings,
  ...lines.lanes,
  ...doors.map((d) => d.block),
  ...resolveVillagePlaces(atlas, H, snow, 1.5).flatMap((p) => p.boxes),
]
const scene = new T.Scene()
const terrain = { height: H, forestClear: (x, z) => x === 1 && z === 2 }
const world = { snow, solids: walls, laneBoxes: [] }
const towns = villageMotors({ scene, terrain }, atlas, world)
const streets = JSON.parse(readFileSync('public/streets.json'))

test('reserve signs for guests, but keep village geometry out of the starting scene', () => {
  assert.equal(scene.children.length, 0)
  assert.equal(world.laneBoxes.length, 24)
  assert.equal(terrain.forestClear(1, 2), true)
  towns.update(atlas.areas[0].p, 9)
  assert.equal(scene.children.length, 0)
})
for (const [area, district] of villageDrives.entries()) {
  if (!district) continue
  const { name, lot } = district
  test(name + ' · car and both terrain resolutions fit every metre of the survey', () => {
    assert.equal(name, atlas.areas[area].name)
    const m = towns.get(area)
    const [x, z] = streets[area].p
    const roads = streets[area].layers
      .slice(1)
      .flat()
      .map((p) => prepare({ p: p.map(([u, v]) => [u + x, v + z]) }))
    const floors = [1.5, 2].map((step) => villageSurface(H, snow, step))
    for (const { line, name } of m.lanes) {
      for (let s = 0; s <= line.len; s++) {
        const p = at(line, s)
        const yaw = bearing(at(line, s - 2), at(line, s + 2))
        assert.ok(m.free(p, yaw), name + ' blocked at ' + s)
        assert.ok(terrain.forestClear(...p))
        assert.equal(snow.contains(...p), false)
        assert.ok(
          floors.every((f) => m.ground(...p) >= f(...p) - 0.01),
          name + ' snow above road at ' + s,
        )
        const grade = (angle) =>
          Math.abs(m.ground(...point(p, angle, 1.35)) - m.ground(...point(p, angle, -1.35))) / 2.7
        assert.ok(grade(yaw) < 0.26 && grade(yaw + Math.PI / 2) < 0.2, name + ' grade at ' + s)
        if (s % 5 === 0)
          assert.ok(
            roads.some((r) => nearest(r, p).d < 3.5),
            name + ' off the map at ' + s,
          )
      }
    }
    const reached = new Set([m.lanes[0]])
    for (const l of reached)
      for (const other of m.lanes) {
        if (
          other.line.p.some((p) => nearest(l.line, p).d < 2) ||
          l.line.p.some((p) => nearest(other.line, p).d < 2)
        )
          reached.add(other)
      }
    assert.equal(reached.size, m.lanes.length)
    towns.update(lot, 19)
    assert.ok(m.group.visible)
    assert.equal(m.signs.boxes.length, 3)
    assert.ok(m.signs.boxes.every((b) => towns.boxes.includes(b)))
    assert.ok(
      m.group.children.every(
        (o) => !o.geometry || o.geometry.attributes.position.array.every(Number.isFinite),
      ),
    )
    assert.equal(towns.floor(...lot), m.ground(...lot))
    towns.update(atlas.areas[0].p, 8)
    assert.equal(m.group.visible, false)
    assert.equal(towns.boxes.length, 0)
    assert.equal(towns.floor(...lot), -Infinity)
    assert.equal(towns.get(area), m)
  })
  test(name + ' · two starts, steer, brake, back up, park in all three bays and get out', () => {
    const m = towns.get(area)
    for (const site of [m.start, m.entry]) {
      const state = m.state(site)
      assert.deepEqual(state.p, site.p)
      assert.ok(m.free(state.p, state.yaw))
      assert.equal(m.pass(state), null)
      assert.ok(state.street)
      assert.equal(state.parked, null)
      const drive = (seconds, input) => {
        for (let k = 0; k < seconds * 120; k++) m.step(state, 1 / 120, input)
      }
      drive(1, { push: true, steer: 0.3 })
      assert.ok(state.speed > 1 && Math.abs(wrap(state.yaw - site.yaw)) > 0.02)
      assert.equal(m.exit(state), null)
      drive(1.8, { brake: true })
      assert.ok(state.speed < 0)
    }
    assert.ok(distance(m.entry.p, lot) > 85)
    assert.equal(m.bays.length, 3)
    for (const b of m.bays) {
      const state = m.state(b)
      assert.equal(state.parked?.bay, b.number)
      assert.ok(m.exit(state))
      assert.ok(!m.parked({ ...state, yaw: b.yaw + Math.PI / 2 }))
      assert.deepEqual(m.state(state).p, b.p)
    }
  })
}
