import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { mountainRoad } from '../src/road.js'
import { createMountainArrival } from '../src/mountain-arrival.js'
import { createTownDrive } from '../src/sestriere-drive.js'
import { createTownMotor } from '../src/town-motor.js'
import { at, bearing, prepare, distance, nearest } from '../src/routes.js'
import { entrances, insideQuarter } from '../src/entrances.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { promenade, squarePlaces, inRing } from '../src/sestriere-centre.js'
import { fraiteveSquare, kandaharLot } from '../src/centre-survey.js'
import { boxDistance } from '../src/town-lanes.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const pass = mountainRoad(atlas.road, height),
  H = pass.terrain
const lines = liftLines(atlas, H)
const snow = createSnowSurface(atlas.runs)
const doors = entrances(atlas, lines, H).map((d) => fitDoor(d, villageSurface(H, snow, 1.5)))
const walls = [...lines.footprints, ...lines.buildings, ...lines.lanes, ...doors.map((d) => d.block)].filter(
  ([x, z]) => x > -500 && x < 400 && z > -210 && z < 485,
)
const world = { road: pass, snow, solids: walls, lanes: [], buildings: lines.buildings }
const view = {
  scene: new T.Scene(),
  trunks: [],
  terrain: { height: H, nearStep: 1.5, forestClear: () => false },
}
const drive = createTownDrive(view, atlas, world)
const valley = createMountainArrival(view, atlas, world)
const motor = createTownMotor(view, atlas, world, drive, valley)

test('regional polygons replace the box houses and include the cinema and Du Col', () => {
  assert.equal(atlas.quarter.filter((b) => b.survey).length, 100)
  assert.equal(atlas.houses.filter(([x, z]) => x > -440 && x < 310 && z > -200 && z <= 332).length, 0)
  for (const [site, p] of [
    ['cinema', [-35, 182]],
    ['du-col', [157, 195]],
    ['fraiteve', [-65, 208]],
  ]) {
    assert(
      insideQuarter(
        p,
        atlas.quarter.filter((b) => b.site === site),
      ),
    )
  }
})

test('the whole walk from the Kandahar arcade to the cinema clears solid walls, posts and doorsteps', () => {
  const line = prepare({ p: promenade })
  assert(distance(doors.find((d) => d.partner === 'surf').p, line.p[0]) < 0.5)
  assert(line.len > 490 && line.len < 510)
  const blocks = [...walls, ...drive.posts, ...motor.posts]
  for (let s = 0; s < line.len; s += 0.25) {
    const p = at(line, s)
    assert(!insideQuarter(p, atlas.quarter), String(p))
    for (const b of blocks) assert(boxDistance(b, ...p) > 0.53, 'obstruction at ' + p)
  }
  for (const { p, name } of squarePlaces) {
    assert(!insideQuarter(p, atlas.quarter))
    assert(
      blocks.every((b) => boxDistance(b, ...p) > 0.5),
      name,
    )
    assert(Number.isFinite(motor.walk(...p)))
  }
  for (const { p } of squarePlaces.slice(0, 2)) {
    assert(inRing(...p, fraiteveSquare))
    assert(motor.edge(...p) > 2)
  }
})

test('all central streets fit the full vehicle and physically connect to the existing drive', () => {
  const lanes = [...motor.centre.lanes, motor.centre.link]
  let total = 0
  for (const { line, name } of lanes) {
    total += line.len
    for (let s = 0; s <= line.len; s += 1.5) {
      const p = at(line, s),
        yaw = bearing(at(line, s - 1), at(line, s + 1))
      assert(motor.free(p, yaw), name + ' blocked at ' + p)
      assert(Number.isFinite(motor.ground(...p)))
      assert(motor.street(...p), name + ' missing on radar')
    }
  }
  assert(total > 2700)
  const roads = [...lanes.map((l) => l.line), drive.road, motor.sites.sp]
  const reached = new Set([drive.road])
  for (let i = 0; i < roads.length; i++)
    for (const road of roads) {
      if (reached.has(road)) continue
      if (
        [...reached].some(
          (r) => r.p.some((p) => nearest(road, p).d < 4) || road.p.some((p) => nearest(r, p).d < 4),
        )
      )
        reached.add(road)
    }
  assert.equal(reached.size, roads.length)
})

test('each Kandahar parking space is inside the mapped lot with an exit on foot', () => {
  const bays = motor.bays.filter((b) => b.name === 'Piazzale Kandahar')
  assert.equal(bays.length, 22)
  for (const bay of bays) {
    const state = motor.state(bay)
    assert(inRing(...bay.p, kandaharLot))
    assert.equal(state.parked?.bay, bay.number)
    assert(motor.exit(state))
  }
})
