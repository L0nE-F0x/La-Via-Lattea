import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Euler, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { height } from './height.mjs'
import { baseArrival, fitDoor, parkCar, villageSurface } from '../src/base-ground.js'
import { slideBox } from '../src/contacts.js'
import { approachMask, entrances, insideQuarter } from '../src/entrances.js'
import { forest } from '../src/forest.js'
import { layout } from '../src/guest-journey.js'
import { liftLines } from '../src/lift-lines.js'
import { townMask } from '../src/quarter.js'
import { residents } from '../src/residents.js'
import { bearing, distance, point, prepare } from '../src/routes.js'
import { obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { resolveVillagePlaces } from '../src/village-landmark-sites.js'

const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
const surface = villageSurface(height, snow, 1.5)
atlas.doors = entrances(atlas, lines, height).map((d) => fitDoor(d, surface))
const places = resolveVillagePlaces(atlas, height, snow, 1.5)
const citRoc = atlas.lifts.find((l) => l.name === 'Cit Roc' && l.type === 'chair_lift')
const station = citRoc.stations[0]
const surf = atlas.doors.find((d) => d.partner === 'surf')
const near = ([x, z]) => x > 30 && x < 130 && z > 345 && z < 470

// The ticket office and the rider's parked car, where the game leaves them.
const arrival = baseArrival(atlas.areas[0], citRoc)
const officeAt = point(point(arrival.p, arrival.yaw + Math.PI / 2, 2.86), arrival.yaw, 6.85)
const counter = {
  position: { x: officeAt[0], z: officeAt[1] },
  rotation: { y: arrival.yaw + Math.PI - 0.115 },
}
const vehicle = { position: new Vector3(), rotation: new Euler() }
parkCar(vehicle, arrival.p, arrival.yaw, surface)
const existing = [
  ...lines.footprints,
  ...lines.lanes,
  ...lines.buildings,
  ...atlas.doors.map((d) => d.block),
  ...places.flatMap((p) => p.boxes),
  [counter.position.x, counter.position.z, 6, 5, counter.rotation.y],
  [vehicle.position.x, vehicle.position.z, 2.07, 4.4, vehicle.rotation.y],
].filter(near)

// Materials need a page only for their lettering and textures.
const paint = new Proxy(
  {},
  { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => paint), set: () => true },
)
globalThis.matchMedia = () => ({ matches: false })
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) }
TextureLoader.prototype.load = () => new Texture()
GLTFLoader.prototype.loadAsync = () => new Promise(() => {})
const { createCitRocSquare, squarePlan, PAD, STEPS } = await import('../src/cit-roc-square.js')
const plan = squarePlan(height, snow)

const corners = ([x, z, w, d, yaw]) =>
  [-1, 0, 1].flatMap((i) =>
    [-1, 0, 1].map((j) => point(point([x, z], yaw + Math.PI / 2, (i * w) / 2), yaw, (j * d) / 2)),
  )

// Walk as the game does: small steps, then out of every solid footprint.
function stroll(points, boxes, radius = 0.33) {
  const p = [...points[0]],
    trail = [[...p]]
  for (const target of points.slice(1)) {
    for (let i = 0; i < 1200 && distance(p, target) > 0.12; i++) {
      const yaw = bearing(p, target),
        d = Math.min(0.06, distance(p, target))
      p[0] += Math.sin(yaw) * d
      p[1] += Math.cos(yaw) * d
      for (const box of boxes) slideBox(p, box, radius)
      trail.push([...p])
    }
    assert(distance(p, target) < 0.3, `stuck at ${p.map((v) => v.toFixed(2))} on the way to ${target}`)
  }
  return trail
}

test('the square stands clear of the shops, the lift, the bar, the office and the road', () => {
  for (const box of plan.guestBoxes)
    for (const q of corners(box)) {
      assert(q[0] > 40 && q[0] < 120 && q[1] > 365 && q[1] < 452, `inside the site: ${q}`)
      assert(!insideQuarter(q, atlas.quarter))
      assert(!snow.contains(...q), 'off the pistes')
      for (const other of existing) assert.equal(slideBox([...q], other, 0.9), 0, `${q} against ${other}`)
      assert(distance(q, surf.p) > 2.2, 'the shop door stays open')
      assert(distance(q, station.entrance) > 15 && distance(q, atlas.areas[0].p) > 15)
    }
})

test('the terrace meets the hillside and the steps reach the ground', () => {
  const U = PAD.w / 2,
    V = PAD.d / 2
  assert(plan.risers >= 5 && plan.risers <= 9, `${plan.risers} risers`)
  assert(plan.rise > 0.1 && plan.rise <= STEPS.rise + 1e-9, `riser ${plan.rise}`)
  for (let u = -U; u <= U; u += 0.4) {
    const gap = plan.level - plan.ground(...plan.at(u, -V))
    assert(gap > 0.02 && gap < 0.3, `uphill edge ${gap.toFixed(2)} m above the snow at ${u}`)
  }
  const end = plan.at(STEPS.u, plan.reach + 0.5)
  assert(plan.level - plan.ground(...end) > 0.75, 'a real flight of steps')
  assert(Math.abs(plan.foot - plan.ground(...end)) < 0.12)
})

test('the floor never drops below the terrain and has no hidden ledges', () => {
  for (let x = 40; x <= 120; x += 0.5)
    for (let z = 357; z <= 452; z += 0.5) assert(plan.walk(x, z) >= height(x, z), `${x}, ${z}`)
  assert.equal(plan.walk(59, 412), height(59, 412))
  // Sample every open direction. A wall may separate two levels, but a
  // step the player can take must stay below a comfortable stride.
  const solids = plan.boxes
  const open = (p) => !solids.some((b) => slideBox([...p], b, 0.33) > 0)
  for (let x = 81; x < 99; x += 0.1)
    for (let z = 373; z < 392; z += 0.1) {
      if (!open([x, z])) continue
      for (const q of [
        [x + 0.1, z],
        [x, z + 0.1],
      ])
        if (open(q)) {
          const change = Math.abs(plan.walk(...q) - plan.walk(x, z))
          assert(change < 0.17, `${change.toFixed(2)} m ledge at ${x.toFixed(1)}, ${z.toFixed(1)}`)
        }
    }
})

test('a normal body walks from the shop to the lift and back, and to each meeting point', () => {
  const boxes = [...existing, ...plan.boxes]
  const { spots, route } = plan
  for (const [name, { p, yaw }] of Object.entries(spots)) {
    assert(Number.isFinite(yaw))
    if (name === 'shop' || name === 'lift') continue
    for (const b of boxes) assert.equal(slideBox([...p], b, 0.4), 0, `${name} stands clear`)
  }
  const down = stroll(route, boxes),
    up = stroll([...route].reverse(), boxes)
  for (const trail of [down, up]) {
    assert(
      trail.some((p) => plan.raised(...p)),
      'uses the terrace',
    )
    let climb = 0
    for (let i = 1; i < trail.length; i++)
      climb = Math.max(climb, Math.abs(plan.walk(...trail[i]) - plan.walk(...trail[i - 1])))
    assert(climb < 0.1, `smooth underfoot (${climb.toFixed(3)} m)`)
  }
  stroll([spots.steps.p, spots.meeting.p, spots.coffee.p, spots.lift.p], boxes)
  // The slope beside the terrace is still a way down without the steps.
  assert(distance(route[0], surf.p) < 0.05)
  stroll([...route.slice(0, -7), [99, 377], [100, 386], spots.coffee.p], boxes)
  // Leaning on the parapet from above never drops the player through it.
  const p = plan.at(-2, 2)
  for (let i = 0; i < 200; i++) {
    const [x, z] = plan.at(-2, 9)
    const yaw = bearing(p, [x, z])
    p[0] += Math.sin(yaw) * 0.06
    p[1] += Math.cos(yaw) * 0.06
    for (const b of plan.boxes) slideBox(p, b, 0.33)
  }
  assert(plan.raised(...p))
})

test('villagers and the daily guest keep their way around the square', () => {
  const cover = gunzipSync(readFileSync('public/cover.vl'))
  const atDoor = approachMask(atlas.doors),
    inTown = townMask(atlas.quarter)
  const terrain = {
    height,
    land(x, z) {
      const i = Math.floor((x + 20000) / 5) + Math.floor((z + 9000) / 5) * 5600
      return (cover[i >>> 2] >>> ((i & 3) * 2)) & 3
    },
    forestClear: (x, z) =>
      lines.liftClear(x, z) || inTown(x, z) || snow.contains(x, z) || atDoor(x, z) || plan.clear(x, z),
  }
  const world = {
    ...lines,
    snow,
    places,
    counter,
    vehicle,
    laneBoxes: [...lines.lanes, ...places.flatMap((p) => p.boxes), ...plan.guestBoxes],
  }
  const free = obstacleIndex(world, atlas)
  const inside = (p, pad) => plan.guestBoxes.some((b) => slideBox([...p], b, pad) > 0)
  const steps = layout(0, atlas, world, terrain, free)
  let round
  do round = steps.next()
  while (!round.done)
  assert(round.value, 'Alice still has a full day')
  for (const part of ['street', 'cafe'])
    for (const p of round.value.points[part]) assert(!inside(p, 0.5), `Alice on the ${part} at ${p}`)
  const visit = residents(atlas, world, height, free)
  const seen = new Set()
  for (let t = 0; t < 40; t += 0.2)
    visit([85, 405], t, 0, 0, false, [], (g, q) => {
      seen.add(g)
      assert(!inside([q.x, q.z], 0.4), `${g.name} clear of the square`)
    })
  assert(seen.size >= 10, `${seen.size} residents near the square`)
  // Trunks and boulders on the route would leave no room for a person.
  const blocked = (x, z, r) =>
    plan.route.slice(1).some((b, i) => {
      const a = plan.route[i]
      const t = Math.max(
        0,
        Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / distance(a, b) ** 2),
      )
      return distance([x, z], [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]) < r
    })
  forest(terrain, false)(
    90,
    400,
    (x, z) => assert(!blocked(x, z, 2), `tree at ${x}, ${z}`),
    (x, z) => assert(!blocked(x, z, 2), `rock at ${x}, ${z}`),
  )
})

test('the built scene stays grounded, finite and within a small draw budget', () => {
  const scene = new Scene()
  const square = createCitRocSquare({ scene, terrain: { height } }, atlas, { snow })
  const draws = square.group.children.filter((m) => m.isMesh)
  assert(draws.length <= 11, `${draws.length} static draws`)
  let triangles = 0
  for (const m of draws) {
    const { position, normal } = m.geometry.attributes
    assert([...position.array, ...normal.array].every(Number.isFinite), m.name)
    // Only one of the two sets of cars is ever visible.
    if (m.name !== 'Parked cars distant') triangles += m.geometry.index.count / 3
  }
  assert(triangles < 75000, `${triangles} triangles`)

  // Look straight down on the slabs, the treads and the snow bank. The
  // floor used for walking must match what is drawn.
  scene.updateMatrixWorld(true)
  const ray = new Raycaster()
  const top = (x, z, names) => {
    ray.set(new Vector3(x, plan.level + 0.6, z), new Vector3(0, -1, 0))
    return ray.intersectObjects(draws.filter((m) => names.includes(m.name)))[0]?.point.y
  }
  const floors = ['Square stone', 'Square snow']
  for (const v of [-2.8, -1.5, 0, 1.5, 2.6]) {
    const p = plan.at(STEPS.u, v)
    assert(Math.abs(top(...p, floors) - plan.walk(...p)) < 0.06, `slab at ${v}`)
  }
  for (let i = 1; i < plan.risers; i++)
    for (const u of [-1, 0, 1]) {
      const p = plan.at(STEPS.u + u, PAD.d / 2 + (i - 0.5) * STEPS.tread)
      const tread = top(...p, floors)
      assert(Math.abs(tread - plan.walk(...p)) < 0.09, `tread ${i}: ${(tread - plan.walk(...p)).toFixed(3)}`)
      assert(tread > plan.ground(...p) - 0.02, `tread ${i} above the snow`)
    }
  const bank = square.group.getObjectByName('Square snow').geometry.attributes
  const hidden = (hit) => hit.face.normal.y < 0
  for (const d of [0.2, 0.5, 0.9]) {
    for (const [u, v] of [
      [1, -PAD.d / 2 - d],
      [PAD.w / 2 + d, -2],
      [PAD.w / 2 + d * 0.7, -PAD.d / 2 - d * 0.7],
    ]) {
      const [x, z] = plan.at(u, v)
      ray.set(new Vector3(x, plan.level + 0.6, z), new Vector3(0, -1, 0))
      const hits = ray.intersectObject(square.group.getObjectByName('Square snow'))
      assert(hits.length && !hidden(hits[0]), `bank faces the sky at ${u}, ${v}`)
    }
    const p = plan.at(1, -PAD.d / 2 - d)
    assert(Math.abs(top(...p, ['Square snow']) - Math.max(plan.walk(...p), plan.ground(...p))) < 0.07)
  }
  for (let i = 0; i < bank.normal.count; i++) {
    // A zero or inverted normal would leave a black patch in the snow.
    const length = Math.hypot(bank.normal.getX(i), bank.normal.getY(i), bank.normal.getZ(i))
    assert(length > 0.9, `normal ${i}`)
  }

  // Everybody stands on the snow.
  for (const { p } of plan.people) assert(Math.abs(surface(...p) - height(...p)) < 0.08)

  // Draw the figures from far away, then close up, then far away again.
  const people = square.group.getObjectByName('Square people')
  square.update([60, 300], 1)
  assert(square.group.visible && people.visible)
  for (let i = 0; i < 12; i++) square.update(plan.spots.meeting.p, 2 + i / 60)
  assert(!people.visible, 'articulated figures take over')
  const actors = square.group.children.filter((m) => !m.isMesh && m.visible)
  assert.equal(actors.length, plan.people.length + 1)
  square.update([60, 300], 4)
  assert(people.visible && actors.every((a) => !a.visible))
  square.update([2000, 2000], 5)
  assert(!square.group.visible)

  assert.equal(square.interaction(plan.spots.coffee.p), 'coffee')
  assert.equal(square.interaction(plan.spots.meeting.p), 'lesson')
  assert.equal(square.interaction(surf.p), null)
  square.dispose()
  assert.equal(scene.children.length, 0)
})
