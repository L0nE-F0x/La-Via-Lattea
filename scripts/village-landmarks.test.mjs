import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { baseArrival, fitDoor, parkCar, placeOffice, villageSurface } from '../src/base-ground.js'
import { slideBox } from '../src/contacts.js'
import { entrances, insideQuarter } from '../src/entrances.js'
import { forest } from '../src/forest.js'
import { liftLines } from '../src/lift-lines.js'
import { parkRun, parkShape, parkSite } from '../src/park-shape.js'
import { townMask } from '../src/quarter.js'
import { residents } from '../src/residents.js'
import { mountainRoad } from '../src/road.js'
import { distance, nearest, point, prepare } from '../src/routes.js'
import { obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface } from '../src/snow-surface.js'
import {
  VILLAGE_SITES,
  createVillageLandmarks,
  landmarkClearMask,
  localToWorld,
  resolveVillagePlaces,
  solarNightLevel,
} from '../src/village-landmarks.js'
import { height as rawHeight } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
atlas.runs.forEach(prepare)
const road = mountainRoad(atlas.road, rawHeight)
const H = road.terrain
const snow = createSnowSurface(atlas.runs)
const lines = liftLines(atlas, H)
const surface15 = villageSurface(H, snow, 1.5)
const surface20 = villageSurface(H, snow, 2.0)
const doors = entrances(atlas, lines, H).map((d) => fitDoor(d, surface15))
const inTown = townMask(atlas.quarter)
const parkSh = parkShape(parkRun(atlas.runs, parkSite.run), H, parkSite)

const coverRaw = gunzipSync(readFileSync('public/cover.vl'))
const coverMask = new Uint8Array(coverRaw.buffer, coverRaw.byteOffset, coverRaw.byteLength)
function land(x, z) {
  const i = Math.floor((x + 20000) / 5),
    j = Math.floor((z + 9000) / 5)
  return i < 0 || i >= 5600 || j < 0 || j >= 4000 ? 0 : (coverMask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
}

function pisteClearance(p) {
  let best = Infinity
  for (const r of atlas.runs) {
    if (r.diff === 4) continue
    for (let i = 1; i < r.p.length; i++) {
      const [x, z] = r.p[i - 1],
        [X, Z] = r.p[i]
      const u = X - x,
        v = Z - z,
        l2 = u * u + v * v || 1
      const t = Math.max(0, Math.min(1, ((p[0] - x) * u + (p[1] - z) * v) / l2))
      const d = Math.hypot(p[0] - x - t * u, p[1] - z - t * v)
      const w0 = r.widths?.[i - 1] ?? r.width
      const w1 = r.widths?.[i] ?? r.width
      best = Math.min(best, d - (w0 + (w1 - w0) * t) * 0.5)
    }
  }
  return best
}

function walkPathLength(from, to, freeFn) {
  const step = 1.5
  const gx = (p) => Math.round((p[0] - from[0]) / step)
  const gz = (p) => Math.round((p[1] - from[1]) / step)
  const tx = gx(to),
    tz = gz(to)
  const seen = new Set(['0,0'])
  const q = [[0, 0, 0]]
  for (let head = 0; head < q.length; head++) {
    const [x, z, d] = q[head]
    if (Math.hypot(x - tx, z - tz) <= 1.5) return d * step
    if (d > 60) continue
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const nx = x + dx,
        nz = z + dz
      if (Math.abs(nx) > 50 || Math.abs(nz) > 50) continue
      const k = `${nx},${nz}`
      if (seen.has(k)) continue
      seen.add(k)
      const wp = [from[0] + nx * step, from[1] + nz * step]
      if (!freeFn(wp, 0.55)) continue
      q.push([nx, nz, d + Math.hypot(dx, dz)])
    }
  }
  return Infinity
}

function mockBrowserEnv(t) {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  t.mock.method(GLTFLoader.prototype, 'loadAsync', () => new Promise(() => {}))
  const paint = new Proxy(
    {},
    {
      get: (_, prop) => {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => ({ addColorStop() {} })
        }
        return () => paint
      },
    },
  )
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => paint }),
    fonts: { check: () => true, load: async () => [] },
  }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
}

test('all nine village landmarks have unique identities, regional languages, and valid places schema', () => {
  const places = resolveVillagePlaces(atlas, H, snow, 1.5)
  assert.equal(places.length, 9)
  assert.equal(VILLAGE_SITES.length, 9)

  const names = new Set()
  const cafes = new Set()
  const styles = new Set()
  for (let i = 0; i < 9; i++) {
    const place = places[i]
    assert.equal(place.area, i)
    assert.equal(place.areaName, atlas.areas[i].name)
    assert.equal(place.country, i === 8 ? 'FR' : 'IT')
    assert.equal(place.lang, i === 8 ? 'fr' : 'it')
    assert.equal(place.p.length, 2)
    assert.equal(place.service.length, 2)
    assert.equal(place.visit.p.length, 2)
    assert(Number.isFinite(place.yaw) && Number.isFinite(place.visit.yaw))
    assert(place.boxes.length >= 2, `${place.areaName} should publish physical solid boxes`)
    names.add(place.name)
    cafes.add(place.cafe)
    styles.add(place.style)
  }
  assert.equal(names.size, 9, 'each village gathering place needs a unique local-language name')
  assert.equal(cafes.size, 9, 'each village needs a unique outdoor café counter name')
  assert.equal(styles.size, 9, 'no two villages may share the same architectural builder')
})

test('all nine landmarks clear pistes, road, lifts, buildings, doors, trees, ticket office, car, and walkers with accessible service spots', async (t) => {
  mockBrowserEnv(t)
  const { ticketDetails } = await import('../src/architecture.js')
  const places = resolveVillagePlaces(atlas, H, snow, 1.5)
  const clearMask = landmarkClearMask(places)
  const visitForest = forest(
    {
      land,
      height: H,
      forestClear: (x, z) => lines.liftClear(x, z) || inTown(x, z) || snow.contains(x, z),
      temporaryClear: () => false,
    },
    false,
  )
  const staticBoxes = [
    ...lines.buildings,
    ...lines.footprints,
    ...lines.lanes,
    ...doors.map((d) => d.block),
    ...atlas.towers.map(([x, z, , r = 12]) => [x, z, r * 2, r * 2, 0]),
    ...parkSh.keepOut,
  ]
  const counter = new T.Group(),
    vehicle = new T.Group()
  const office = ticketDetails(counter)

  for (const place of places) {
    const area = atlas.areas[place.area]
    const lift = atlas.lifts.reduce((a, b) => (distance(area.p, a.p[0]) < distance(area.p, b.p[0]) ? a : b))
    const station =
      lines.stations.find((st) => st.l === lift && st.dir > 0) ||
      lines.stations.reduce((a, b) => (distance(area.p, a.entrance) < distance(area.p, b.entrance) ? a : b))
    const arrival = baseArrival(area, lift)
    placeOffice(counter, office, arrival.p, arrival.yaw, place.country === 'FR', surface15)
    parkCar(vehicle, arrival.p, arrival.yaw, surface15)

    const booth = [counter.position.x, counter.position.z, 4.1, 3.06, counter.rotation.y]
    const car = [vehicle.position.x, vehicle.position.z, 2.07, 4.4, vehicle.rotation.y]
    const fixtures = [car, booth, ...office.obstacles]
    const desk = point(booth, booth[4], 1.98)
    const camP = point(arrival.p, arrival.yaw, -5)

    const trees = [],
      rocks = []
    visitForest(
      arrival.p[0],
      arrival.p[1],
      (tx, tz, _, d2) => {
        if (d2 < 105 ** 2) trees.push([tx, tz])
      },
      (rx, rz, _, d2) => {
        if (d2 < 105 ** 2) rocks.push([rx, rz])
      },
    )

    const baseWorld = {
      ...lines,
      laneBoxes: lines.lanes,
      counter,
      vehicle,
      hut: { position: { x: 1e6, z: 1e6 }, rotation: { y: 0 } },
    }
    const freeBase = obstacleIndex(baseWorld, { ...atlas, doors })
    const withLandmarks = obstacleIndex(
      { ...baseWorld, laneBoxes: [...lines.lanes, ...place.boxes] },
      { ...atlas, doors },
    )

    // Collect 25s of resident pedestrian walking loops around this base
    const walkLoop = residents(atlas, baseWorld, H, freeBase)
    const walkers = []
    for (let sec = 0; sec <= 25; sec += 0.25) {
      walkLoop(arrival.p, sec, arrival.yaw, 0, false, [], (_, q) => {
        if (distance([q.x, q.z], arrival.p) < 65) walkers.push([q.x, q.z])
      })
    }

    const nearBoxes = [...staticBoxes, ...fixtures].filter((b) => distance(place.p, b) < 85)

    assert(clearMask(place.p[0], place.p[1]), `${place.areaName} clear mask must cover landmark center`)

    // Verify all 9 corners & midpoints of the landmark envelope
    for (const u of [-place.w / 2, 0, place.w / 2]) {
      for (const v of [-place.d / 2, 0, place.d / 2]) {
        const q = localToWorld(place.p, place.yaw, u, v)
        assert(pisteClearance(q) >= 2.0, `${place.areaName} footprint intrudes on groomed piste`)
        assert(nearest(road, q).d >= 7.5, `${place.areaName} footprint too close to road`)
        assert(!lines.liftClear(q[0], q[1]), `${place.areaName} footprint intersects liftClear`)
        assert(
          atlas.lifts.every((l) => nearest(l, q).d >= (l.carpet ? 4.0 : 6.0)),
          `${place.areaName} footprint too close to lift line`,
        )
        assert(
          lines.stations.every(
            (st) => distance(q, st.center) >= 10 && distance(q, st.entrance) >= 6 && distance(q, st.lane) >= 7,
          ),
          `${place.areaName} footprint too close to lift station`,
        )
        if (place.area === 0) {
          assert(!insideQuarter(q, atlas.quarter), 'Sestriere landmark must stay outside piazza quarter blocks')
          assert(distance(q, [-120.4, 446.5]) > 20, 'Sestriere landmark must stay clear of Sant’Edoardo')
        }
        assert(
          atlas.huts.every((h) => distance(q, h.p) >= 13),
          `${place.areaName} footprint too close to mountain hut`,
        )
        assert(
          doors.every((dr) => distance(q, dr.p) >= 3.5 && distance(q, dr.wall) >= 3.5),
          `${place.areaName} footprint intrudes on shop/cafe doorway`,
        )
        assert(
          nearBoxes.every((b) => !slideBox([...q], b, 0.9)),
          `${place.areaName} footprint overlaps existing building/fixture box`,
        )
        assert(
          trees.every((tr) => distance(q, tr) >= 2.8),
          `${place.areaName} footprint collides with forest tree`,
        )
        assert(
          rocks.every((rk) => distance(q, rk) >= 0.9),
          `${place.areaName} footprint collides with boulder`,
        )
        assert(
          walkers.every((wk) => distance(q, wk) >= 0.8),
          `${place.areaName} footprint intrudes on resident pedestrian loop`,
        )
      }
    }

    // Approach from arrival.p to ticket office desk and arrival camera remain completely clear
    for (let k = 0; k <= 20; k++) {
      const a = [arrival.p[0] + ((desk[0] - arrival.p[0]) * k) / 20, arrival.p[1] + ((desk[1] - arrival.p[1]) * k) / 20]
      assert(
        place.boxes.every((b) => !slideBox([...a], b, 1.5)),
        `${place.areaName} blocks arrival -> ticket desk approach`,
      )
    }
    assert(
      place.boxes.every((b) => !slideBox([...camP], b, 3.0) && !slideBox([...arrival.p], b, 3.0)),
      `${place.areaName} crowds arrival spawn or camera`,
    )

    // Service outdoor meeting spot is clear, off-piste, outside landmark boxes, and walkable
    assert(withLandmarks(place.service, 0.6), `${place.areaName} service point is blocked`)
    assert(pisteClearance(place.service) >= 1.2, `${place.areaName} service point sits too close to piste`)
    assert(
      place.boxes.every((b) => !slideBox([...place.service], b, 0.55)),
      `${place.areaName} service point overlaps own solid box`,
    )
    const walkArrival = walkPathLength(arrival.p, place.service, withLandmarks)
    const walkLift = walkPathLength(place.service, station.entrance, withLandmarks)
    assert(Number.isFinite(walkArrival), `${place.areaName} service point unreachable on foot from arrival`)
    assert(Number.isFinite(walkLift), `${place.areaName} service point unreachable on foot from nearest lift`)

    // Safe guide visit pose is unobstructed
    assert(withLandmarks(place.visit.p, 0.65), `${place.areaName} visit pose is blocked`)
    assert(
      trees.every((tr) => distance(place.visit.p, tr) >= 1.5),
      `${place.areaName} visit pose intersects a tree`,
    )
  }
})

test('built 3D landmarks batch geometry, share materials, ground every plinth on both terrain grids, and vary silhouettes', (t) => {
  mockBrowserEnv(t)
  for (const nearStep of [1.5, 2.0]) {
    const scene = new T.Scene()
    const view = { scene, terrain: { height: H, nearStep } }
    const world = { snow }
    const system = createVillageLandmarks(view, atlas, world)

    assert.equal(system.places.length, 9)
    assert.equal(system.group.parent, scene)
    assert(system.boxes.length >= 18)

    // Zero extra PointLights added to the scene (strictly respects daylight.js light budget)
    let pointLights = 0
    scene.traverse((obj) => {
      if (obj.isPointLight) pointLights++
    })
    assert.equal(pointLights, 0, 'landmarks must not add dynamic PointLights beyond daylight.js pool')

    const seenMaterials = new Set()
    const silhouetteProfiles = []

    for (const item of system.built) {
      const { place, root } = item
      assert(item.drawCount <= 12, `${place.areaName} exceeded draw-call budget (${item.drawCount})`)
      assert(item.lightCount >= 3, `${place.areaName} needs night light sources`)
      assert(item.windowTriangles >= 12, `${place.areaName} needs recessed windows`)
      assert(item.signQuads >= 2, `${place.areaName} needs local-language main sign + café board`)

      // Compute full local bounding box and validate finite positions & shared materials
      const box = new T.Box3()
      let totalVerts = 0
      let litGlowVerts = 0
      let darkOrDimGlowVerts = 0
      root.traverse((child) => {
        if (!child.isMesh) return
        seenMaterials.add(child.material)
        const pos = child.geometry.attributes.position
        totalVerts += pos.count
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            y = pos.getY(i),
            z = pos.getZ(i)
          assert(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${place.areaName} NaN vertex`)
        }
        if (child.name === 'windows') {
          const glow = child.geometry.attributes.glow
          for (let i = 0; i < glow.count; i++) {
            const lum = glow.getX(i) + glow.getY(i) + glow.getZ(i)
            if (lum > 1.2) litGlowVerts++
            else darkOrDimGlowVerts++
          }
        }
        if (child !== item.decalMesh && child !== item.spillMesh && !item.animRoot.children.includes(child.parent)) {
          child.geometry.computeBoundingBox()
          box.union(child.geometry.boundingBox)
        }
      })

      assert(totalVerts > 500, `${place.areaName} geometry too sparse (${totalVerts} verts)`)
      assert(litGlowVerts > 0, `${place.areaName} windows must include warm lit panes`)
      assert(darkOrDimGlowVerts > 0, `${place.areaName} windows should vary warm/dim occupancy`)

      // Grounding check against both 1.5m and 2.0m surface grids: plinth must extend well below lowest corner
      const surf = villageSurface(H, snow, nearStep)
      let lowestLocalGround = Infinity
      for (const u of [-place.w / 2, 0, place.w / 2]) {
        for (const v of [-place.d / 2, 0, place.d / 2]) {
          const [wx, wz] = localToWorld(place.p, place.yaw, u, v)
          lowestLocalGround = Math.min(lowestLocalGround, surf(wx, wz) - place.baseY)
        }
      }
      assert(
        box.min.y <= lowestLocalGround - 0.5,
        `${place.areaName} (step ${nearStep}) plinth min.y=${box.min.y.toFixed(2)} fails to seal below ground ${lowestLocalGround.toFixed(2)}`,
      )
      assert(box.max.y >= 4.2, `${place.areaName} silhouette too short (${box.max.y.toFixed(2)} m)`)
      silhouetteProfiles.push(`${Math.round(box.max.y * 10)}:${totalVerts}`)
    }

    // All 9 villages share the single 11-material library
    assert(seenMaterials.size <= 11, `expected shared material library <= 11, got ${seenMaterials.size}`)
    // Every village produces a genuinely distinct geometric silhouette/vertex count
    assert.equal(new Set(silhouetteProfiles).size, 9, 'detected duplicate landmark silhouettes')

    system.dispose()
  }
})

test('distance culling, night illumination schedule, resort clocks, and deterministic steam work cleanly', (t) => {
  mockBrowserEnv(t)
  const scene = new T.Scene()
  const system = createVillageLandmarks({ scene, terrain: { height: H, nearStep: 1.5 } }, atlas, { snow })

  // 1. Sestriere midday: only Sestriere visible, no night spill
  system.update(system.places[0].p, 12.0, 5.0)
  assert.equal(system.built.filter((b) => b.root.visible).length, 1)
  assert.equal(system.built[0].root.visible, true)
  assert.equal(system.built[8].root.visible, false)
  assert.equal(system.built[0].spillMesh.visible, false)
  assert(system.materials.nightUniform.value < 0.05)

  // 2. Montgenèvre golden hour, dusk & night: only Montgenèvre visible, smooth illumination ramp
  system.update(system.places[8].p, 16.0, 9.0)
  assert(system.materials.nightUniform.value > 0.05 && system.materials.nightUniform.value < 0.5)

  system.update(system.places[8].p, 17.25, 12.5)
  assert.equal(system.built.filter((b) => b.root.visible).length, 1)
  assert.equal(system.built[8].root.visible, true)
  assert.equal(system.built[0].root.visible, false)
  assert(system.materials.nightUniform.value >= 0.45 && system.materials.nightUniform.value < 0.9)
  assert(system.built[8].spillMesh.visible)

  system.update(system.places[8].p, 21.0, 20.0)
  assert(solarNightLevel(21.0) > 0.99)
  assert(system.materials.nightUniform.value >= 0.99)
  assert(system.materials.snowSpill.opacity > 0.25)

  // 3. Resort clock hands accurately track fractional local hours
  const mgClock = system.built[8].hands[0]
  assert(mgClock, 'Montgenèvre clock dormer should expose live clock hands')
  system.update(system.places[8].p, 9.0, 0)
  const h9 = mgClock.hourPivot.rotation.z
  const m9 = mgClock.minPivot.rotation.z
  system.update(system.places[8].p, 12.5, 0)
  const h1230 = mgClock.hourPivot.rotation.z
  const m1230 = mgClock.minPivot.rotation.z
  assert.notEqual(h9, h1230)
  assert(Math.abs(Math.abs(m1230 - m9) - Math.PI) < 1e-6, '30 minutes should rotate minute hand by PI')

  // 4. Steam animation is deterministic on real elapsed seconds (replay scrub safe)
  const wisp = system.built[8].wisps[0]
  system.update(system.places[8].p, 12.0, 3.25)
  const posA = wisp.mesh.position.clone()
  system.update(system.places[8].p, 12.0, 4.75)
  const posB = wisp.mesh.position.clone()
  assert(posA.distanceTo(posB) > 0.05, 'steam wisp should move over elapsed seconds')
  system.update(system.places[8].p, 12.0, 3.25)
  assert(wisp.mesh.position.distanceTo(posA) < 1e-6, 'steam wisp must restore exact state on replay scrub')

  // 5. Far away on high mountain: all nine landmarks culled (zero draw calls)
  system.update([-3500, 1000], 12.0, 5.0)
  assert.equal(system.built.filter((b) => b.root.visible).length, 0)
  assert.equal(system.nearbyBoxes([-3500, 1000]).length, 0)
  assert(system.nearbyBoxes(system.places[0].p).length >= 2)

  system.dispose()
})
