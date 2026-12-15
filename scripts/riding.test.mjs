import test from 'node:test'
import assert from 'node:assert/strict'
import { motion, rideStep, tick } from '../src/motion.js'
import { boardRotation, landSpin, wipeout, fallStep, impactSpeed } from '../src/riding.js'
import { wrap } from '../src/routes.js'
import { V } from '../src/geometry.js'
import { person } from '../src/people.js'

test('landing keeps the exact board angle, then settles onto the leading foot in either direction', () => {
  for (const direction of [-1, 1]) {
    const m = motion(0.1, 10)
    for (const [turns, reversed] of [
      [1, true],
      [2, true],
      [0, true],
      [1, false],
      [2, false],
      [3, true],
      [-1, false],
    ]) {
      m.spin = direction * (turns * Math.PI + 0.19)
      const before = boardRotation(m)
      assert.equal(landSpin(m), Math.abs(turns) * 180)
      assert.equal(m.switch, reversed)
      assert(Math.abs(wrap(boardRotation(m) - before)) < 1e-10)
      assert.equal(m.spin, 0)
      for (let i = 0; i < 120; i++) rideStep(m, tick, { dx: 0, dz: 0.23 }, 0, false, false)
      assert(Math.abs(m.skidAngle) < 0.001)
      assert(Math.abs(boardRotation(m) - (reversed ? Math.PI : 0)) < 0.001)
      assert(m.vz > 0)
    }
  }
})
test('the rider looks over the new leading shoulder and the board stays tangent on a banked slope', () => {
  const a = person('board')
  const normal = V(0, 1, 0).applyEuler(a.root.rotation.set(0.35, 0.8, -0.19, 'YXZ'))
  for (const angle of [0, Math.PI]) {
    a.root.rotation.set(0.35, 0.8, -0.19, 'YXZ')
    const fwd = V(0, 0, 1).applyQuaternion(a.root.quaternion)
    a.root.rotateY(angle)
    a.pose(0, 0, 0.5, 0, 0, 0, 0, false, {}, false, 0, 0, false, 0, 0, Math.cos(angle))
    const [first, second] = a.limbs.map(({ shoe }) => shoe.getWorldPosition(V()))
    const ahead = first.clone().sub(second)
    assert(Math.abs(ahead.dot(normal)) < 0.001)
    assert(ahead.dot(fwd) * Math.cos(angle) > 0.55)
    assert(a.helmet.getWorldDirection(V()).dot(fwd) > 0.88)
  }
})
test('relative speed along the contact normal sets the impact, with no penalty for parallel traffic', () => {
  const m = motion(0, 18)
  const hit = { nx: 0, nz: -1, body: { vx: 0, vz: 18 } }
  assert.equal(impactSpeed(m, hit), 0)
  hit.body.vz = 16
  assert.equal(impactSpeed(m, hit), 2)
  hit.body.vz = -10
  assert.equal(impactSpeed(m, hit), 28)
  assert.equal(impactSpeed(m, { nx: -1, nz: 0 }), 0)
})
test('a hard collision interrupts an airborne trick, sheds momentum, and recovers once', () => {
  for (const speed of [6, 22]) {
    const m = motion(0, speed)
    m.lift = 0.54
    m.spin = -2.9
    m.vertical = -4
    m.edge = 0.65
    const hit = { kind: 'tree', nx: 0, nz: -1 }
    const fall = wipeout(m, hit, impactSpeed(m, hit))
    assert.equal(fall.kind, 'tree')
    assert.equal(m.speed + m.edge + m.lift + Math.abs(m.vertical) + Math.abs(m.spin), 0)
    assert(fall.vz < 0)
    let peak = 0,
      elapsed = 0,
      travel = 0
    while (elapsed < 4) {
      elapsed += tick
      travel += fall.vz * tick
      if (fallStep(fall, tick)) break
      peak = Math.max(peak, fall.tilt)
    }
    assert(elapsed > 2 && elapsed < 3.1)
    assert.equal(peak, 1)
    assert.equal(fall.tilt, 0)
    assert(travel < -0.43 && travel > -1.2)
    assert(m.switch)
  }
})
