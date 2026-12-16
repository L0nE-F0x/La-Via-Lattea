import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { height } from './height.mjs'
import { rideLine } from './park-rider.mjs'
import { chaseView } from '../src/chase.js'
import { slideBox } from '../src/contacts.js'
import { liftLines } from '../src/lift-lines.js'
import { fallLine, launch, motion, tick } from '../src/motion.js'
import { announce, parkEvents } from '../src/park-events.js'
import { lipStep, parkRun, parkShape, parkSite, parkSites } from '../src/park-shape.js'
import { parkRide } from '../src/park-ride.js'
import { planSigns } from '../src/piste-signs.js'
import { at, bearing, distance, nearest, point, prepare, widthAt } from '../src/routes.js'
import { course, obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface, pisteThickness } from '../src/snow-surface.js'
import { furnish, snowMesh, snowpark } from '../src/snowpark.js'
import { Scene, Texture } from 'three/webgpu'
import { float, normalWorld, positionLocal, vec3 } from 'three/tsl'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const snow = createSnowSurface(atlas.runs)
const lifts = liftLines(atlas, height)

// Every check runs where the park stands now and on the wide site kept for
// later, so that neither can break unnoticed.
for (const [name, site] of Object.entries(parkSites)) suite(name, site)
function suite(where, site) {
  const line = parkRun(atlas.runs, site.run)
  const park = parkShape(line, height, site)
  const { slim } = site
  const ride = (options) => rideLine(park, snow, options)

  test(`${where}: the jumps only add snow, inside the piste and clear of neighbouring runs, lifts and signs`, () => {
    const { bounds } = park
    for (const f of park.features)
      for (let u = f.reach[0] - 3; u < f.reach[1] + 3; u += 0.5)
        for (let v = -f.half - 2; v <= f.half + 2; v += 0.5) {
          const [x, z] = f.place(u, v)
          const lift = park.lift(x, z)
          assert(lift >= 0)
          if (lift < 0.05) continue
          const { s, d } = nearest(line, [x, z])
          assert(widthAt(line, s) / 2 - d > (slim ? 0.35 : 0.8), `${f.name} reaches the edge of the piste`)
          for (const run of atlas.runs) {
            if (run === line || run.diff === 4) continue
            const near = nearest(run, [x, z])
            assert(near.d > widthAt(run, near.s) / 2, `${f.name} overlaps ${run.name}`)
          }
          assert(!lifts.liftClear(x, z), `${f.name} reaches a lift lane`)
        }
    for (const [x, z] of [
      [bounds[0] - 1, bounds[1]],
      [bounds[2] + 1, bounds[3]],
      at(line, 50),
      park.lane(150, -0.45 * widthAt(line, 150)),
      atlas.areas[0].p,
    ])
      assert.equal(park.height(x, z), height(x, z))
    const signs = planSigns(atlas, snow, lifts, height)
    for (const { p } of signs) assert.equal(park.lift(...p), 0)
  })

  test(`${where}: the shaped snow is continuous, with one hard edge at each lip`, () => {
    for (const f of park.features) {
      for (const v of [-0.4 * f.width, 0, 0.4 * f.width]) {
        for (let u = -f.ramp - 8; u < f.exit + 4; u += 0.05) {
          const step = Math.abs(park.height(...f.place(u + 0.05, v)) - park.height(...f.place(u, v)))
          // About 50 degrees at the cut, 30 anywhere a rider lands or rides.
          assert(step < (u > -0.06 && u < 0.5 ? 0.062 : 0.029), `${f.size} ${u.toFixed(2)} ${step}`)
        }
        // The ramp never falls away before the lip, and the deck starts below.
        const lip = park.height(...f.place(0, v))
        assert(Math.abs(lip - f.lipHeight) < 0.02)
        assert(lip - park.height(...f.place(0.6, v)) > lipStep)
      }
      for (let u = -f.ramp; u < f.exit; u += 0.5)
        for (let v = 0; v < f.half; v += 0.05) {
          const a = park.height(...f.place(u, v)),
            b = park.height(...f.place(u, v + 0.05))
          assert(Math.abs(a - b) < 0.066, 'shaped sides are at most about 50 degrees')
        }
      // The landing ramp is always steeper than the hill under it.
      const grade = (g, u) => (g(...f.place(u, 0)) - g(...f.place(u + 4, 0))) / 4
      assert(grade(park.height, f.deck + 3) > grade(height, f.deck + 3) + 0.05)
    }
  })

  test(`${where}: the nose follows the ramp until the last contact with the lip`, () => {
    for (const f of park.features) {
      const steep = (u) => {
        const { dx, dz } = park.slope(park.height, f.place(u, 0.4))
        return dx * f.heading[0] + dz * f.heading[1]
      }
      for (const u of [-0.6, -0.2, -0.02])
        assert(Math.abs(steep(u) + Math.tan((f.up * Math.PI) / 180)) < 0.08)
      // A plain central difference would already point down the far side.
      const plain = fallLine(park.height, f.place(-0.1, 0.4))
      assert(plain.dx * f.heading[0] + plain.dz * f.heading[1] > steep(-0.1) + 0.05)
      assert(park.lip(f.place(-0.05, 0), { vx: f.heading[0] * 12, vz: f.heading[1] * 12 }, tick))
      assert(!park.lip(f.place(-0.05, 0), { vx: -f.heading[0] * 12, vz: -f.heading[1] * 12 }, tick))
      assert(
        !park.lip(f.place(-0.05, f.width / 2 + 1), { vx: f.heading[0] * 12, vz: f.heading[1] * 12 }, tick),
      )
    }
  })

  test(`${where}: letting the board run clears every table onto the landing ramp, with or without a pop`, () => {
    const aside = slim ? 0.9 : 1.4
    for (const hour of [9, 11, 13, 16])
      for (const lane of [-aside, 0, aside].map((d) => site.offset + d))
        for (const stance of [false, true])
          for (const charge of [0, 0.3]) {
            const { jumps } = ride({ hour, lane, stance, charge })
            const label = [hour, lane, stance, charge].join()
            assert.deepEqual(
              jumps.map((j) => j.size),
              ['S', 'M', 'L'],
              label,
            )
            for (const j of jumps) {
              assert.equal(j.zone, 'landing', label + j.size)
              assert(!j.caught && !j.save, label + j.size)
              assert(j.impact < 6.1 && j.time > 0.7, `${label} ${j.size} ${j.impact} ${j.time}`)
            }
            // Each kicker is bigger than the last, until soft snow in the
            // late afternoon takes the speed away.
            if (hour < 15)
              assert(jumps[0].distance < jumps[1].distance && jumps[1].distance < jumps[2].distance)
          }
  })

  test(`${where}: a full pop adds height, and arriving too fast overshoots the black landing`, () => {
    const coast = ride().jumps,
      popped = ride({ charge: 0.75 }).jumps,
      tucked = ride({ charge: 0.75, tuck: true }).jumps
    for (let i = 0; i < 3; i++) {
      assert(popped[i].peak > coast[i].peak + 1)
      assert(popped[i].time > coast[i].time + 0.3)
    }
    assert.equal(popped[0].zone, 'landing')
    assert.equal(popped[1].zone, 'landing')
    assert.equal(tucked[2].zone, 'runout')
    assert(tucked[2].impact > 6 && tucked[2].save && !tucked[2].caught)
    // Scrubbing speed first brings the same pop back onto the ramp.
    const checked = ride({ charge: 0.75, limit: 14 }).jumps
    assert(checked.every((j) => j.zone === 'landing' && !j.save))
  })

  test(`${where}: slow riders land on the deck or roll over it without falling or scoring`, () => {
    for (const limit of [4, 6, 9, 11.5]) {
      const { jumps, finished } = ride({ limit })
      assert(finished, 'the line never traps a slow rider')
      for (const j of jumps) {
        assert(!j.caught && j.impact < 4.5)
        if (limit < 6) assert.equal(j.points, 0)
      }
    }
  })

  test(`${where}: spins, grabs and flips finish inside each flight`, () => {
    for (const charge of [0, 0.3]) {
      const spin = ride({ charge, grab: 1, steer: (t) => (t < 0.45 ? 1 : 0) }).jumps
      for (const j of spin) assert(j.degrees >= 180 && j.grab === 1 && !j.caught, j.size)
      for (const dir of [-1, 1]) {
        const flips = ride({ charge, flip: (t) => (t > 0.04 && t < 0.1 ? dir : 0) }).jumps
        for (const j of flips) {
          assert(!j.missedFlip && !j.caught, j.size)
          // Off the blue kicker a flip needs a pop, and the hint says so.
          if (!charge && j.size === 'S') assert.equal(j.flipDenied, 'charge')
          else assert.equal(j.flip, dir, j.size)
        }
      }
    }
    // A full pop leaves room for a 720 on the two bigger kickers.
    const held = ride({ charge: 0.75, steer: () => 1 }).jumps
    assert.deepEqual(
      held.map((j) => j.degrees),
      [540, 720, 720],
    )
    assert(held.every((j) => !j.caught))
  })

  test(`${where}: an early release waits for the lip and other jumps keep their own takeoff`, () => {
    const log = parkRide(park),
      [f] = park.features
    const m = motion(f.axis, 13)
    assert(log.waits(f.place(-f.ramp + 0.5, 0), m))
    assert(!log.waits(f.place(-f.ramp - 1, 0), m))
    assert(!log.waits(f.place(1, 0), m))
    assert(!log.waits(f.place(-1, 0), motion(f.axis + Math.PI, 5)))
    // An ollie elsewhere leaves no trace in the jump log.
    launch(m, { dx: 0, dz: 0.2 }, 0.5)
    log.air(tick, m)
    assert.equal(log.flight, null)
    assert.equal(log.touch(m, f.place(10, 0)), null)
    log.launch(m, f.place(0, 0), f, 0.5)
    assert.equal(log.flight.feature, f.name)
    log.clear()
    assert.equal(log.touch(m, f.place(10, 0)), null)
  })

  test(`${where}: the tilled landing softens a drop without touching the flight or the firm deck`, () => {
    const [, f] = park.features
    for (const [u, scale] of [
      [3, 1],
      [16, 0.68],
      [f.exit + 3, 1],
    ]) {
      const log = parkRide(park),
        m = motion(f.axis, 16)
      log.launch(m, f.place(0, 0), f)
      m.impact = 5
      const before = [m.vx, m.vz, m.speed]
      log.touch(m, f.place(u, 0))
      assert(Math.abs(m.impact - 5 * scale) < 1e-9)
      assert.deepEqual([m.vx, m.vz, m.speed], before)
    }
  })

  test(`${where}: guests ski past the jump lane and still reach the bottom of the run`, () => {
    const lanes = [...lifts.lanes, ...park.keepOut]
    const free = obstacleIndex({ ...lifts, laneBoxes: lanes }, atlas)
    const open = obstacleIndex({ ...lifts, laneBoxes: lifts.lanes }, atlas)
    const { boxes } = furnish(park, park.height)
    let passing = 0
    for (const [id, run] of atlas.runs.entries()) {
      if (nearest(run, park.lane(160, site.offset)).d > 180 || run.len < 120) continue
      const { tracks } = course(run, id, height, free)
      const before = course(run, id, height, open).tracks
      assert.equal(tracks.length, before.length, run.name)
      for (const [i, { path }] of tracks.entries()) {
        assert(path.at(-1).s > before[i].path.at(-1).s * 0.85, run.name)
        for (let j = 1; j < path.length; j++) {
          const [a, b] = [path[j - 1].p, path[j].p]
          for (let t = 0; t < 1; t += 0.25) {
            const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
            assert(park.lift(...p) < 0.02, `${run.name} crosses the jumps`)
            assert(!boxes.some(({ box }) => slideBox([...p], box, 0.3)), `${run.name} hits a sign`)
          }
        }
        if (run === line) passing++
      }
    }
    assert.equal(passing, slim ? 2 : 3)
  })

  test(`${where}: the snow mesh matches the riding surface and tucks its edges under the piste`, () => {
    const g = snowMesh(park, height, line)
    const { position, normal, pisteEdge, paint } = g.attributes
    let raised = 0
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      const lift = park.lift(x, z)
      const gap = y - park.height(x, z) - pisteThickness
      assert(gap < 0.021 && gap > -0.071, `${gap}`)
      if (lift > 0.2) {
        assert(Math.abs(gap) < 0.021)
        raised++
      }
      const n = [normal.getX(i), normal.getY(i), normal.getZ(i)]
      assert(Math.abs(Math.hypot(...n) - 1) < 1e-5 && n[1] > 0.5)
      for (const a of [pisteEdge, paint]) assert(Number.isFinite(a.getX(i)))
    }
    assert(raised > 3000)
    // Wind every face upwards, as the ribbon does.
    const { array } = g.index
    assert(array.length / 3 < 30000)
    for (let i = 0; i < array.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => array[i + k])
      const ux = position.getX(b) - position.getX(a),
        uz = position.getZ(b) - position.getZ(a)
      const vx = position.getX(c) - position.getX(a),
        vz = position.getZ(c) - position.getZ(a)
      assert(uz * vx - ux * vz > -1e-6)
    }
    // The perimeter is buried, so no edge of the sheet can show.
    for (const f of park.features)
      for (let i = 0; i < position.count; i++) {
        const [u, v] = f.local(position.getX(i), position.getZ(i))
        if (u > f.reach[0] + 0.1 || u < f.reach[0] - 0.1 || Math.abs(v) > f.half) continue
        assert(position.getY(i) < height(position.getX(i), position.getZ(i)) + 0.01)
      }
  })

  test(`${where}: posts, signs and ropes leave the gate, the ramps and the landings open`, () => {
    const { boxes, batch, prints } = furnish(park, park.height)
    assert(boxes.length >= 8)
    for (const { box, top } of boxes) {
      assert(top > 1 && top < 5)
      for (const f of park.features)
        for (let u = -f.ramp - 22; u < f.exit + 2; u += 0.25)
          for (const v of [-f.landWidth / 2 + 0.6, -2, 0, 2, f.landWidth / 2 - 0.6])
            if (f.lip + u > park.spec.gate - 1 || Math.abs(v) <= 2)
              assert.equal(slideBox(f.place(u, v), box, 0.42), 0, `${f.size} ${u} ${v}`)
      // The open side of the piste stays a full ski run.
      for (let s = 40; s < 270; s += 0.5)
        for (const v of [-12, -6, -1]) assert.equal(slideBox(park.lane(s, v), box, 0.42), 0)
    }
    for (const values of [batch.p, batch.n, prints.p, prints.uv]) assert(values.every(Number.isFinite))
    assert(prints.uv.every((x) => x >= -1e-9 && x <= 1 + 1e-9))
    assert(batch.i.length / 3 < 40000)
  })

  test(`${where}: the chase camera stays above the jumps and passes each lip without a jolt`, () => {
    for (const desired of [4, 6.1]) {
      const state = {}
      let last,
        velocity,
        count = 0
      ride({
        charge: 0.3,
        frame(m, p, log) {
          if (count++ % 2) return
          const ground = park.height(...p)
          const shot = chaseView(state, 1 / 60, {
            p,
            angle: park.axis,
            desired,
            shoulder: 0.56,
            speed: m.groundSpeed,
            height: park.height,
            ...log.framing(p, ground + pisteThickness, m.lift),
            slope: 0.2,
            pullback: 0,
            lookUp: 0,
            boxes: [],
            walls: [],
            trees: [],
            towers: [],
          })
          const sin = Math.sin(park.axis),
            cos = Math.cos(park.axis)
          const x = p[0] - cos * shot.shift - sin * shot.range,
            z = p[1] + sin * shot.shift - cos * shot.range
          assert(shot.eye - park.height(x, z) > 0.6)
          const v = last === undefined ? undefined : (shot.eye - last) * 60
          // In flight the lens may ease. It must never step.
          if (velocity !== undefined && m.lift && m.flightTime > 0.02)
            assert(Math.abs(v - velocity) < 3.2, `${v - velocity} at ${log.flight?.time}`)
          velocity = v
          last = shot.eye
        },
      })
    }
  })

  test(`${where}: the park is easy to find from the top of the run`, () => {
    const gate = park.lane(park.spec.gate, park.spec.offset)
    assert(distance(gate, at(line, 20)) < 60)
    assert(park.spec.gate + 10 < park.features[0].lip - park.features[0].ramp + 4)
  })

  test(`${where}: the same jumps adapt to other pistes and to either side of the run`, () => {
    const sites = [
      { run: 'Baby dx', gate: 74, offset: -9.6 },
      { run: 'Baby dx', gate: 60 },
      { run: 25, gate: 444 },
      { run: 3, gate: 544 },
      { run: 78, gate: 674 },
      { run: 87, gate: 520 },
      { run: 11, gate: 60 },
    ]
    for (const site of sites) {
      const line = parkRun(atlas.runs, site.run)
      const other = parkShape(line, height, { park: 'Elsewhere', area: 'Nowhere', ...site })
      const label = `${site.run} at ${site.gate}`
      const { jumps, finished } = rideLine(other, snow)
      assert(finished, label)
      assert.deepEqual(
        jumps.map((j) => j.size + j.zone + j.caught + j.save),
        ['S', 'M', 'L'].map((size) => size + 'landingfalsefalse'),
        label,
      )
      // Big enough for a trick, and no harder to land than at home.
      for (const j of jumps) assert(j.time > 0.7 && j.time < 1.8 && j.impact < 5.5, label + j.size)
      for (const f of other.features)
        for (let u = f.reach[0]; u < f.exit; u += 1)
          for (const v of [-f.half, -5, 0, 5, f.half]) {
            const p = f.place(u, v)
            if (other.lift(...p) < 0.05) continue
            const { s, d } = nearest(line, p)
            assert(d < widthAt(line, s) / 2, `${label} ${f.size} stays on the piste`)
          }
      // The gate, signs and flags follow the jumps across, clear of the line.
      const { boxes } = furnish(other, other.height)
      for (const { box } of boxes)
        for (let s = site.gate - 20; s < other.features.at(-1).lip; s += 0.5)
          assert.equal(slideBox(other.aside(s, 0), box, 1), 0, label)
      assert.equal(other.site.name, 'Elsewhere')
      assert.equal(other.site.route, line.name)
    }
    assert.throws(() => parkRun(atlas.runs, 'Standard'), /2 pistes/)
    assert.throws(() => parkShape(line, height, { ...parkSite, gate: line.len - 30 }), /No room/)
  })

  test(`${where}: each jump is announced once, in order, with the numbers the landing keeps`, () => {
    const heard = []
    const { jumps } = ride({ charge: 0.3, grab: -1, tell: (type, detail) => heard.push({ type, ...detail }) })
    assert.deepEqual(
      heard.map((e) => e.type + e.id + e.size),
      ['jump1S', 'landing1S', 'trick1S', 'jump2M', 'landing2M', 'trick2M', 'jump3L', 'landing3L', 'trick3L'],
    )
    for (const [i, jump] of jumps.entries()) {
      const [left, landing, trick] = heard.slice(i * 3)
      const { time, peak, distance, zone, name, speed } = jump.landing.jump
      assert.equal(left.p.length, 2)
      for (const event of [left, landing, trick]) {
        assert.equal(event.park, 'Snowpark Sestriere')
        assert.equal(event.name, name)
        assert.equal(event.speed, speed)
      }
      for (const event of [landing, trick])
        assert.deepEqual([event.time, event.peak, event.distance, event.zone], [time, peak, distance, zone])
      // `time` is the time in the air. `at` is the game clock.
      assert(Math.abs(landing.at - left.at - time) < 2.5 * tick)
      assert(trick.at > landing.at && trick.at < landing.at + 0.5)
      assert.equal(landing.caught, false)
      assert.equal(trick.grab, -1)
      assert.equal(trick.points, jump.points)
    }
    assert.deepEqual(Object.keys(parkEvents), ['jump', 'landing', 'trick'])
    // The window hears the names agreed with the other branches.
    const sent = []
    globalThis.window = { dispatchEvent: (e) => sent.push([e.type, e.detail]) }
    for (const type of Object.keys(parkEvents)) announce(type, { id: 1 })
    delete globalThis.window
    assert.deepEqual(
      sent,
      ['jump', 'landing', 'trick'].map((t) => ['vialattea:' + t, { id: 1 }]),
    )
  })

  test(`${where}: a fall in the air or on the landing never announces a trick`, () => {
    const heard = []
    const log = parkRide(park, { tell: (type) => heard.push(type) })
    const [f] = park.features
    const m = motion(f.axis, 14)
    log.launch(m, f.place(0, 0), f)
    log.clear()
    assert.equal(log.touch(m, f.place(12, 0)), null)
    log.landed({ caught: true })
    assert.deepEqual(heard, ['jump'])
    // Half a flip.
    const falls = []
    ride({
      charge: 0.3,
      limit: 12,
      flip: (t) => (t > 0.45 && t < 0.5 ? 1 : 0),
      tell: (type, e) => falls.push([type, e.caught]),
    })
    const caught = falls.filter(([, caught]) => caught).length
    const paid = falls.filter(([type]) => type === 'trick').length
    assert.equal(paid + caught, falls.filter(([type]) => type === 'landing').length)
  })
}

test('Phase 1: the park keeps to its section of Standard, with a clear way past and a clear runout', () => {
  const site = parkSites.standard
  const line = parkRun(atlas.runs, site.run)
  const park = parkShape(line, height, site)
  assert.equal(parkSite, site)
  // Two pistes are called Standard. This is the lower one, wherever the
  // atlas lists it.
  assert(distance(at(line, 0), [566.9, 667.8]) < 1, 'the site is lower Standard')
  assert.equal(site.gate, 70)
  assert(park.features.at(-1).lip + park.features.at(-1).exit < 280)
  const { boxes } = furnish(park, park.height)
  const across = (s, v) => point(at(line, s), bearing(at(line, s - 1), at(line, s + 1)) + Math.PI / 2, v)
  for (let s = 52; s < line.len - 2; s += 0.5) {
    const edge = widthAt(line, s) / 2
    const clear = (v, pad) => {
      const p = across(s, v)
      return park.lift(...p) < 0.01 && !boxes.some(({ box }) => slideBox([...p], box, pad))
    }
    // 5.5 m of untouched piste on the rider's right, past every jump. Even
    // a centimetre of shaped snow counts.
    if (s < 280) for (let d = 0; d <= 5.5; d += 0.25) assert(clear(d - edge, 0.05), `${s} ${d}`)
    else for (let v = -edge; v <= edge; v += 0.5) assert(clear(v, 0.4), `${s} ${v}`)
    // The edge poles stand every 52 m, on both sides.
    if (s % 52 === 0) for (const v of [-edge, edge]) assert(clear(v, 0.15), `pole at ${s}`)
  }
  // Guests come through the narrowest part in single file.
  const free = obstacleIndex({ ...lifts, laneBoxes: [...lifts.lanes, ...park.keepOut] }, atlas)
  const lines = course(line, site.run, height, free).tracks.map(({ path }) => path)
  for (let s = 140; s < 235; s += 5) {
    const places = lines.map((path) => path.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)))
    for (const { p } of places) assert(nearest(line, p).d < widthAt(line, s) / 2 - 0.8)
    assert(distance(places[0].p, places.at(-1).p) < 5.5)
  }
})

test('the game builds the piste on the survey and rides on the height with the jumps', () => {
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8')
  const steps = ['= scenery(view', '= snowpark(view', 'H = view.terrain.height', '= terraceAccess(hut, H)']
  const order = steps.map((step) => {
    assert.equal(game.split(step).length, 2, `${step} appears once`)
    return game.indexOf(step)
  })
  assert.deepEqual(
    order,
    order.toSorted((a, b) => a - b),
  )
})

test('signs and flags disappear in the distance together with their posts, and flags read from both sides', () => {
  // Only the printing needs a browser. Any drawing call is accepted.
  const context = new Proxy({}, { get: () => () => {}, set: () => true })
  const before = globalThis.document
  globalThis.document = {
    createElement: () => ({ getContext: () => context }),
    fonts: { check: () => true },
  }
  try {
    const scene = new Scene()
    const surface = {
      colorNode: vec3(1),
      normalNode: normalWorld,
      positionNode: positionLocal,
      opacityNode: float(1),
    }
    const terrain = { height, surface, grain: new Texture(), focus() {} }
    const park = snowpark({ scene, terrain }, atlas, { laneBoxes: [] }, { now: () => 0, tell() {} })
    const line = atlas.runs[parkSite.run]
    const shown = (name) => {
      for (let o = scene.getObjectByName(name); o; o = o.parent) if (!o.visible) return false
      return true
    }
    const near = at(line, 100)
    for (const [away, want] of [
      [0, true],
      [2000, false],
      [0, true],
    ]) {
      park.update([near[0] + away, near[1]], 1)
      for (const name of ['ParkProps', 'ParkPrints']) assert.equal(shown(name), want, `${name} at ${away} m`)
      assert(shown('ParkSnow'), 'the jumps stay part of the hill')
    }
    // The list for the cameras covers all of the cloth, also when it sways.
    assert.equal(park.flags.length, 2 + park.shape.features.length)
    const seen = new Set()
    const cloth = scene.getObjectByName('ParkPrints').geometry.attributes
    for (let i = 0; i < cloth.position.count; i++) {
      if (!cloth.wave.getY(i)) continue
      const [x, y, z] = [cloth.position.getX(i), cloth.position.getY(i), cloth.position.getZ(i)]
      const flag = park.flags.find(([a, b]) => Math.hypot(x - a, z - b) < 0.4)
      assert(flag, 'a flag is missing from the list')
      assert(Math.hypot(x - flag[0], z - flag[1], 0.21 * cloth.wave.getX(i)) < flag[2])
      assert(y < park.height(flag[0], flag[1]) + flag[3])
      seen.add(flag)
    }
    assert.equal(seen.size, park.flags.length)
    // The rider can brush through one.
    for (const [x, z] of park.flags)
      assert(!park.boxes(0).some((box) => slideBox([x, z], box, 0)), 'flags are not solid')
    // Where a flag has print, the other face has the same spot mirrored.
    const { position, normal, uv, wave } = scene.getObjectByName('ParkPrints').geometry.attributes
    const faces = new Map()
    for (let i = 0; i < position.count; i++) {
      if (!wave.getY(i)) continue
      const spot = [position.getX(i), position.getY(i), position.getZ(i)].map((x) => x.toFixed(4)).join()
      faces.set(spot, [...(faces.get(spot) ?? []), i])
    }
    assert(faces.size > 100)
    const [left, width] = [568 / 1024, 148 / 1024]
    for (const pair of faces.values()) {
      assert.equal(pair.length, 2)
      const [a, b] = pair
      assert(normal.getX(a) * normal.getX(b) + normal.getZ(a) * normal.getZ(b) < -0.99)
      assert(Math.abs(uv.getX(a) + uv.getX(b) - 2 * left - width) < 1e-6)
      assert.equal(wave.getY(a), wave.getY(b))
    }
  } finally {
    globalThis.document = before
  }
})
