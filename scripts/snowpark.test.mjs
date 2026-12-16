import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { height } from './height.mjs'
import { chaseView } from '../src/chase.js'
import { slideBox } from '../src/contacts.js'
import { liftLines } from '../src/lift-lines.js'
import { crest, fallLine, fly, launch, motion, rideStep, tick } from '../src/motion.js'
import { lipStep, parkShape } from '../src/park-shape.js'
import { parkRide } from '../src/park-ride.js'
import { planSigns } from '../src/piste-signs.js'
import { settleLanding, touchdown } from '../src/riding.js'
import { at, distance, nearest, prepare, widthAt, wrap } from '../src/routes.js'
import { course, obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface, pisteThickness } from '../src/snow-surface.js'
import { furnish, snowMesh } from '../src/snowpark.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const snow = createSnowSurface(atlas.runs)
const line = atlas.runs.find((r) => r.name === 'Baby dx')
const park = parkShape(line, height)
const lifts = liftLines(atlas, height)

// The same order of events as the game loop, without the browser.
function ride({
  from = 20,
  lane = park.spec.offset,
  speed = 3.25,
  charge = 0,
  hour = 9,
  limit = Infinity,
  tuck = false,
  steer = () => 0,
  flip = () => 0,
  grab = 0,
  stance = false,
  frame = () => {},
} = {}) {
  let p = park.lane(from, lane)
  const m = motion(park.axis, speed)
  m.switch = stance
  const jumps = [],
    log = parkRide(park)
  for (let i = 0; i < 120 / tick; i++) {
    if (nearest(line, p).s > 285) break
    const slope = park.slope(park.height, p)
    const before = park.height(...p)
    if (!m.lift) {
      const drift = park.features[0].local(...p)[1] + park.spec.offset - lane
      const turn = 2 * wrap(park.axis - m.yaw) - 0.05 * drift
      const surface = snow.sample(p, hour)
      rideStep(m, tick, slope, Math.max(-1, Math.min(1, turn)), tuck, m.groundSpeed > limit, surface, charge)
      const kicker = park.lip(p, m, tick)
      if (kicker) log.launch(m, p, kicker, charge)
      else if (m.speed >= 8) crest(m, park.height, p, before, tick)
    }
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    if (m.lift) {
      const after = park.height(...p)
      const t = m.flightTime
      if (fly(m, tick, before, after, fallLine(park.height, p), steer(t), grab, flip(t))) {
        const jump = log.touch(m, p)
        const impact = m.impact
        const landing = touchdown(m)
        if (jump) jumps.push({ ...jump, ...landing, impact, landing, stance: m.switch })
      } else log.air(tick, m)
    } else settleLanding(m, tick)
    frame(m, p, log)
  }
  return { jumps, m, p }
}

test('the jumps only add snow, inside the piste and clear of neighbouring runs, lifts and signs', () => {
  const { bounds } = park
  for (const f of park.features)
    for (let u = f.reach[0] - 3; u < f.reach[1] + 3; u += 0.5)
      for (let v = -f.half - 2; v <= f.half + 2; v += 0.5) {
        const [x, z] = f.place(u, v)
        const lift = park.lift(x, z)
        assert(lift >= 0)
        if (lift < 0.05) continue
        const { s, d } = nearest(line, [x, z])
        assert(widthAt(line, s) / 2 - d > 0.8, `${f.name} reaches the edge of the piste`)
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
    at(line, 150),
    atlas.areas[0].p,
  ])
    assert.equal(park.height(x, z), height(x, z))
  const signs = planSigns(atlas, snow, lifts, height)
  for (const { p } of signs) assert.equal(park.lift(...p), 0)
})

test('the shaped snow is continuous, with one hard edge at each lip', () => {
  for (const f of park.features) {
    for (const v of [-2, 0, 2]) {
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

test('the nose follows the ramp until the last contact with the lip', () => {
  for (const f of park.features) {
    const steep = (u) => {
      const { dx, dz } = park.slope(park.height, f.place(u, 0.4))
      return dx * f.heading[0] + dz * f.heading[1]
    }
    for (const u of [-0.6, -0.2, -0.02]) assert(Math.abs(steep(u) + Math.tan((f.up * Math.PI) / 180)) < 0.08)
    // A plain central difference would already point down the far side.
    const plain = fallLine(park.height, f.place(-0.1, 0.4))
    assert(plain.dx * f.heading[0] + plain.dz * f.heading[1] > steep(-0.1) + 0.05)
    assert(park.lip(f.place(-0.05, 0), { vx: f.heading[0] * 12, vz: f.heading[1] * 12 }, tick))
    assert(!park.lip(f.place(-0.05, 0), { vx: -f.heading[0] * 12, vz: -f.heading[1] * 12 }, tick))
    assert(!park.lip(f.place(-0.05, f.width / 2 + 1), { vx: f.heading[0] * 12, vz: f.heading[1] * 12 }, tick))
  }
})

test('letting the board run clears every table onto the landing ramp, with or without a pop', () => {
  for (const hour of [9, 11, 13, 16])
    for (const lane of [8.2, 9.6, 11])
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
          // Each kicker is bigger than the last.
          assert(jumps[0].distance < jumps[1].distance && jumps[1].distance < jumps[2].distance)
        }
})

test('a full pop adds height, and arriving too fast overshoots the black landing', () => {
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

test('slow riders land on the deck or roll over it without falling or scoring', () => {
  for (const limit of [4, 6, 9, 11.5]) {
    const { jumps, p } = ride({ limit })
    assert(nearest(line, p).s > 280, 'the line never traps a slow rider')
    for (const j of jumps) {
      assert(!j.caught && j.impact < 4.5)
      if (limit < 6) assert.equal(j.points, 0)
    }
  }
})

test('spins, grabs and flips finish inside each flight', () => {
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

test('an early release waits for the lip and other jumps keep their own takeoff', () => {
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

test('the tilled landing softens a drop without touching the flight or the firm deck', () => {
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

test('guests ski past the jump lane and still reach the bottom of the run', () => {
  const lanes = [...lifts.lanes, ...park.keepOut]
  const free = obstacleIndex({ ...lifts, laneBoxes: lanes }, atlas)
  const open = obstacleIndex({ ...lifts, laneBoxes: lifts.lanes }, atlas)
  const { boxes } = furnish(park, park.height)
  let passing = 0
  for (const [id, run] of atlas.runs.entries()) {
    if (nearest(run, park.lane(160, 9.6)).d > 180 || run.len < 120) continue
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
  assert.equal(passing, 3)
})

test('the snow mesh matches the riding surface and tucks its edges under the piste', () => {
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

test('posts, signs and ropes leave the gate, the ramps and the landings open', () => {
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

test('the chase camera stays above the jumps and passes each lip without a jolt', () => {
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

test('the park is easy to find from the top of Baby dx', () => {
  const gate = park.lane(park.spec.gate, park.spec.offset)
  assert(distance(gate, at(line, 20)) < 60)
  assert(park.spec.gate + 10 < park.features[0].lip - park.features[0].ramp + 4)
})
