import { Euler } from 'three/webgpu'
import test from 'node:test'
import assert from 'node:assert/strict'
import { V } from '../src/geometry.js'
import { motion, rideStep, fly, launch, tick } from '../src/motion.js'
import { boardSlope, carvePose, wipeout } from '../src/riding.js'
import { createSnowSurface, groomedSnow, deepSnow, pisteThickness } from '../src/snow-surface.js'
import { wrap } from '../src/routes.js'

const flat = { dx: 0, dz: 0 }
const hill = { dx: 0, dz: 0.4 }
function ride(m, seconds, steer, brake = false, slope = flat, surface = groomedSnow) {
  for (let i = 0; i < Math.round(seconds / tick); i++) rideStep(m, tick, slope, steer, false, brake, surface)
  return m
}

test('speed, grip and the force holding a traverse set the edge angle', () => {
  const turn = (speed, snow) => ride(motion(0, speed), 0.55, 1, false, flat, snow)
  const slow = turn(2)
  const fast = turn(17)
  const soft = turn(17, deepSnow)
  assert(slow.cant > 0 && slow.cant < 0.25)
  assert(fast.cant > 0.65 && fast.cant < 0.86)
  assert(fast.lean > 0.44 && fast.lean < fast.cant)
  assert(soft.cant < fast.cant && soft.lean < fast.lean)
  assert.equal(turn(0).cant, 0)
  for (const side of [-1, 1]) {
    const traverse = ride(motion((side * Math.PI) / 2, 14), 0.6, 0, false, hill)
    assert(side * traverse.cant > 0.15, 'uphill edge supports a straight traverse')
  }
})

test('linked turns load the leading boot, settle aft and cross a flat base once', () => {
  const m = ride(motion(0, 15), 0.12, 1)
  assert(m.transfer > 0.12)
  ride(m, 0.7, 1)
  assert(m.transfer < -0.1)
  let minimum = 1,
    changes = 0,
    lead = 0
  for (let i = 0; i < 72; i++) {
    const previous = m.cant
    ride(m, tick, -1)
    minimum = Math.min(minimum, Math.abs(m.cant))
    lead = Math.max(lead, m.transfer)
    if (Math.sign(previous) !== Math.sign(m.cant)) changes++
    assert(Math.abs(previous - m.cant) < 0.135)
  }
  assert(lead > 0.26 && minimum < 0.07)
  assert.equal(changes, 1)
  assert(m.cant < -0.6 && m.lean < -0.4)
})

test('braking alone rolls onto the uphill edge and holds it through a stop', () => {
  for (const snow of [groomedSnow, deepSnow]) {
    for (const steer of [-1, 0, 1]) {
      const side = steer || 1
      const m = ride(motion(0, 14), tick, steer, true, hill, snow)
      ride(m, 0.43, 0, true, hill, snow)
      assert(side * m.slip > 1.1)
      assert(side * m.cant > 0.5 && side * m.lean > 0.36)
      const peak = Math.abs(m.cant)
      ride(m, 4, 0, true, hill, snow)
      assert.equal(m.speed, 0)
      assert(side * m.cant > 0.25 && Math.abs(m.cant) < peak)
      ride(m, 0.56, 0, false, hill, snow)
      assert(m.speed > 1.5 && Math.abs(m.cant) < 0.03)
    }
  }
})

test('opposite steering cannot flip a braking edge or whip the nose around at walking speed', () => {
  for (const side of [-1, 1]) {
    const m = ride(motion(side * 1.5, 13), 0.52, side, false, hill)
    let peak = 0
    for (let i = 0; i < 360; i++) {
      const yaw = m.yaw
      ride(m, tick, -side, true, hill)
      peak = Math.max(peak, Math.abs(m.yaw - yaw) / tick)
      assert(m.slip * side > 0)
      if (!m.speed) break
    }
    assert.equal(m.speed, 0)
    assert(peak < 3.4, 'final heading changes stay inside the camera pan rate')
  }
})

test('a stop settles across the hill and the nose swings smoothly into a new fall line on release', () => {
  for (let i = 0; i < 24; i++) {
    const m = ride(motion((i * Math.PI) / 12, 9), 4, 0, true, hill)
    assert.equal(m.speed, 0)
    assert(Math.abs(Math.cos(m.yaw + m.slip)) < 0.05)
    assert(m.cant * Math.sin(m.yaw + m.slip) > 0.3)
    for (let j = 0; j < 90; j++) {
      const heading = m.yaw + m.slip
      const twist = m.twist
      ride(m, tick, 0, false, hill)
      assert(Math.abs(wrap(m.yaw + m.slip - heading)) < tick * 7)
      assert(Math.abs(m.twist - twist) < tick * 7)
    }
    assert(m.vz > 2 && Math.abs(m.slip) < 0.03)
  }
})

test('braking builds as the board turns across travel and never adds energy on a flat', () => {
  for (const snow of [groomedSnow, deepSnow]) {
    const m = motion(0, 16)
    const losses = []
    for (let i = 0; i < 360; i++) {
      const speed = m.groundSpeed
      ride(m, tick, 0, true, flat, snow)
      assert(m.groundSpeed <= speed)
      losses.push((speed - m.groundSpeed) / tick)
    }
    assert(losses[36] > losses[6] + 2)
    assert.equal(m.speed, 0)
  }
})

test('the board stays on the raised snow through the powder at a piste shoulder', () => {
  const snow = createSnowSurface([
    {
      p: [
        [0, -10],
        [0, 10],
      ],
      width: 20,
    },
  ])
  assert.equal(snow.sample([9.4, 0], 9).kind, 'powder')
  assert.equal(snow.pisteHeight(9.4, 0), pisteThickness)
  assert.equal(snow.pisteHeight(10.2, 0), 0)
  const lip = snow.pisteHeight(9.75, 0)
  assert(lip > 0 && lip < pisteThickness)
})

test('switch reverses the loaded boot edge but keeps the same path and spray side', () => {
  const regular = motion(0, 16)
  const reversed = motion(0, 16)
  reversed.switch = true
  for (const [input, brake] of [
    [1, false],
    [-1, false],
    [0, true],
  ]) {
    for (const m of [regular, reversed]) ride(m, 0.53, input, brake, hill)
    const a = carvePose(regular)
    const b = carvePose(reversed)
    assert.equal(regular.yaw, reversed.yaw)
    assert.equal(regular.groundSpeed, reversed.groundSpeed)
    assert.equal(regular.cant, reversed.cant)
    assert.equal(a.cant, -b.cant)
    assert.equal(a.lean, -b.lean)
    assert.equal(a.transfer, b.transfer)
    assert(a.pressure > 0.5 && a.pressure <= 1)
  }
})

test('free flight relaxes the edge and a crash clears all pressure before recovery', () => {
  const m = ride(motion(0, 15), 0.6, 1)
  launch(m, flat, 0.75)
  for (let i = 0; i < 52; i++) assert(!fly(m, tick, 0, 0, flat))
  assert(Math.abs(m.cant) < 0.015 && Math.abs(m.lean) < 0.015)
  while (!fly(m, tick, 0, 0, flat)) {}
  ride(m, 0.6, 1)
  assert(m.cant > 0.5)
  wipeout(m, { nx: 0, nz: -1 }, 8)
  assert.equal(Math.abs(m.cant) + Math.abs(m.lean) + Math.abs(m.transfer), 0)
})

test('both edges follow the same snow plane at every heading through a broadside stop', () => {
  for (const slope of [hill, { dx: 0.65, dz: -0.55 }, { dx: -0.48, dz: 0.38 }]) {
    const normal = V(slope.dx, 1, slope.dz).normalize()
    for (let i = 0; i < 96; i++) {
      const yaw = (i * Math.PI) / 48
      const { pitch, roll } = boardSlope(slope, yaw)
      const axes = new Euler(pitch, yaw, roll, 'YXZ')
      const forward = V(0, 0, 1).applyEuler(axes)
      const side = V(1, 0, 0).applyEuler(axes)
      assert(Math.abs(forward.dot(normal)) < 1e-8)
      assert(Math.abs(side.dot(normal)) < 1e-8)
    }
  }
})
