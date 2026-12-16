import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Texture, Vector3 } from 'three/webgpu'
import { float, normalWorld, positionLocal, vec3 } from 'three/tsl'
import { height } from './height.mjs'
import { boxFeel, boxRide } from '../src/box-ride.js'
import { chaseView } from '../src/chase.js'
import { avoid, slideBox } from '../src/contacts.js'
import { footJump } from '../src/foot-jump.js'
import { liftLines } from '../src/lift-lines.js'
import { crest, deflect, fallLine, fly, launch, motion, rideStep, tick, walkStep } from '../src/motion.js'
import { boxModel, boxReport, boxShape, boxSite, boxSize, parkBox, rampMesh } from '../src/park-box.js'
import { parkRun, parkShape, parkSite } from '../src/park-shape.js'
import { planSigns } from '../src/piste-signs.js'
import { flex, impactSpeed, settleLanding, touchdown, wipeout } from '../src/riding.js'
import { at, nearest, prepare, widthAt, wrap } from '../src/routes.js'
import { course, obstacleIndex } from '../src/slope-traffic.js'
import { createSnowSurface, pisteThickness } from '../src/snow-surface.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const snow = createSnowSurface(atlas.runs)
const lifts = liftLines(atlas, height)
const line = parkRun(atlas.runs, boxSite.run)
const shape = boxShape(line, height)
const { length } = boxSize
const { half, local, place } = shape
// The box is missing from this one. Its floor is the snow, everywhere.
const bare = {
  ...boxRide(shape),
  floor: (p) => height(...p),
  slope: () => null,
  surface: () => null,
  guide: (p, m, steer) => steer,
  walls: () => [],
  track: () => false,
  settle: () => null,
}

// Ride past or over the box without the browser, in the same order of events
// as the ride branch in src/game.js. `u` runs down the box from its front
// edge and `v` across it, positive to the rider's left.
function ride({
  from = -30,
  v = 0,
  angle = 0,
  speed = 14.5,
  stance = false,
  steer = () => 0,
  jump = () => false,
  brake = () => false,
  time = 0,
  until = 45,
  box = null,
  frame = () => {},
} = {}) {
  let p = place(from, v),
    t = time,
    charge = 0,
    fall = null
  box ??= boxRide(shape, { now: () => t })
  const hill = box === bare ? height : shape.height
  const m = motion(shape.yaw + angle, speed)
  m.switch = stance
  const results = [],
    tricks = [],
    touches = [],
    path = []
  while (t < time + 30 && !fall) {
    t += tick
    const [u, across] = local(...p)
    if (u > until || (u > length && Math.abs(across) > 40)) break
    const old = box.floor(p)
    const surface = snow.sample(p, 9)
    const left = steer(u, across, m)
    const slope = box.slope(p) ?? fallLine(hill, p)
    let release = false
    if (jump(u, across, m)) charge = Math.min(0.75, charge + tick)
    else release = charge > 0
    if (!m.lift) {
      if (box.sliding) box.slide(tick, m, p, left, brake(u))
      else rideStep(m, tick, slope, box.guide(p, m, left), false, brake(u), surface, charge)
      if (release && !box.waits(p, m) && (!m.landing || m.landing.settled)) {
        launch(m, slope, charge, surface)
        charge = 0
      } else if (!charge && !box.sliding && m.speed >= 8) crest(m, box.surface(p) ?? hill, p, old, tick)
    }
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    const [x, z] = p
    avoid(p, [], [], box.walls(p, m.lift), m.lift)
    const dx = p[0] - x,
      dz = p[1] - z
    const depth = Math.hypot(dx, dz)
    if (depth > 1e-6) {
      const hit = { kind: 'obstacle', nx: dx / depth, nz: dz / depth }
      const impact = impactSpeed(m, hit)
      if (impact >= 4.2) {
        box.drop()
        fall = { ...wipeout(m, hit, impact), at: local(...p) }
        break
      }
      deflect(m, dx, dz)
    }
    if (box.track(tick, p, m.lift, m, charge)) charge = 0
    if (m.lift) {
      const slope = box.slope(p) ?? fallLine(hill, p)
      const flight = m.flightTime
      if (fly(m, tick, old, box.floor(p), slope, left)) {
        const landing = touchdown(m)
        touches.push({
          ...landing,
          impact: m.impact,
          air: flight + tick,
          at: local(...p),
          onDeck: box.sliding,
        })
      }
    } else {
      const landing = settleLanding(m, tick)
      if (landing) tricks.push(landing)
      const result = box.settle(tick, m)
      if (result) results.push({ ...result, u: local(...p)[0] })
    }
    flex(m, charge, t, tick)
    path.push([...p, m.lift])
    frame({ p, m, t, box, u: local(...p)[0], v: local(...p)[1] })
  }
  return { box, m, p, t, results, tricks, touches, path, fall, heading: wrap(m.yaw - shape.yaw) }
}
const across = (side) => (u) => (u > 0.5 && u < 8.5 ? side : 0)
const only = ({ results, tricks, fall }, label) => {
  assert.equal(fall, null)
  assert.equal(results.length, 1)
  assert.equal(results[0].label, label)
  assert.equal(results[0].points, label === 'Boardslide' ? 150 : 100)
  // Never a jump or a landing for the same slide.
  assert.deepEqual(tricks, [])
  return results[0]
}

test('the box stands on the rider’s left of Baby dx with a full ski run beside it', () => {
  assert.equal(line.name, 'Baby dx')
  const { left, right, gap, grade } = boxReport(shape, height)
  assert(boxSite.offset > 0 && right > 20, `${right} m of open piste`)
  assert(left > 6, `${left} m to the trees`)
  assert(gap[0] > 0.15 && gap[1] < 0.5, `${gap}`)
  assert(grade > 0.2 && grade < 0.32)
  // Nothing from the jumps on Standard, and no other run or lift.
  const park = parkShape(parkRun(atlas.runs, parkSite.run), height, parkSite)
  for (let u = -boxSize.ramp - 1; u < length + 20; u += 0.5)
    for (let v = -shape.side; v <= shape.side; v += 0.5) {
      const [x, z] = place(u, v)
      assert.equal(park.lift(x, z), 0)
      const { s, d } = nearest(line, [x, z])
      assert(widthAt(line, s) / 2 - d > 4)
      for (const run of atlas.runs) {
        if (run === line || run.diff === 4) continue
        const near = nearest(run, [x, z])
        assert(near.d > widthAt(run, near.s) / 2, run.name)
      }
      assert(!lifts.liftClear(x, z))
    }
  for (const { p } of planSigns(atlas, snow, lifts, height)) {
    const [u, v] = local(...p)
    assert(u < -40 || u > length + 20 || Math.abs(v) > half + 2)
  }
})

test('the ramp only adds snow, without a step, and meets the deck flush', () => {
  for (let v = -shape.side - 1; v <= shape.side + 1; v += 0.1)
    for (let u = -boxSize.ramp - 2; u < 4; u += 0.05) {
      const p = place(u, v)
      assert(shape.lift(...p) >= 0)
      for (const q of [place(u + 0.05, v), place(u, v + 0.05)])
        assert(Math.abs(shape.height(...q) - shape.height(...p)) < 0.05, `${u.toFixed(2)} ${v.toFixed(2)}`)
    }
  for (const v of [-half, -0.4, 0, 0.4, half]) {
    assert(Math.abs(shape.height(...place(-0.001, v)) - shape.plane(0)) < 0.003)
    for (let u = 0.01; u < length; u += 0.1) {
      const p = place(u, v * 0.999)
      assert(shape.deck(...p) >= shape.height(...p) - 1e-9)
    }
  }
  for (const p of [
    place(-boxSize.ramp - 0.1),
    place(length / 2),
    place(length + 1),
    place(0, 4),
    at(line, 30),
  ])
    assert.equal(shape.height(...p), height(...p))
  assert.equal(shape.deck(...place(5, half + 0.01)), null)
  assert.equal(shape.deck(...place(length + 0.01)), null)
})

test('a straight slide pays 100 once and keeps speed, direction and stance', () => {
  for (const stance of [false, true])
    for (const speed of [4, 8, 12, 14.5, 17, 20]) {
      const entry = {},
        leaving = {}
      const result = ride({
        from: -14,
        speed,
        stance,
        frame({ u, v, m, box }) {
          if (!box.sliding) return
          entry.speed ??= m.groundSpeed
          Object.assign(leaving, { speed: m.groundSpeed, yaw: wrap(m.yaw - shape.yaw), v, slip: m.slip })
          assert.equal(m.lift, 0)
          assert(Math.abs(v) < 0.25)
        },
      })
      const paid = only(result, '50-50')
      assert.equal(paid.switch, stance)
      assert.equal(result.m.switch, stance)
      assert(paid.distance > length - 0.5 && paid.distance <= length)
      assert(paid.u < length + 10, 'the result follows the roll-off')
      // No boost and no brake: gravity at most, and about as fast as the snow beside it.
      assert(leaving.speed < Math.sqrt(entry.speed ** 2 + 2 * 9.81 * 3.2))
      const open = {}
      ride({ from: -14, speed, box: bare, frame: ({ u, m }) => u < length && (open.speed = m.groundSpeed) })
      assert(Math.abs(leaving.speed - open.speed) < 0.5, `${leaving.speed} ${open.speed}`)
      assert(Math.abs(leaving.yaw) < 0.03 && Math.abs(leaving.slip) < 0.05)
      assert(Math.abs(result.heading) < 0.06)
      // Low and short: the replay recorder calls 0.3 s in the air a jump.
      const [drop] = result.touches
      assert.equal(result.touches.length, 1)
      assert.equal(drop.points, 0)
      assert(!drop.caught && drop.impact < 3)
      assert(drop.air < 0.29, `${drop.air}`)
    }
})

test('holding a direction turns the board across the box for 150, either way round', () => {
  for (const stance of [false, true])
    for (const side of [-1, 1]) {
      let most = 0,
        wide = 0
      const result = ride({
        stance,
        steer: across(side),
        frame({ m, v, box }) {
          if (!box.sliding) return
          most = Math.max(most, side * m.slip)
          wide = Math.max(wide, Math.abs(v))
        },
      })
      const paid = only(result, 'Boardslide')
      assert.equal(paid.switch, stance)
      assert(most > 1.2 && most < Math.PI / 2, 'sideways, and never past it')
      assert(wide < 0.3, 'turning the board doesn’t steer the rider off')
      assert(Math.abs(result.heading) < 0.06)
      assert(Math.abs(result.m.slip) < 0.1)
    }
  // Held to the very end, the board still comes round before the snow.
  for (const side of [-1, 1])
    only(ride({ steer: (u) => (u > 0.5 && u < length + 0.5 ? side : 0) }), 'Boardslide')
  // A quick flick isn't a boardslide.
  only(ride({ steer: (u) => (u > 1 && u < 2.5 ? 1 : 0) }), '50-50')
})

test('slipping off the side pays nothing and rides away from the box', () => {
  for (const stance of [false, true])
    for (const side of [-1, 1]) {
      const result = ride({ from: -1, v: -0.3 * side, angle: 0.26 * side, stance })
      assert.equal(result.fall, null)
      assert.deepEqual(result.results, [])
      assert.deepEqual(result.tricks, [])
      assert.equal(result.box.result, null)
      assert.equal(result.box.state().missed, 'side')
      assert.equal(result.m.switch, stance)
      const [, v] = result.touches[0].at
      assert(v * side > half, 'off the side it was heading for')
      assert(result.m.groundSpeed > 14)
    }
})

test('a jump partway is an ordinary jump and ends the slide without a result', () => {
  const result = ride({ jump: (u) => u > 1.5 && u < 4.5 })
  assert.equal(result.fall, null)
  assert.deepEqual(result.results, [])
  assert.equal(result.box.state().missed, 'jump')
  assert(result.tricks.length <= 1 && result.tricks.every(({ points }) => points === 50))
  // Coming down on the deck again pays neither the jump nor the stub.
  let back = 0
  const short = ride({
    speed: 5,
    from: -3,
    jump: (u) => u > 0.5 && u < 0.9,
    frame: ({ box, m }) => (back += box.sliding && !m.lift && m.landing ? 1 : 0),
  })
  assert(back > 0, 'landed on the deck')
  assert.deepEqual(short.tricks, [])
  assert(short.results.length <= 1)
})

test('a jump released near the end pops from the end and still pays once', () => {
  const plain = ride()
  for (const until of [10.5, 11.5, 13, 16]) {
    const result = ride({ jump: (u) => u > 6 && u < until })
    only({ ...result, tricks: result.tricks.filter(({ age }) => age < 0) }, '50-50')
    assert(result.touches[0].at[0] > plain.touches[0].at[0])
    assert.equal(result.touches[0].points, 0)
  }
})

test('riding past on either side, in either stance, is the same run as without a box', () => {
  for (const stance of [false, true])
    for (const v of [-12, -8, -5, 5, 6]) {
      const options = { v, stance, steer: (u, across) => Math.max(-1, Math.min(1, 0.3 * (v - across))) }
      const result = ride(options)
      const open = ride({ ...options, box: bare })
      assert.deepEqual(result.path, open.path, `${v}`)
      assert.deepEqual([result.results, result.fall, result.box.state().missed], [[], null, ''])
      assert.equal(result.m.switch, stance)
    }
  // Close enough to touch the canes, but never lifted or caught.
  for (const v of [-1.7, 1.7]) {
    const result = ride({ v, steer: (u, across) => 0.3 * (v - across) })
    assert.equal(result.fall, null)
    assert.deepEqual(result.results, [])
    assert(result.m.groundSpeed > 15)
  }
})

test('a rider who lands beside the box stays on the snow there', () => {
  for (const side of [-1, 1])
    for (const stance of [false, true]) {
      const result = ride({
        from: -12,
        v: 1.75 * side,
        stance,
        jump: (u) => u < -9,
        frame({ p, u, v, m, box }) {
          if (u < 0 || u > length) return
          assert(Math.abs(v) > half + 0.15)
          assert(!box.sliding)
          assert.equal(box.floor(p), shape.height(...p))
          if (m.lift) assert(box.walls(p, m.lift).length <= 1)
        },
      })
      assert.equal(result.fall, null)
      assert(result.touches.some(({ at: [u] }) => u > 0 && u < length))
      assert.deepEqual(result.results, [])
    }
})

test('a rider can drop onto the deck from the air and slide out the rest', () => {
  const result = ride({ from: -11, speed: 14, jump: (u) => u < -5.5 })
  assert.equal(result.fall, null)
  const down = result.touches.find(({ onDeck }) => onDeck)
  assert(down, 'landed on the deck')
  // No pay for the jump on. The slide pays if enough deck is left.
  assert.deepEqual(result.tricks, [])
  const left = length - down.at[0]
  assert.equal(result.results.length, left > boxFeel.complete * length ? 1 : 0)
})

test('a hard hit on the side is a fall, and a brush only turns the rider', () => {
  for (const side of [-1, 1])
    for (const stance of [false, true]) {
      const hard = ride({ from: 2, v: 4 * side, angle: -0.8 * side, speed: 13, stance })
      assert(hard.fall, 'a fall')
      assert(hard.fall.impact > 4.2)
      const [u, v] = hard.fall.at
      assert(u > 2 && u < length && v * side > half, 'stopped outside the box')
      assert.deepEqual(hard.results, [])
      let closest = Infinity
      const soft = ride({
        from: 2,
        v: 1.6 * side,
        angle: -0.16 * side,
        speed: 13,
        stance,
        frame({ u, v }) {
          if (u > 2 && u < length - 0.2) closest = Math.min(closest, v * side)
        },
      })
      assert.equal(soft.fall, null)
      assert(closest > half + 0.2 && closest < half + 0.3, `${closest}`)
      assert(soft.m.groundSpeed > 12)
      assert.deepEqual(soft.results, [])
    }
})

// A walker on the snow with the same contacts, hop and floor as the game.
function walk(p, heading, seconds, { hop = () => false, box = boxRide(shape), frame = () => {} } = {}) {
  const m = motion(heading)
  const jump = footJump()
  let air = 0
  for (let t = 0; t < seconds; t += tick) {
    walkStep(m, tick, heading, 0, 1, false, fallLine(shape.height, p), air > 0)
    if (hop(t)) jump.press()
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    avoid(p, [], [], box.walls(p, air), air)
    box.track(tick, p, air)
    air = jump.step(tick, box.floor(p))
    frame({ p, air, box, feet: box.floor(p) + air, u: local(...p)[0], v: local(...p)[1] })
  }
  return { p, box, at: local(...p) }
}

test('on foot, the sides block, the ramp leads up and every edge steps down smoothly', () => {
  for (const side of [-1, 1]) {
    const blocked = walk(place(6, 4 * side), shape.yaw - (Math.PI / 2) * side, 4)
    assert(Math.abs(blocked.at[1] - (half + 0.25) * side) < 0.02, `${blocked.at}`)
    assert(!blocked.box.sliding)
    // A hop from the snow clears the low end. Walking on leaves the far side.
    let top = 0
    const over = walk(place(9, 2.2 * side), shape.yaw - (Math.PI / 2) * side, 4, {
      hop: (t) => t > 0.3 && t < 0.4,
      frame: ({ box }) => (top += box.sliding),
    })
    assert(top > 10 || over.at[1] * side > half, 'over it, or still beside it')
  }
  for (const heading of [0, 0.16, -0.16, 0.08, -0.08]) {
    let last,
      spot,
      deck = 0
    const { box } = walk(place(-4), shape.yaw + heading, 9, {
      frame({ p, feet, box }) {
        if (last !== undefined) assert(Math.abs(feet - last) < 0.04, `${feet - last}`)
        // The sides never shove anyone who has just stepped down.
        if (spot) assert(Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 0.03)
        spot = p
        last = feet
        deck += box.sliding
      },
    })
    assert(deck > 20)
    assert(!box.sliding)
    assert.equal(box.result, null, 'no points on foot')
  }
  // Around the box nothing moves the feet but the snow.
  walk(place(-12, -2.6), shape.yaw, 9, {
    frame({ p, feet }) {
      assert.equal(feet, shape.height(...p))
    },
  })
})

test('each slide settles one result, kept until the next slide or a reset', () => {
  let clock = 0
  const box = boxRide(shape, { now: () => clock })
  const seen = new Set()
  let last = null
  for (const [i, options] of [{}, { steer: across(1) }, { stance: true }].entries()) {
    const result = ride({
      ...options,
      box,
      frame({ t, box }) {
        clock = t + i * 40
        if (box.state().sliding) last = null
        if (!last && box.result) last = box.result
        assert.equal(box.result, last, 'the same result until the next slide')
      },
    })
    const paid = only(result, i === 1 ? 'Boardslide' : '50-50')
    assert.deepEqual(Object.keys(box.result), [
      'id',
      'at',
      'points',
      'feature',
      'label',
      'distance',
      'switch',
    ])
    assert.equal(paid.feature, 'Baby dx box')
    assert(paid.at > i * 40 && typeof paid.id === 'string' && !seen.has(paid.id))
    seen.add(paid.id)
    for (let k = 0; k < 200; k++) assert.equal(box.settle(tick, result.m), null)
    // Riding past leaves it alone. Only the next slide clears it.
    ride({ v: -6, box })
    assert.equal(box.result.id, paid.id)
  }
  box.clear()
  assert.equal(box.result, null)
  const { results } = ride({ box })
  assert(!seen.has(results[0].id), 'ids stay unique after a reset')
  // A slide that pays nothing still replaces the last result.
  ride({ from: -1, v: -0.3, angle: 0.26, box })
  assert.equal(box.result, null)
})

test('a fall on the deck or in the drop pays nothing, and the slide can be ridden again', () => {
  for (const at of [5, length + 1]) {
    const box = boxRide(shape)
    let hit = false
    const { results } = ride({
      box,
      frame({ u }) {
        if (hit || u < at) return
        hit = true
        box.drop()
      },
    })
    assert(hit)
    if (at > length) assert.deepEqual(results, [])
    else assert(results.length === 0 || results[0].distance < length - at + 0.5)
    box.clear()
    only(ride({ box }), '50-50')
  }
  // Fallen riders slide on over the deck and down to the snow.
  const box = boxRide(shape)
  let p = place(8),
    last = null
  box.track(tick, p, 0.5)
  assert(box.sliding)
  box.drop()
  for (let i = 0; i < 300; i++) {
    p = place(8 + i * tick * 3)
    box.track(tick, p, 0)
    const feet = box.floor(p)
    if (last !== null) assert(Math.abs(feet - last) < 0.035)
    last = feet
  }
  assert(!box.sliding)
  assert.equal(last, shape.height(...p))
  assert.equal(box.result, null)
})

test('the aim nudge only helps a rider on the ramp who isn’t steering', () => {
  const box = boxRide(shape)
  const m = motion(shape.yaw + 0.1, 12)
  assert(box.guide(place(-6), m, 0) < 0, 'back towards the box')
  assert.equal(box.guide(place(-6), m, 0.5), 0.5)
  assert.equal(box.guide(place(-6), m, -1), -1)
  for (const p of [place(-20), place(-6, 2.5), place(3, 1.4), at(line, 150)])
    assert.equal(box.guide(p, m, 0), 0)
  assert.equal(box.guide(place(-6), motion(shape.yaw + 0.6, 12), 0), 0, 'crossing the ramp')
})

test('the chase camera rolls off the box without a jolt and stays above the snow', () => {
  for (const desired of [4, 6.1]) {
    const state = {}
    let last,
      velocity,
      count = 0
    ride({
      frame({ p, m, box, u }) {
        if (count++ % 2 || u > 30) return
        const shot = chaseView(state, 1 / 60, {
          p,
          angle: shape.yaw,
          desired,
          shoulder: 0.56,
          speed: m.groundSpeed,
          height: shape.height,
          ...box.framing({ ground: box.floor(p) + pisteThickness, air: m.lift }),
          slope: 0.26,
          pullback: 0,
          lookUp: 0,
          boxes: [],
          walls: [],
          trees: [],
          towers: [],
        })
        const sin = Math.sin(shape.yaw),
          cos = Math.cos(shape.yaw)
        const x = p[0] - cos * shot.shift - sin * shot.range,
          z = p[1] + sin * shot.shift - cos * shot.range
        assert(shot.eye - shape.support(x, z) > 0.6)
        const v = last === undefined ? undefined : (shot.eye - last) * 60
        if (velocity !== undefined && u > -boxSize.ramp)
          assert(Math.abs(v - velocity) < 3.2, `${v - velocity} at ${u}`)
        velocity = v
        last = shot.eye
      },
    })
  }
})

test('guests keep to the main lane and still reach the bottom of the run', () => {
  const free = obstacleIndex({ ...lifts, laneBoxes: [...lifts.lanes, ...shape.keepOut] }, atlas)
  const open = obstacleIndex({ ...lifts, laneBoxes: lifts.lanes }, atlas)
  const { posts } = boxModel(shape, height)
  let passing = 0
  for (const [id, run] of atlas.runs.entries()) {
    if (nearest(run, place(0)).d > 180 || run.len < 120) continue
    const { tracks } = course(run, id, height, free)
    const before = course(run, id, height, open).tracks
    assert.equal(tracks.length, before.length, run.name)
    for (const [i, { path }] of tracks.entries()) {
      assert(path.at(-1).s > before[i].path.at(-1).s * 0.85, run.name)
      for (let j = 1; j < path.length; j++) {
        const [a, b] = [path[j - 1].p, path[j].p]
        for (let t = 0; t < 1; t += 0.2) {
          const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
          const [u, v] = local(...p)
          assert(
            u < -boxSize.ramp - 2 || u > length + 12 || Math.abs(v) > half + 1.5,
            `${run.name} ${u} ${v}`,
          )
          for (const { box } of posts) assert.equal(slideBox([...p], box, 0.42), 0)
        }
      }
      if (run === line) passing++
    }
  }
  assert.equal(passing, 3)
})

test('the drawn ramp matches the ridden snow and buries its edges', () => {
  const g = rampMesh(shape, height)
  const { position, normal, pisteEdge } = g.attributes
  let raised = 0
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const [u, v] = local(x, z)
    const gap = y - shape.height(x, z) - pisteThickness
    const under = u > 0.01 && Math.abs(v) < half
    assert(gap < 0.002 && gap > (under ? -0.13 : -0.071), `${gap} at ${u} ${v}`)
    if (shape.lift(x, z) > 0.15 && !under) {
      assert(Math.abs(gap) < 0.002)
      raised++
    }
    // Float32 positions, so allow a millimetre at the buried rim.
    if (u < -boxSize.ramp - 0.1 || Math.abs(v) > shape.side) assert(y < height(x, z) + 0.011)
    const n = [normal.getX(i), normal.getY(i), normal.getZ(i)]
    assert(Math.abs(Math.hypot(...n) - 1) < 1e-5 && n[1] > 0.6)
    assert(Number.isFinite(pisteEdge.getX(i)))
  }
  assert(raised > 200)
  const { array } = g.index
  assert(array.length / 3 < 3000)
  for (let i = 0; i < array.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => array[i + k])
    const ux = position.getX(b) - position.getX(a),
      uz = position.getZ(b) - position.getZ(a)
    const vx = position.getX(c) - position.getX(a),
      vz = position.getZ(c) - position.getZ(a)
    assert(uz * vx - ux * vz > -1e-6)
  }
})

test('the drawn deck is the plane under the board, and its posts leave every line open', () => {
  const { batch, prints, posts, flags } = boxModel(shape, height)
  const p = prints.attributes.position,
    n = prints.attributes.normal
  // The first quad is the deck. Its corners are the footprint.
  for (let i = 0; i < 4; i++) {
    const [u, v] = local(p.getX(i), p.getZ(i))
    assert(Math.abs(Math.abs(v) - half) < 1e-3 && (Math.abs(u) < 1e-3 || Math.abs(u - length) < 1e-3))
    assert(Math.abs(p.getY(i) - shape.plane(u) - pisteThickness) < 1e-3)
    assert(n.getY(i) > 0.9)
  }
  // Every printed face is wound towards its own normal.
  const { array } = prints.index
  const corner = (i) => new Vector3().fromBufferAttribute(p, i)
  for (let i = 0; i < array.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(array[i + k]))
    const facing = b.sub(a).cross(c.sub(a)).normalize()
    assert(facing.dot(new Vector3().fromBufferAttribute(n, array[i])) > 0.99)
  }
  // Nothing in the frame stands proud of the deck where a board slides.
  for (let i = 0; i < batch.p.length; i += 3) {
    const [u, v] = local(batch.p[i], batch.p[i + 2])
    if (u < 0.1 || u > length - 0.1 || Math.abs(v) > half - 0.05) continue
    assert(batch.p[i + 1] < shape.plane(u) + pisteThickness)
  }
  assert([...batch.p, ...batch.n, ...p.array, ...prints.attributes.uv.array].every(Number.isFinite))
  assert(batch.i.length / 3 < 4000)
  for (const { box, top } of posts) {
    assert(top > 1 && top < 4)
    for (let u = -45; u < length + 25; u += 0.25)
      for (const v of [-14, -6, -2, -1, 0, 1, 2])
        assert.equal(slideBox(place(u, v), box, 0.42), 0, `${u} ${v}`)
  }
  for (const [x, z] of flags) assert(Math.abs(local(x, z)[1]) > half + 0.3)
})

test('building the box changes the ride height only at the ramp and hides it far away', () => {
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
    const shadows = []
    const terrain = {
      height,
      surface,
      grain: new Texture(),
      focus: (p, kind) => shadows.push([p.y, kind]),
    }
    const world = { laneBoxes: [] }
    const box = parkBox({ scene, terrain }, atlas, world, { now: () => 0 })
    assert.notEqual(terrain.height, height)
    for (const p of [place(-3), place(4), place(6, 5), at(line, 200), atlas.areas[0].p])
      assert.equal(terrain.height(...p), shape.height(...p))
    assert.deepEqual(world.laneBoxes, shape.keepOut)
    const root = scene.getObjectByName('ParkBox')
    assert.deepEqual(
      root.children.map((o) => o.name),
      ['BoxRamp', 'BoxFrame', 'BoxPrints'],
    )
    const middle = place(length / 2)
    for (const [away, want] of [
      [0, true],
      [900, false],
      [0, true],
    ]) {
      box.update([middle[0] + away, middle[1]])
      assert.equal(root.visible, want)
    }
    // The soft shadow stays on the survey, lifts with the ramp and leaves
    // the snow for the plastic while the board is on the deck.
    const shadow = (p, y, kind = 'board') => {
      terrain.focus(new Vector3(p[0], y, p[1]), kind, shape.yaw)
      return shadows.pop()
    }
    const [x, z] = place(-2)
    const [level, kind] = shadow([x, z], shape.height(x, z) + pisteThickness)
    assert(Math.abs(level - height(x, z) - pisteThickness) < 1e-6)
    assert.equal(kind, 'board')
    assert.equal(shadow(middle, shape.plane(length / 2) + pisteThickness)[1], 'none')
    assert.equal(shadow(place(6, 3), height(...place(6, 3)))[1], 'board')
    assert.equal(box.boxes(0).length, 1)
    assert.equal(box.boxes(6).length, 0)
  } finally {
    globalThis.document = before
  }
})

test('the same box adapts to another piste and to the right of the run', () => {
  for (const site of [
    { ...boxSite, offset: -7 },
    { name: 'Baby dx box', run: 19, at: 180, offset: 8 },
  ]) {
    const other = boxShape(line, height, site)
    const { gap } = boxReport(other, height)
    assert(gap[0] > 0.15 && gap[1] < 0.75, `${gap}`)
    const [u] = other.local(...other.place(3, 0.2))
    assert(Math.abs(u - 3) < 1e-9)
    const { posts } = boxModel(other, height)
    const [, v] = other.local(...posts[0].box)
    assert.equal(Math.sign(v), Math.sign(site.offset), 'the sign stands by the trees')
  }
})
