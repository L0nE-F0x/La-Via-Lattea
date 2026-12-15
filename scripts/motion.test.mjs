import test from 'node:test'
import assert from 'node:assert/strict'
import { crest, deflect, fallLine, fly, launch, motion, rideStep, tick, walkStep } from '../src/motion.js'
import { clearRange } from '../src/contacts.js'
import { wrap } from '../src/routes.js'

const flat = fallLine(() => 0, [0, 0])
const hill = fallLine((x, z) => 2030 - 0.28 * x - 0.19 * z, [5, 0])
function advance(m, sec, slope, turn = 0, tuck = false, brake = false, powder = false) {
  for (let i = 0; i < Math.round(sec / tick); i++) rideStep(m, tick, slope, turn, tuck, brake, powder)
  return m
}

test('a board starts downhill from rest across 24 headings without throttle', () => {
  for (let i = 0; i < 24; i++) {
    const m = advance(motion((i * Math.PI) / 12), 2, hill)
    assert(m.speed > 5 && m.speed < 6)
    assert(Math.abs(wrap(m.yaw - hill.yaw)) < 1e-6)
  }
  assert.equal(advance(motion(1), 10, flat).speed, 0)
})
test('traverse holds angular momentum, slows uphill and rolls back, brake arrests a slide', () => {
  const m = motion(hill.yaw + Math.PI, 5)
  advance(m, 0.8, hill)
  assert(m.speed < 3 && m.speed > 1)
  advance(m, 2, hill)
  assert(m.speed > 3 && Math.abs(wrap(m.yaw - hill.yaw)) < 0.02)
  advance(m, 1, hill, 0, false, true)
  assert.equal(m.speed, 0)
  advance(m, 1, hill)
  assert(m.speed > 2.5)
  const across = motion(hill.yaw + Math.PI / 2, 13)
  advance(across, 2, hill)
  assert(Math.abs(wrap(across.yaw - hill.yaw)) > 1.35)
})
test('linked turns reverse smoothly, tighter at low speed, no automatic recenter', () => {
  const slow = advance(motion(0, 9), 0.5, flat, 1)
  const fast = advance(motion(0, 19), 0.5, flat, 1)
  assert(slow.yaw > fast.yaw && fast.yaw > 0.2)
  const first = slow.yaw
  advance(slow, 0.4, flat)
  const held = slow.yaw
  advance(slow, 1, flat)
  assert(held > first && Math.abs(slow.yaw - held) < 0.01)
  advance(slow, 0.7, flat, -1)
  assert(slow.yaw < first)
})
test('powder and tucking change resistance, skating cannot propel a rider indefinitely', () => {
  const m = advance(motion(0, 10), 4, flat)
  assert(m.speed > advance(motion(0, 10), 4, flat, 0, false, false, true).speed)
  assert(m.speed < advance(motion(0, 10), 4, flat, 0, true).speed)
  assert(advance(motion(0), 10, flat, 0, true).speed < 5.2)
})
test('surface-relative launch and world-space flight handle a changing landing slope', () => {
  function flight(grade, charge) {
    const m = motion(0, 10)
    launch(m, flat, charge)
    for (let i = 0; i < 360; i++) if (fly(m, tick, 0, grade * 10 * tick)) return i
    assert.fail('did not land')
  }
  assert(flight(-0.25, 0) > flight(0, 0))
  assert(flight(0, 0.75) > flight(0, 0))
  assert(flight(0.1, 0) < flight(0, 0))
})
test('camera relative walk, normalized diagonals and no wall friction', () => {
  const run = (x, z) => {
    const m = motion(0)
    for (let i = 0; i < 120; i++) walkStep(m, tick, Math.PI / 2, x, z, false, flat)
    return m
  }
  const forward = run(0, 1),
    diagonal = run(1, 1)
  assert(forward.vx > 2.5 && Math.abs(forward.vz) < 0.01)
  assert(Math.abs(diagonal.speed - forward.speed) < 0.01)
  const lateral = diagonal.vz
  assert(deflect(diagonal, -0.1, 0) > 1.5)
  assert.equal(diagonal.vz, lateral)
  assert.equal(diagonal.vx, 0)
})

test('a fast board carries over a convex lip without jumping early or popping on a steady grade', () => {
  const H = (x, z) => -0.08 * z - 0.15 * Math.max(0, z)
  const m = motion(0, 16)
  for (const z of [-1, 1, 10]) {
    crest(m, H, [0, z], H(0, z), tick)
    assert.equal(m.lift, 0)
  }
  crest(m, H, [0, 0], 0, tick)
  assert(m.coastingAir)
  assert(Math.abs(m.vertical + 1.28) < 1e-6)
  let frame = 0
  while (++frame < 120 && !fly(m, tick, H(0, (frame - 1) * 16 * tick), H(0, frame * 16 * tick))) {}
  assert(frame > 55 && frame < 62)
  const slow = motion(0, 5)
  crest(slow, H, [0, 0], 0, tick)
  assert.equal(slow.lift, 0)
})

test('camera boom shortens for a rotated building behind the player, never for a wall in front', () => {
  const box = [0, -3, 4, 1, Math.PI / 4]
  const near = clearRange([0, 0], 0, 6, [box])
  assert(near > 1.9 && near < 2.2)
  assert.equal(clearRange([0, 0], Math.PI, 6, [box]), 6)
  assert.equal(clearRange([8, 0], 0, 6, [box]), 6)
})
