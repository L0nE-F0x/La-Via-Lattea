import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Group, Texture, TextureLoader } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { baseArrival, fitDoor, parkCar, placeOffice, treadDepth, villageSurface } from '../src/base-ground.js'
import { slideBox } from '../src/contacts.js'
import { doorAt, entrances } from '../src/entrances.js'
import { liftLines } from '../src/lift-lines.js'
import { distance, nearest, point, smoothRoad } from '../src/routes.js'
import { obstacleIndex } from '../src/slope-traffic.js'
import { residents } from '../src/residents.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
const road = { p: smoothRoad(atlas.road) }

test('near terrain triangles share their drawn diagonal and the snow ribbon sits above them', () => {
  // Only the far corner rises. Bilinear filtering would lift both halves.
  const surface = villageSurface((x, z) => (x === 2 && z === 2 ? 2 : 0), { pisteHeight: () => 0.07 }, 2)
  assert.equal(surface(0.75, 0.75), 0.07)
  assert.equal(surface(1, 1), 0.07)
  assert.equal(surface(1.5, 1.5), 1.07)
})

test('every sill clears the slope and each map arrival leaves room beyond the last step', () => {
  const entries = entrances(atlas, lines, height)
  for (const step of [1.5, 2]) {
    const ground = villageSurface(height, snow, step)
    const doors = entries.map((door) => fitDoor(door, ground))
    const free = obstacleIndex({ ...lines, laneBoxes: lines.lanes }, { ...atlas, doors })
    for (const door of doors) {
      const { p, wall, yaw, h, block, steps, building, name } = door
      assert(free(p, 0.4), name)
      const edge = point(wall, yaw, treadDepth(steps))
      assert(!free(edge, 0.05) && slideBox([...edge], block, 0.05), name)
      assert.equal(doorAt(doors, point(edge, yaw, 0.4)), door)
      const front = point(wall, yaw, 0.53)
      for (let i = -10; i <= 10; i++) {
        const y = ground(...point(front, yaw + Math.PI / 2, i * 0.09))
        assert(y - h < 0.068 && h - y < (steps ? 1 : 0.1), name)
      }
      if (building === undefined) continue
      const [x, z, w, d, r] = lines.buildings[building]
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          const q = point(point([x, z], r, (s * d) / 2), r + Math.PI / 2, (t * w) / 2)
          assert(h - ground(...q) < 9.36, name + ' · foundation')
        }
    }
  }
})

test('base arrivals leave room for the ticket queue, pedestrians and lift equipment', async (t) => {
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  t.mock.method(GLTFLoader.prototype, 'loadAsync', () => new Promise(() => {}))
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { ticketDetails } = await import('../src/architecture.js')
  const vehicle = new Group(),
    counter = new Group()
  const office = ticketDetails(counter)
  const world = { ...lines, counter, vehicle, laneBoxes: lines.lanes }
  const free = obstacleIndex(world, atlas)
  const ground = villageSurface(height, snow, 2)
  for (const area of atlas.areas) {
    const dist = (line) => distance(area.p, line.p[0])
    const lift = atlas.lifts.reduce((a, b) => (dist(a) < dist(b) ? a : b))
    const { p, yaw } = baseArrival(area, lift)
    placeOffice(counter, office, p, yaw, area.name === 'Montgenèvre', ground)
    parkCar(vehicle, p, yaw, ground)
    const footprint = (o, w, d) => [o.position.x, o.position.z, w, d, o.rotation.y]
    const booth = footprint(counter, 4.1, 3.06)
    const car = footprint(vehicle, 2.07, 4.4)
    assert.equal(office.obstacles.length, 3)
    assert(distance(p, area.p) < 5 && free(p, 0.75))
    assert(distance(p, booth) < 10)
    const fixtures = [car, booth, ...office.obstacles]
    const infrastructure = [...lines.footprints, ...lines.lanes, ...lines.buildings].filter((b) =>
      slideBox([...p], b, 16),
    )
    const carpets = atlas.lifts.filter((l) => l.carpet && nearest(l, p).d < 16)
    for (const item of fixtures) {
      const [, , w, d, r] = item
      assert(!free(item), area.name + ' · fixture is missing from guest routes')
      assert(nearest(road, item).d > 9)
      for (const u of [-w / 2, 0, w / 2])
        for (const v of [-d / 2, 0, d / 2]) {
          const q = point(point(item, r, v), r + Math.PI / 2, u)
          assert(
            infrastructure.every((b) => !slideBox([...q], b, 0.6)),
            area.name + ' · station or building',
          )
          assert(
            carpets.every((l) => nearest(l, q).d > 2.1),
            area.name + ' · covered belt',
          )
        }
    }
    // Walk up to the sill from the actual arrival point.
    const desk = point(booth, booth[4], 1.98)
    for (let i = 0; i <= 32; i++) {
      const q = p.map((n, k) => n + ((desk[k] - n) * i) / 32)
      assert(
        fixtures.every((b) => !slideBox([...q], b, 0.36)),
        area.name + ' · approach',
      )
    }
    const visit = residents(atlas, world, height, free)
    let walkers = 0
    for (let t = 0; t <= 25; t += 0.25)
      visit(p, t, yaw, 0, false, [], (_, q) => {
        if (distance([q.x, q.z], p) > 25) return
        walkers++
        assert(
          fixtures.every((b) => !slideBox([q.x, q.z], b, 0.41)),
          area.name + ' · walker',
        )
      })
    assert(walkers > 100)
  }
})
