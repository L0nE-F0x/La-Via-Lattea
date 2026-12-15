import assert from 'node:assert/strict'
import test from 'node:test'
import { V } from '../src/geometry.js'
import { motion, crest, fly, launch, rideStep, tick } from '../src/motion.js'
import {
  boardRotation,
  carvePose,
  flex,
  pitchFlip,
  settleLanding,
  touchdown,
  wipeout,
} from '../src/riding.js'
import { person } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'

const flat = { dx: 0, dz: 0 }
const tau = 2 * Math.PI
function jump(charge = 0.75, held = 0) {
  const m = motion(0, 12)
  launch(m, flat, charge, undefined, held)
  return m
}
function land(m, delay = Infinity, dir = 1, steerUntil = 0, grab = 0) {
  for (let i = 0; i < 200; i++) {
    const flip = m.flightTime >= delay ? dir : 0
    if (fly(m, tick, 0, 0, flat, m.flightTime < steerUntil ? dir : 0, grab, flip)) return touchdown(m)
  }
  assert.fail('missed the snow')
}
function rideOut(m) {
  const points = []
  for (let i = 0; i < 120; i++) {
    rideStep(m, tick, flat, 0, false, false)
    const result = settleLanding(m, tick)
    if (result) points.push(result.points)
  }
  return points
}

test('a single tap commits one flip without changing takeoff, trajectory or impact', () => {
  for (const dir of [-1, 1]) {
    const rider = jump(),
      control = jump()
    let previous = 0
    for (let i = 0; i < 200; i++) {
      const tap = i === 10 ? dir : i === 45 ? -dir : 0
      const done = fly(rider, tick, 0, 0, flat, 0, 0, tap)
      assert.equal(fly(control, tick, 0, 0, flat), done)
      for (const key of ['lift', 'vx', 'vz', 'vertical', 'impact']) assert.equal(rider[key], control[key])
      const angle = dir * rider.flip
      assert(angle >= previous && angle - previous < 0.1)
      previous = angle
      if (done) break
    }
    assert.equal(previous, tau)
    assert.equal(touchdown(rider).flip, dir)
    assert.equal(rider.flip, 0)
    assert.equal(settleLanding(rider, 0.05), undefined)
    assert.deepEqual(rideOut(rider), [450])
  }
})

test('holding tuck or brake over takeoff is safe until a deliberate new input', () => {
  for (const dir of [-1, 1]) {
    const held = land(jump(0.75, dir), 0, dir)
    assert(!held.flip && !held.flipDenied && !held.caught)
    const stick = jump(0.75, dir)
    for (const y of [0.8, 0.4, 0.7, 0.28, 0.81, 0.1, 0.39]) {
      fly(stick, tick, 0, 0, flat, 0, 0, y * dir)
      assert.equal(stick.flip, 0)
    }
    fly(stick, tick, 0, 0, flat, 0, 0, 0.72 * dir)
    assert.equal(land(stick).flip, dir)
  }
})

test('short pops, late requests and passive lift off convex terrain cannot trigger a flip', () => {
  const short = land(jump(0.1), 0)
  const late = land(jump(), 0.6)
  assert.equal(short.flipDenied, 'charge')
  assert.equal(late.flipDenied, 'late')
  for (const result of [short, late]) assert(!result.caught && !result.flip && result.points === 50)
  const m = motion(0, 16)
  crest(m, (_, z) => -0.08 * z - 0.15 * Math.max(0, z), [0, 0], 0, tick)
  assert(m.coastingAir)
  while (!fly(m, tick, 0, -0.23 * m.vz * tick, { dx: 0, dz: 0.23 }, 0, 0, 1)) assert.equal(m.flip, 0)
  assert.equal(touchdown(m).points, 0)
})

test('180 and 360 combinations retain the correct leading foot, hand and score', () => {
  for (const dir of [-1, 1]) {
    for (const stance of [false, true]) {
      for (const degrees of [180, 360]) {
        const m = jump()
        m.switch = stance
        const landing = land(m, 0.1, dir, degrees === 180 ? 0.44 : 1, -dir)
        assert.equal(landing.degrees, degrees)
        assert.equal(landing.flip, dir)
        assert.equal(landing.grab, -dir)
        assert.equal(m.switch, degrees === 180 ? !stance : stance)
        assert.deepEqual(rideOut(m), [600 + degrees])
      }
    }
  }
})

test('a small shortfall can be saved, a bad landing or a collision cancels the trick', () => {
  const m = jump()
  const saved = land(m, 0.31)
  assert(saved.save && saved.flip === 1 && !saved.caught)
  assert.equal(carvePose(m).flip, saved.flipError)
  assert.deepEqual(rideOut(m), [225])
  const short = jump()
  const failed = land(short, 0.35, -1)
  assert(failed.caught && failed.missedFlip && !failed.points && !failed.flip)
  assert.equal(wipeout(short, { kind: 'edge' }, 8).flipError, failed.flipError)
  const interrupted = jump()
  for (let i = 0; i < 34; i++) fly(interrupted, tick, 0, 0, flat, 0, 0, 1)
  const fall = wipeout(interrupted, { kind: 'tree', nx: 0, nz: -1 }, 12)
  assert(fall.flipError > 1 && !interrupted.flip && !interrupted.flipDirection)
  const unsettled = jump()
  assert.equal(land(unsettled, 0.1).points, 450)
  wipeout(unsettled, { kind: 'tree', nx: 0, nz: -1 }, 12)
  for (const rider of [short, interrupted, unsettled]) assert.deepEqual(rideOut(rider), [])
})

test('a rising bank can interrupt a combined spin and flip without snapping the board upright', () => {
  const m = jump()
  const { root } = person()
  const bank = { dx: 0, dz: -0.8 }
  let done = false
  while (!done) {
    const slope = m.flightTime > 0.35 ? bank : flat
    done = fly(m, tick, 0, -m.vz * slope.dz * tick, slope, 1, 1, 1)
  }
  const spin = boardRotation(m)
  pitchFlip(root, m.flip, 0, spin)
  root.rotateY(spin)
  const before = root.localToWorld(V(0, 0, 0.85))
  assert(touchdown(m).missedFlip)
  const fall = wipeout(m, { kind: 'edge' }, 8)
  root.position.set(0, 0, 0)
  root.rotation.set(0, m.yaw + m.slip, 0)
  pitchFlip(root, fall.flipError, 0, boardRotation(m), fall.flipSkid)
  root.rotateY(boardRotation(m))
  assert(before.distanceTo(root.localToWorld(V(0, 0, 0.85))) < 1e-6)
})

test('forward pitch follows travel in both stances and keeps the boots in the bindings at inversion', () => {
  const rider = person()
  const { root, limbs, helmet } = rider
  const board = root.getObjectByName('Snowboard')
  for (const dir of [-1, 1]) {
    for (const stance of [false, true]) {
      const m = jump()
      m.switch = stance
      for (let i = 0; i < 90; i++) {
        fly(m, tick, 0, 0, flat, 1, dir, dir)
        flex(m, 0, m.flightTime, tick)
        const carve = carvePose(m)
        const spin = boardRotation(m)
        root.position.set(0, m.lift, 0)
        root.rotation.set(0, 0, 0)
        pitchFlip(root, carve.flip, carve.clearance, spin)
        root.rotateY(spin)
        rider.pose(
          0,
          1,
          1,
          m.grasp,
          0,
          m.compression,
          m.flightTime,
          false,
          {},
          false,
          0,
          0,
          false,
          0,
          0,
          Math.cos(spin),
          null,
          carve,
        )
        if (Math.abs(dir * m.flip - Math.PI / 2) < 0.05) assert(dir * root.position.z < -0.7)
        if (Math.abs(dir * m.flip - Math.PI) < 0.05) {
          assert(m.compression > 0.9)
          assert(board.getWorldPosition(V()).y > helmet.getWorldPosition(V()).y + 0.7)
        }
        for (const [i, { shoe }] of limbs.entries()) {
          const boot = board.worldToLocal(shoe.getWorldPosition(V()))
          assert(boot.distanceTo(bindingSide[i]) < 1e-6)
        }
      }
    }
  }
})
