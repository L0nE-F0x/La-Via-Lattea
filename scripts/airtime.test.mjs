import assert from 'node:assert/strict'
import test from 'node:test'
import { motion, rideStep, launch, fly, crest, tick } from '../src/motion.js'
import {
  boardRotation,
  carvePose,
  flex,
  landSpin,
  touchdown,
  settleLanding,
  wipeout,
  fallStep,
} from '../src/riding.js'
import { person } from '../src/people.js'
import { groundFall } from '../src/board-fall.js'
import { V } from '../src/geometry.js'
import { wrap } from '../src/routes.js'
import { deepSnow, groomedSnow } from '../src/snow-surface.js'

const flat = { dx: 0, dz: 0 }
const hill = { dx: 0, dz: 0.27 }

function jump(m, steer, seconds, charge = 0.75, surface = groomedSnow, hand = 0) {
  launch(m, hill, charge, surface)
  for (let i = 0; i < 200; i++) {
    const done = fly(m, tick, 0, -m.vz * hill.dz * tick, hill, i * tick < seconds ? steer : 0, hand)
    flex(m, 0, i * tick, tick)
    if (done) {
      const angle = boardRotation(m)
      const result = touchdown(m)
      assert(Math.abs(wrap(angle - boardRotation(m))) < 1e-9)
      return result
    }
  }
  assert.fail('board did not touch down')
}

function rideOut(m, surface = groomedSnow) {
  const awards = []
  for (let i = 0; i < 120; i++) {
    rideStep(m, tick, flat, 0, false, false, surface)
    const award = settleLanding(m, tick)
    if (award) {
      assert(i * tick > 0.07 && Math.abs(m.skidAngle) < 0.2)
      awards.push(award.points)
    }
  }
  return awards
}

test('a loaded edge builds rotation before takeoff without steering the airborne velocity', () => {
  for (const side of [-1, 1]) {
    const m = motion(0, 10)
    for (let i = 0; i < 60; i++) rideStep(m, tick, flat, side, false, false, groomedSnow, i * tick)
    assert(carvePose(m).wind * side > 0.9)
    launch(m, flat, 0.6)
    const { vx, vz, yaw } = m
    assert(m.spinRate * side > 4 && !m.spin)
    for (let i = 0; i < 25; i++) fly(m, tick, 0, 0, flat, side)
    const check = { ...m }
    const angle = m.spin
    const rate = m.spinRate
    for (let i = 0; i < 5; i++) {
      fly(m, tick, 0, 0, flat)
      fly(check, tick, 0, 0, flat, -side)
    }
    assert(Math.abs(m.spin) > Math.abs(angle))
    assert(m.spinRate * side > 0 && Math.abs(m.spinRate) < Math.abs(rate))
    assert(check.spinRate * side < m.spinRate * side)
    for (const result of [m, check]) assert.deepEqual([result.vx, result.vz, result.yaw], [vx, vz, yaw])
  }
})

test('letting go around the apex lands a half turn in both directions on piste and in powder', () => {
  for (const snow of [groomedSnow, deepSnow]) {
    for (const seconds of [0.38, 0.45, 0.5]) {
      const m = motion(0, 10)
      for (const side of [-1, 1]) {
        const result = jump(m, side, seconds, 0.75, snow, side)
        assert.equal(result.degrees, 180)
        assert.equal(result.grab, side)
        assert.equal(m.switch, side === -1)
        assert.deepEqual(rideOut(m, snow), [380])
        assert.equal(m.switch, side === -1)
        assert(Math.abs(m.skidAngle) < 0.001)
      }
    }
  }
})

test('holding through a small hop turns once and a full jump spins all the way around', () => {
  for (const side of [-1, 1]) {
    const m = motion(0, 12)
    assert.equal(jump(m, side, 1, 0.01).degrees, 180)
    assert.deepEqual(rideOut(m), [230])
    assert(m.switch)
    assert.equal(jump(m, side, 1).degrees, 360)
    assert.deepEqual(rideOut(m), [410])
    assert(m.switch)
  }
})

test('a near broadside landing can swap the leading boot without earning a 180', () => {
  for (const side of [-1, 1]) {
    const m = motion(0, 5)
    m.impact = 4
    m.spin = (side * (95 * Math.PI)) / 180
    assert.equal(landSpin({ ...m }), 0)
    const result = touchdown(m)
    assert(result.save && !result.caught && m.switch)
    assert.deepEqual(rideOut(m), [25])
    assert(m.speed > 2.5 && m.speed < 4.5)
    assert(m.switch && Math.abs(m.skidAngle) < 0.001)
  }
})

test('a last-instant grab misses the edge and a collision before settling voids a trick', () => {
  const m = motion(0, 12)
  launch(m, flat, 0.75)
  while (!fly(m, tick, 0, 0, flat, 0, m.flightTime > 0.84 ? 1 : 0)) {}
  assert.equal(touchdown(m).grab, 0)
  assert.deepEqual(rideOut(m), [50])
  assert.equal(jump(m, 1, 0.44).degrees, 180)
  for (let i = 0; i < 6; i++) assert.equal(settleLanding(m, tick), undefined)
  wipeout(m, { kind: 'tree', nx: 0, nz: -1 }, 12)
  assert.deepEqual(rideOut(m), [])
  assert.equal(m.spinRate, 0)
})

test('impact and remaining rotation distinguish a save from a caught edge', () => {
  const land = (impact, spinRate) => {
    const m = motion(0, 14)
    m.impact = impact
    m.spinRate = spinRate
    m.spin = 1.29
    touchdown(m)
    return m
  }
  assert(!land(2.5, 6).landing.caught)
  assert(!land(4.8, -6).landing.caught)
  const m = land(4.8, 6)
  assert(m.landing.caught && !m.landing.points)
  const fall = wipeout(m, { kind: 'edge' }, 14)
  assert(fall.vz > 0 && !m.landing && !m.grasp)
  while (fall.age < 3 && !fallStep(fall, tick)) {}
  assert(fall.age > 1.4 && fall.age < 2.1 && !fall.tilt)
  assert.deepEqual(rideOut(m), [])
})

test('the edge, shoulder, hip or knees support the rider through a fall and the full recovery', () => {
  const rider = person()
  for (const side of [-1, 1]) {
    const m = motion(0, 14)
    m.skidAngle = side * 1.4
    const fall = wipeout(m, { kind: 'edge' }, 14)
    while (!fallStep(fall, tick)) {
      assert(fall.age < 3)
      rider.root.position.set(0, 0, 0)
      rider.root.rotation.set(0, fall.boardYaw, 0)
      rider.pose(0, fall.age, 0, 0, 0, fall.tilt)
      const { edge, body, gap } = groundFall(rider, fall, () => 0)
      const clearance = Math.min(
        edge.y,
        rider.hips.getWorldPosition(V()).y - 0.193,
        ...rider.limbs.map(({ calf }) => calf.getWorldPosition(V()).y - 0.113),
        ...rider.limbs.map(({ upper }) => upper.getWorldPosition(V()).y - 0.186),
      )
      assert(clearance > -0.001 && clearance < 0.04, 'support gap ' + clearance)
      assert(gap >= 0 && gap < 0.17)
      if (fall.tilt === 1) assert(Math.hypot(body.x - edge.x, body.z - edge.z) > 0.4)
    }
  }
})

test('impact sets the depth and duration of knee flexion, including unscored natural air', () => {
  function bend(impact) {
    const m = motion(0, 11)
    m.impact = impact
    touchdown(m)
    let peak = 0
    for (let i = 0; i < 42; i++) {
      settleLanding(m, tick)
      flex(m, 0, tick * i, tick)
      peak = Math.max(peak, m.compression)
    }
    return [peak, m.compression]
  }
  const soft = bend(2)
  const hard = bend(4.8)
  assert(hard[0] > soft[0] + 0.35 && hard[1] > soft[1] + 0.2)
  const m = motion(0, 16)
  const H = (x, z) => -0.08 * z - 0.15 * Math.max(0, z)
  crest(m, H, [0, 0], 0, tick)
  assert(m.coastingAir)
  while (!fly(m, tick, 0, -0.23 * m.vz * tick, { dx: 0, dz: 0.23 }, 1, 1)) {}
  assert(!m.grab && !m.spin && m.impact > 2)
  touchdown(m)
  assert.deepEqual(rideOut(m), [])
})
