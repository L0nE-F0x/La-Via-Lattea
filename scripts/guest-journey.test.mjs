import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three/webgpu'
import { height } from './height.mjs'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { crowd } from '../src/crowd.js'
import { approachMask, entrances } from '../src/entrances.js'
import { circuits, guestJourneys, stages } from '../src/guest-journey.js'
import { liftLines } from '../src/lift-lines.js'
import { exitTime, passengers } from '../src/lift-people.js'
import { carrierAt, release } from '../src/lift-system.js'
import { createPisteOperations } from '../src/piste-operations.js'
import { guestRecorder, sampleGuests } from '../src/replay-guests.js'
import { resortClock } from '../src/resort.js'
import { distance, nearest, point, prepare, wrap } from '../src/routes.js'
import { obstacleIndex, sampleJourney } from '../src/slope-traffic.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { resolveVillagePlaces } from '../src/village-landmark-sites.js'

// The real atlas, stations, doors and planted trees, as the game sets them up.
const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
atlas.doors = entrances(atlas, lines, height).map((d) => fitDoor(d, villageSurface(height, snow, 1.5)))
const cover = gunzipSync(readFileSync('public/cover.vl'))
const atDoor = approachMask(atlas.doors)
const terrain = {
  height,
  land(x, z) {
    const i = Math.floor((x + 20000) / 5) + Math.floor((z + 9000) / 5) * 5600
    return (cover[i >>> 2] >>> ((i & 3) * 2)) & 3
  },
  forestClear: (x, z) => lines.liftClear(x, z) || snow.contains(x, z) || atDoor(x, z),
  shade: { tracks: { skier() {} } },
}
const hidden = { x: 1e5, z: 1e5 }
const scenery = { ...lines, laneBoxes: lines.lanes, snow, counter: { visible: false, position: hidden } }
const free = obstacleIndex(scenery, atlas)
const [sestriere, montgenevre] = [0, 8]
const tram = 2

// The frame order of the game: the resort clock, the lifts, then the crowd.
function resort(hour = 9) {
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    clock = resortClock(hour),
    world = { ...scenery, traffic: {} }
  const reset = () => atlas.lifts.forEach((l) => l.ops.reset(clock))
  const people = passengers(scene, height, world.traffic)
  reset()
  const guests = crowd({ scene, camera, terrain, trunks: [] }, atlas, { quality: 'High' }, world)
  const { journeys } = world.traffic
  function lifts(p) {
    const { now, hour } = clock
    people.begin(p)
    for (const l of atlas.lifts) {
      if (nearest(l, p).d > 830) continue
      const op = l.ops
      for (const dir of [1, -1]) {
        for (let i = 0; i < op.slots; i++) {
          const r = op.departure(op.number(now, dir) - i, dir, hour)
          if (r.seats.length && now - r.at < op.half)
            people.onBoard(r, carrierAt(r, now - r.at, lines.cable), now - r.at)
        }
        if (distance(p, dir > 0 ? l.p[0] : l.p.at(-1)) > 455) continue
        const st = l.stations[dir > 0 ? 0 : 1]
        if (st) people.lineUp(st, clock)
        for (let j = 0; j <= Math.ceil(8 / op.spacing); j++) {
          const r = op.departure(op.number(now - op.trip, -dir) - j, -dir, hour)
          if (r.seats.length) people.unload(r, carrierAt(r, op.trip, lines.cable), now - r.at - op.trip)
        }
      }
    }
    people.finish()
  }
  let time = 0
  const api = {
    scene,
    clock,
    journeys,
    guests,
    lifts,
    traffic: world.traffic,
    get time() {
      return time
    },
    setTime(hour) {
      clock.set(hour)
      reset()
    },
    // `lift` scales the lift's clock, as holding W does on a ride.
    frame(dt, p, { rate = 12, lift = 1, mode = 'ride', watch = true } = {}) {
      time += dt
      const was = clock.open
      clock.advance(dt * lift, rate / lift)
      if (!was && clock.open) reset()
      if (was && !clock.open) atlas.lifts.forEach((l) => l.ops.close(clock.now))
      camera.position.set(p[0], height(...p) + 3, p[1] - 6)
      camera.lookAt(p[0], height(...p), p[1] + (watch ? 0 : 60))
      camera.updateMatrixWorld()
      lifts(p)
      guests.update(p, 0, mode, time, 0, clock.open, clock.hour)
    },
    // Where this guest was drawn in the last frame.
    seen(i) {
      const guest = journeys.guests[i]
      const places = guests.visitors.filter(({ g }) => g === guest).map(() => 'snow')
      if (world.traffic.aboard.has(guest)) places.push('lift')
      return places
    },
  }
  return api
}

// Walk along with a guest and compare every pair of adjacent frames.
function follow(r, i, until, { options, onFrame } = {}) {
  const record = r.journeys.records[i]
  const log = []
  const snapshot = () => {
    const { id, outfit, variant, colour, kind, carried, yaw } = record
    return { id, outfit, variant, colour, kind, carried, yaw, p: [...record.p], place: r.seen(i)[0] }
  }
  let prev = record.present && r.seen(i).length ? snapshot() : null,
    changed = 0
  for (let frame = 0; ; frame++) {
    assert(frame < 60000, record.id + ' is stuck: ' + record.activity)
    const fine =
      r.time - changed < 3 || /^Getting/.test(record.activity) || (record.wait !== null && record.wait < 9)
    const dt = fine ? 1 / 30 : 0.2
    const lift = options?.lift ?? 1
    const p = point(record.p, record.yaw, -5)
    r.frame(dt, p, options)
    const { stage, activity, present } = record
    const here = snapshot()
    const label = [here.id, activity, r.time.toFixed(2)].join(' · ')
    const places = r.seen(i)
    assert.equal(places.length, present ? 1 : 0, label + ' drawn at ' + places)
    assert(stages.includes(stage), label)
    if (prev && present) {
      for (const key of ['id', 'outfit', 'variant', 'colour', 'kind'])
        assert.equal(here[key], prev[key], label)
      if (here.place === 'lift') {
        // The seat the lift draws belongs to this guest, outfit and all.
        const { ops } = plans[i].lift
        const { seats } = ops.departure(record.departure, 1, r.clock.hour)
        const mine = seats.filter((g) => g.journey)
        assert.equal(mine.length, 1, label)
        assert.equal(mine[0].outfit, circuits[i].outfit, label)
        assert.equal(mine[0].variant, circuits[i].variant, label)
        assert.equal(seats.filter((g) => g.lane === mine[0].lane).length, 1, label)
      }
      // Boots never outrun the fastest carrier or a 39 km/h skier.
      const riding = here.place === 'lift' || prev.place === 'lift'
      const step = distance(here.p, prev.p)
      assert(step <= 11 * dt * (riding ? lift : 1) + 0.02, label + ' moved ' + step.toFixed(2) + ' m')
      assert(Math.abs(wrap(here.yaw - prev.yaw)) < 5.5 * dt * (riding ? lift : 1) + 0.03, label + ' turned')
      if (here.carried !== prev.carried) assert(step < 1.6 * dt + 0.02, label + ' changed gear on the move')
    }
    if (log.at(-1)?.activity !== activity) {
      log.push({ stage, activity, time: r.time, places: places[0] })
      changed = r.time
    }
    onFrame?.(record, places[0], dt)
    if (until(record, log)) return log
    prev = present ? here : null
  }
}
const stagesOf = (log) => log.map((e) => e.stage).filter((s, i, all) => s !== all[i - 1])

// The rendered model nearest to a guest, for the LOD closest to the camera.
function model(r, p) {
  const found = r.scene.children
    .filter((o) => o.visible && o.getObjectByName?.('LeadBoot'))
    .map((o) => {
      o.updateMatrixWorld(true)
      const [a, b] = ['LeadBoot', 'RearBoot'].map((n) => o.getObjectByName(n).getWorldPosition(new Vector3()))
      const boots = a.add(b).multiplyScalar(0.5)
      const size = o.getObjectByName('LeadBoot').getWorldScale(new Vector3())
      return { boots, size, pitch: o.rotation.x, roll: o.rotation.z, d: distance([boots.x, boots.z], p) }
    })
    .sort((a, b) => a.d - b.d)[0]
  return found?.d < 1.2 ? found : null
}

const base = resort()
const plans = circuits.map((_, i) => base.journeys.route(i))

test('every base has a named guest with a complete round on the survey', () => {
  const { records } = base.journeys
  assert.equal(records.length, atlas.areas.length)
  assert.equal(new Set(records.map((r) => r.id)).size, records.length)
  for (const [i, plan] of plans.entries()) {
    const { areaName, id } = records[i]
    assert(plan, areaName)
    assert.match(id, /^[a-z]+(-[a-z]+)+$/)
    assert.strictEqual(base.journeys.get(id), records[i])
    const { points, descent, service, bay, lift, line } = plan
    // The same spot ends one leg and starts the next.
    assert(distance(points.street[0], service.p) < 0.01, areaName)
    assert(distance(points.street.at(-1), bay) < 0.01, areaName)
    assert(distance(points.cafe[0], points.piste.at(-1)) < 0.01, areaName)
    assert(distance(points.cafe.at(-1), service.p) < 0.01, areaName)
    // Down the mapped run, from the top station to the valley.
    assert(distance(points.piste[0], lift.p.at(-1)) < 22, areaName)
    assert(distance(points.piste.at(-1), line.p.at(-1)) < 16, areaName)
    const ridden = descent.path.reduce((sum, n, k) => sum + (k && !descent.path[k - 1].walk ? n.len : 0), 0)
    assert(ridden > line.len * 0.85, areaName + ' skied ' + ridden.toFixed(0) + ' of ' + line.len.toFixed(0))
    assert(distance(bay, plan.st.entrance) < 8, areaName)
  }
  for (const i of [sestriere, montgenevre]) assert(plans[i].service.name.length > 3)
})

test('streets, pistes and café walks clear buildings, fences, the office, parked cars and the road', () => {
  const road = prepare({ p: atlas.road })
  for (const [i, { out, home, descent }] of plans.entries()) {
    for (const [name, track] of Object.entries({ out, home, descent })) {
      let previous
      for (let t = 0; t <= track.duration; t += 0.1) {
        const q = sampleJourney(track, t),
          p = [q.x, q.z]
        const label = atlas.areas[i].name + ' ' + name + ' at ' + t.toFixed(1) + ' s'
        assert(Number.isFinite(q.yaw), label)
        assert(free(p, 0.55), label)
        if (previous) assert(distance(previous, p) < 1.12, label)
        if (name !== 'descent') assert(q.speed <= 1.5, label)
        if (name !== 'descent' && i !== 6) assert(nearest(road, p).d > 5, label)
        previous = p
      }
    }
  }
})

for (const i of circuits.keys()) {
  test('the same guest goes all the way round at ' + atlas.areas[i].name, () => {
    const r = resort()
    const record = r.journeys.start(i, 'street')
    const handovers = []
    let last
    const log = follow(r, i, (now) => now.lap === 1 && now.stage === 'street' && now.p, {
      onFrame(now, place) {
        assert.equal(now.doneForDay, false)
        if (last && last !== place) handovers.push(last + ' > ' + place)
        last = place
      },
    })
    assert.deepEqual(stagesOf(log), ['street', 'queue', 'lift', 'unload', 'piste', 'cafe', 'street'])
    // Two handovers in a lap and nowhere else.
    assert.deepEqual(handovers, ['snow > lift', 'lift > snow'])
    const at = (stage) => log.find((e) => e.stage === stage).time
    const { ops } = plans[i].lift
    assert(Math.abs(at('unload') - at('lift') - ops.trip) < 0.25, 'the ride takes as long as the carrier')
    assert(record.name === circuits[i].name && record.outfit === circuits[i].outfit)
  })
}

test('boots, skis and lean match on both sides of the handovers in Sestriere and Montgenèvre', () => {
  for (const i of [sestriere, montgenevre]) {
    const r = resort()
    r.journeys.start(i, 'queue')
    const pairs = []
    let last
    follow(r, i, (now, log) => now.stage === 'piste' && r.time - log.at(-1).time > 1, {
      onFrame(record, place, dt) {
        const drawn = model(r, record.p)
        if (last && last.place !== place) pairs.push({ a: last.drawn, b: drawn, dt, rise: record.y - last.y })
        last = { place, drawn, y: record.y }
      },
    })
    assert.equal(pairs.length, 2)
    for (const { a, b, dt, rise } of pairs) {
      assert(Math.abs(rise) < 0.03, 'the record jumps ' + rise.toFixed(3) + ' m')
      assert(a && b, 'an articulated model on both sides')
      assert(Math.hypot(a.boots.x - b.boots.x, a.boots.z - b.boots.z) < 2.4 * dt + 0.01)
      assert(Math.abs(a.boots.y - b.boots.y) < 0.03)
      assert(a.size.distanceTo(b.size) < 0.004, 'nobody grows or shrinks')
      assert(Math.abs(a.pitch - b.pitch) < 0.02 && Math.abs(a.roll - b.roll) < 0.02)
    }
  }
})

test('from a distance the batched figure keeps its height through both handovers', () => {
  const r = resort()
  const record = r.journeys.start(sestriere, 'queue')
  const matrix = new Matrix4(),
    place = new Vector3(),
    size = new Vector3()
  // Find the instance drawn at this guest's boots, whichever batch it is in.
  const figure = () => {
    const found = []
    for (const mesh of r.scene.children) {
      if (!mesh.isInstancedMesh) continue
      for (let slot = 0; slot < mesh.count; slot++) {
        mesh.getMatrixAt(slot, matrix)
        matrix.decompose(place, new Quaternion(), size)
        const d = distance([place.x, place.z], record.p)
        if (d < 0.62) found.push({ d, height: size.y })
      }
    }
    return found.sort((a, b) => a.d - b.d)[0]?.height
  }
  const heights = { snow: [], lift: [] }
  for (let n = 0; n < 1500 && record.stage !== 'lift'; n++) {
    r.frame(1 / 30, point(record.p, record.yaw, -60))
    heights[r.seen(sestriere)[0]].push(figure())
  }
  assert(heights.snow.length > 30 && heights.lift.length > 300)
  for (const h of [...heights.snow, ...heights.lift.slice(0, -60)])
    assert(Math.abs(h - 0.921) < 0.002, 'height ' + h)
})

test('a stopped lift, a late chair and a skipped ride never duplicate or lose the guest', () => {
  const r = resort()
  r.journeys.start(sestriere, 'queue')
  const record = r.journeys.get(sestriere)
  follow(r, sestriere, (now) => now.stage === 'queue' && now.wait < 14)
  // The rope stands still. The guest keeps their place in the line.
  const p = [...record.p]
  for (let n = 0; n < 150; n++) {
    r.frame(1 / 30, p, { lift: 1e-9, rate: 1e-9 })
    assert.deepEqual(r.seen(sestriere), ['lift'])
    assert(distance(record.p, p) < 1e-3)
  }
  const { departure } = record
  follow(r, sestriere, (now) => now.stage === 'lift')
  assert.equal(record.departure, departure)
  // Holding W runs the lift fourteen times faster, unloading included.
  const before = r.time
  follow(r, sestriere, (now) => now.stage === 'piste', { options: { lift: 14 } })
  assert(r.time - before < 25)
  assert.equal(record.lap, 1)
  // Whatever the last step overshot by has already been skied.
  const { lift, descent, lane } = plans[sestriere]
  const age = r.clock.now - lift.ops.start(departure, 1) - lift.ops.trip
  const q = sampleJourney(descent, age - exitTime({ l: lift, dir: 1, type: 'six' }))
  assert(lane && age > 0 && distance([q.x, q.z], record.p) < 1e-6, 'time is carried over')
  follow(r, sestriere, (now, log) => r.time - log[0].time > 6)
})

test('a guest knocked over in the street or on the piste gets up and carries on from there', () => {
  const r = resort()
  for (const [stage, wait] of [
    ['street', 7],
    ['piste', 70],
  ]) {
    const record = r.journeys.start(sestriere, stage)
    const start = r.time
    follow(r, sestriere, () => r.time - start > wait)
    const body = r.guests.bodies.find((b) => distance([b.x, b.z], record.p) < 0.1)
    assert(body.hit(5, 2), stage)
    const p = [...record.p]
    follow(r, sestriere, () => r.time - start > wait + 2.2)
    assert(body.down, stage)
    const rest = distance(p, record.p)
    assert(rest < 9, stage + ' slid ' + rest)
    const speed = record.speed
    follow(r, sestriere, () => r.time - start > wait + 12)
    assert(!body.down && distance(p, record.p) > rest + 3, stage + ' ' + speed)
  }
  // Still on the same round afterwards.
  follow(r, sestriere, (now) => now.stage === 'queue')
})

test('a guest on foot waits briefly for a player in the way, then walks on', () => {
  const r = resort()
  const record = r.journeys.start(montgenevre, 'street')
  follow(r, montgenevre, (now, log) => r.time - log[0].time > 8)
  const stand = point(record.p, record.yaw, 1.5)
  const still = []
  for (let n = 0; n < 30 * 14; n++) {
    r.frame(1 / 30, stand, { mode: 'walk' })
    still.push(distance(record.p, stand))
  }
  assert(Math.abs(still[60] - still[130]) < 0.02, 'stopped in front of the player')
  assert(still[60] > 0.4)
  assert(still.at(-1) > 3, 'and went on')
})

test('closing time turns the last guest away from the reader, and the next morning brings them back', () => {
  const r = resort(16.2)
  const record = r.journeys.start(montgenevre, 'queue')
  follow(r, montgenevre, (now) => now.stage === 'queue' && now.wait > release + 9)
  const { id, outfit } = record
  r.clock.advance(1e-3, ((16.4999 - r.clock.hour) * 3600) / 1e-3)
  const log = follow(r, montgenevre, (now) => /^On a break/.test(now.activity))
  assert.deepEqual(stagesOf(log), ['cafe'])
  assert.match(log[0].activity, /^Walking back/)
  assert(log.every((e) => e.places === 'snow'))
  assert.equal(record.departure, null)
  assert.equal(record.lap, 0)
  assert.equal(record.doneForDay, true)
  // They stay for as long as somebody is watching.
  for (let n = 0; n < 400; n++) r.frame(0.2, record.p)
  assert(record.present && r.seen(montgenevre).length === 1)
  for (let n = 0; n < 5; n++) r.frame(0.2, point(record.p, 0, 60), { watch: false })
  assert.equal(record.present, false)
  assert.deepEqual(r.seen(montgenevre), [])
  r.setTime(7.99)
  for (let n = 0; n < 60; n++) r.frame(0.2, point(record.p, 0, 60), { watch: false })
  assert(r.clock.open && record.present)
  assert.equal(record.doneForDay, false)
  assert(record.id === id && record.outfit === outfit)
  follow(r, montgenevre, (now) => now.stage === 'lift')
})

test('those already through the reader at closing still ride up and ski home', () => {
  const r = resort(16.2)
  const record = r.journeys.start(montgenevre, 'queue')
  follow(r, montgenevre, (now) => now.stage === 'queue' && now.wait < release - 0.5)
  r.clock.advance(1e-3, ((16.4999 - r.clock.hour) * 3600) / 1e-3)
  const log = follow(r, montgenevre, (now) => /^On a break/.test(now.activity), {
    onFrame(now) {
      assert.equal(now.doneForDay, /^On a break/.test(now.activity))
    },
  })
  assert.deepEqual(stagesOf(log), ['queue', 'lift', 'unload', 'piste', 'cafe'])
  assert.equal(record.lap, 1)
})

test('a groomer waits for the last shared descent and café walk, even off camera', () => {
  const places = resolveVillagePlaces(atlas, height, snow)
  const laneBoxes = [...lines.lanes, ...places.flatMap((p) => p.boxes)]
  const world = { ...scenery, places, laneBoxes, traffic: {} }
  const ops = createPisteOperations({ scene: new Scene(), terrain }, atlas, world)
  const far = [1e5, 1e5]
  const pragelato = 2,
    sauze = 3,
    jouvenceaux = 4
  for (const [area, stage, hour, rate] of [
    [pragelato, 'piste', 16.48, 12],
    [sauze, 'lift', 16.48, 30],
    [jouvenceaux, 'lift', 16.38, 12],
    [montgenevre, 'piste', 16.48, 30],
  ]) {
    const clock = resortClock(hour)
    for (const l of atlas.lifts) l.ops.reset(clock)
    ops.reset()
    const journeys = guestJourneys(atlas, world, { terrain, free: obstacleIndex(world, atlas) })
    world.traffic.journeys = journeys
    const guest = journeys.start(area, stage)
    const other = journeys.start(sestriere, 'lift')
    const crew = ops.crew(area)
    let independent = false
    for (let t = 0; t < 1100; t += 0.2) {
      const open = clock.open
      clock.advance(0.2, rate)
      if (open && !clock.open) for (const l of atlas.lifts) l.ops.close(clock.now)
      journeys.ride()
      ops.update(far, t, clock, 'observer')
      journeys.walk(t, far, false, () => {})
      if (['lift', 'piste'].includes(other.stage) && ops.crew(sestriere).engine) independent = true
      if (crew.engine) break
      assert.equal(crew.state, 'parked')
    }
    assert(independent, 'the separate Sestriere routes can be used at once')
    assert(crew.engine, 'the crew went to work after the guest returned')
    assert.match(guest.activity, /^On a break/, guest.areaName + ' at ' + clock.hour)
  }
  ops.dispose()
})

test('a new hour or day cancels the old departure and leaves exactly one guest', () => {
  const r = resort()
  const record = r.journeys.start(sestriere, 'queue')
  follow(r, sestriere, (now) => now.stage === 'queue' && now.wait < 20)
  for (const hour of [14.5, 8, 21, 10]) {
    r.setTime(hour)
    for (let n = 0; n < 8; n++) {
      r.frame(1 / 30, record.p)
      assert.equal(r.seen(sestriere).length, 1)
    }
    const { ops } = plans[sestriere].lift
    const seats = [...ops.manifest.values()].flatMap((d) => d.seats.filter((g) => g.journey))
    assert.equal(seats.length, 0)
    assert.equal(record.stage, 'cafe')
  }
  follow(r, sestriere, (now) => now.stage === 'lift')
  // Between two lifts the guest is on the snow and the piste carries on.
  follow(r, sestriere, (now) => now.stage === 'piste')
  const p = [...record.p]
  r.setTime(12.5)
  r.frame(1 / 30, p)
  assert.equal(record.stage, 'piste')
  assert(distance(p, record.p) < 0.5)
  // Jumping straight to the night shift skips the rest of the daytime trip.
  r.setTime(19)
  r.frame(1 / 30, p)
  assert.match(record.activity, /^On a break/)
})

test('travelling away changes neither the timetable nor where a guest is', () => {
  // The lifts are shared, so run one observer after the other.
  const trail = (where) => {
    const r = resort()
    const record = r.journeys.records[sestriere]
    r.frame(0.1, atlas.areas[sestriere].p)
    r.frame(0.1, atlas.areas[montgenevre].p)
    r.journeys.start(sestriere, 'street')
    return Array.from({ length: 4200 }, (_, n) => {
      r.frame(0.2, where(n, record))
      const { stage, activity, departure, lap, yaw, p } = record
      return { stage, activity, departure, lap, yaw, p: [...p] }
    })
  }
  const beside = trail((n, record) => record.p)
  const away = trail((n) => atlas.areas[n % 1000 < 500 ? sestriere : montgenevre].p)
  for (const [n, state] of beside.entries()) assert.deepEqual(away[n], state)
  assert(beside.at(-1).lap >= 1)
})

test('the replay redraws one version of each guest and leaves the live round alone', () => {
  const r = resort()
  const record = r.journeys.start(montgenevre, 'street')
  const guest = r.journeys.guests[montgenevre]
  const tape = guestRecorder()
  const taped = []
  follow(r, montgenevre, (now) => now.stage === 'lift' && now.wait === null && r.clock.now, {
    onFrame(now, place) {
      tape.record(r.guests.visitors, r.time, false, false, 0)
      taped.push({ time: r.time, place, p: [...now.p] })
    },
  })
  const live = JSON.stringify(record)
  const frames = tape.capture(0, r.time)
  const states = new Set()
  for (const { time, place, p } of taped) {
    // The lift stays as it was when the tape stopped. The guests move.
    r.lifts(record.p)
    assert(r.traffic.aboard.has(guest))
    const on = r.traffic.aboard.get(guest)
    const samples = sampleGuests(frames, time, record.p)
    r.guests.playback(samples, time)
    const onTape = samples.some(
      ({ g, q }) => g.outfit === guest.outfit && g.variant === guest.variant && distance([q.x, q.z], p) < 0.4,
    )
    const shown = on.root ? on.root.visible : on.batch.geometry.attributes.visibility.getX(on.slot) > 0
    if (place === 'snow') assert(!shown, 'twice at ' + time.toFixed(2))
    states.add(place + ' ' + shown + ' ' + onTape)
  }
  assert(states.has('snow false true') && states.has('lift true false'))
  assert.equal(JSON.stringify(record), live)
  r.guests.restore()
  follow(r, montgenevre, (now) => now.stage === 'piste')
})

test('a watcher can start any stage, and cannot seat a guest on a closed lift', () => {
  const r = resort()
  for (const i of [sestriere, montgenevre])
    for (const stage of stages) {
      const record = r.journeys.start(i, stage)
      assert(record, stage)
      r.frame(1 / 30, record.p)
      const arriving = { unload: 'lift', queue: 'street' }[stage] ?? stage
      assert.equal(record.stage, arriving)
      assert.equal(r.seen(i).length, 1, stage)
    }
  assert.equal(r.journeys.start(sestriere, 'summit'), null)
  assert.equal(r.journeys.start(99), null)
  r.setTime(21)
  for (const stage of ['queue', 'lift', 'unload']) assert.equal(r.journeys.start(sestriere, stage), null)
})

test('cable car passengers book a cabin, wait at the café for it and keep their skis on their back', () => {
  const r = resort()
  const record = r.journeys.start(tram, 'cafe')
  const carried = new Set()
  const log = follow(r, tram, (now) => now.stage === 'piste' && now.carried === 'feet', {
    onFrame(now) {
      if (now.stage !== 'piste') carried.add(now.carried)
    },
  })
  assert.deepEqual([...carried], ['back'])
  const queue = log.find((e) => e.stage === 'queue'),
    lift = log.find((e) => e.stage === 'lift')
  // Minutes between cabins are spent at the café, not beside the gate.
  assert(lift.time - queue.time < 45, (lift.time - queue.time).toFixed(0) + ' s at the gate')
})
