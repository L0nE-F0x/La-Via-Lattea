import test from 'node:test'
import assert from 'node:assert/strict'
import {
  crest,
  deflect,
  fallLine,
  fly,
  launch,
  motion,
  rideStep,
  skateStep,
  tick,
  walkStep,
} from '../src/motion.js'
import { bindingChange } from '../src/bindings.js'
import { clearRange } from '../src/contacts.js'
import { wrap } from '../src/routes.js'
import { deepSnow, groomedSnow } from '../src/snow-surface.js'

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
test('powder and tucking change resistance, two fastened boots cannot push off on the flat', () => {
  const m = advance(motion(0, 10), 4, flat)
  assert(m.speed > advance(motion(0, 10), 4, flat, 0, false, false, true).speed)
  assert(m.speed < advance(motion(0, 10), 4, flat, 0, true).speed)
  assert.equal(advance(motion(0), 10, flat, 0, true).speed, 0)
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
  const moving = motion(0, 16)
  rideStep(moving, tick, fallLine(H, [0, 0]), 0, false, false, groomedSnow)
  const speed = moving.groundSpeed
  crest(moving, H, [0, 0], 0, tick)
  assert(moving.coastingAir)
  assert(Math.abs(Math.hypot(moving.vx, moving.vz, moving.vertical) - speed) < 1e-8)
})

test('camera boom shortens for a rotated building behind the player, never for a wall in front', () => {
  const box = [0, -3, 4, 1, Math.PI / 4]
  const near = clearRange([0, 0], 0, 6, [box])
  assert(near > 1.9 && near < 2.2)
  assert.equal(clearRange([0, 0], Math.PI, 6, [box]), 6)
  assert.equal(clearRange([8, 0], 0, 6, [box]), 6)
})

test('changes in grade conserve tangent speed, then gravity and drag act along the new pitch', () => {
  const rider = motion(0, 15)
  const steep = fallLine((x, z) => -0.53 * z, [0, 0])
  const easy = fallLine((x, z) => -0.055 * z, [0, 0])
  rideStep(rider, tick, flat, 0, false, false)
  const before = rider.groundSpeed
  rideStep(rider, 1e-8, steep, 0, false, false)
  assert(Math.abs(rider.groundSpeed - before) < 1e-6)
  assert(rider.speed < rider.groundSpeed)
  advance(rider, 3, steep)
  const fast = rider.groundSpeed
  assert(fast > before + 5)
  rideStep(rider, 1e-8, easy, 0, false, false)
  assert(Math.abs(rider.groundSpeed - fast) < 1e-6)
  advance(rider, 3, easy)
  assert(rider.groundSpeed < fast - 3)
  assert.equal(rider.speed, Math.hypot(rider.vx, rider.vz))
})

test('unpowered turns dissipate energy and drag sets a terminal speed without a hard cutoff', () => {
  const rider = motion(0, 41)
  for (let i = 0; i < 1200; i++) {
    const previous = rider.groundSpeed
    rideStep(rider, tick, flat, Math.sin(i * 0.023), false, false, groomedSnow)
    assert(rider.groundSpeed <= previous)
    if (i === 0) assert(rider.groundSpeed > 40)
  }
  const settled = advance(motion(hill.yaw), 40, hill)
  const speed = settled.groundSpeed
  advance(settled, 5, hill)
  assert(Math.abs(settled.groundSpeed - speed) < 0.01)
  advance(settled, 5, hill, 0, true)
  assert(settled.groundSpeed > speed + 2)
  assert.equal(settled.push, 0)
  assert(settled.tuck > 0.98)
})

test('skating alternates a planted push and a glide with no thrust during recovery', () => {
  const rider = motion(0)
  const pushes = []
  let steps = 0
  for (let i = 0; i < 720; i++) {
    const speed = rider.speed
    if (skateStep(rider, tick, flat, 0, true, false)) steps++
    if (rider.stroke < 0.22 || rider.stroke > 0.56) {
      assert.equal(rider.push, 0)
      assert(rider.speed <= speed)
    }
    pushes.push(rider.push)
  }
  assert(steps >= 8 && steps <= 10)
  assert(rider.speed > 3 && rider.speed < 4.7)
  assert(Math.max(...pushes) > 0.85)
  assert(Math.min(...pushes) < 0.001)
  assert.equal(rider.tuck, 0)
  for (let i = 0; i < 3 / tick; i++) skateStep(rider, tick, flat, 0, false, false)
  assert.equal(rider.stroke, 0)
  assert.equal(rider.push, 0)
  assert.equal(rider.speed, 0)
  assert(rider.plant > 0.99)
})

test('the loose boot holds the slope, pivots without drifting, and brakes a downhill skate', () => {
  for (const surface of [groomedSnow, deepSnow]) {
    const rider = motion(hill.yaw - Math.PI / 2)
    for (let i = 0; i < 115; i++) skateStep(rider, tick, hill, 1, false, false, surface)
    assert.equal(rider.speed, 0)
    assert(Math.abs(wrap(rider.yaw - hill.yaw)) < 0.16)
    for (let i = 0; i < 6 / tick; i++) skateStep(rider, tick, hill, 0, true, false, surface)
    assert(rider.groundSpeed > 3.5 && rider.groundSpeed < 5)
    for (let i = 0; i < 1 / tick; i++) skateStep(rider, tick, hill, 0, true, true, surface)
    assert.equal(rider.speed, 0)
    assert.equal(rider.stroke, 0)
  }
})

test('buckles wait for a full stop and click once each in the order of the glove', () => {
  for (const [from, to] of [
    ['skate', 'ride'],
    ['ride', 'skate'],
    ['ride', 'walk'],
    ['skate', 'walk'],
  ]) {
    const change = bindingChange(from, to)
    const clicks = []
    const click = (toe) => clicks.push(toe)
    const before = change.pose()
    for (let i = 0; i < 2 / tick; i++) assert.equal(change.step(tick, 0.1, click), false)
    assert.deepEqual(change.pose(), before)
    assert.equal(change.started, false)
    assert.deepEqual(clicks, [])
    for (let i = 0; i < 2 / tick; i++) change.step(tick, 0, click)
    assert(change.started && change.step(tick, 0, click))
    const release = from === 'ride' && to === 'walk' ? [true, false, true, false] : [true, false]
    assert.deepEqual(clicks, to === 'ride' ? [false, true] : release)
    assert.equal(change.pose().loose, to === 'ride' ? 0 : 1)
  }
})

test('a broadside stop digs into steep hardpack and powder, holds and releases downhill', () => {
  const slope = fallLine((x, z) => -0.75 * z, [0, 0])
  for (const surface of [groomedSnow, deepSnow]) {
    const rider = motion(0, 17)
    advance(rider, 0.25, slope, 0, false, true, surface)
    assert(rider.speed < 17)
    assert(rider.speed > 9)
    assert(Math.abs(rider.slip) > 0.88)
    advance(rider, 6, slope, 0, false, true, surface)
    assert.equal(rider.speed, 0)
    advance(rider, 0.3, slope, 0, false, false, surface)
    assert(rider.vz > 1)
  }
})

test('a landing removes the velocity into the snow and preserves both tangents', () => {
  const ride = motion(0.23, 12)
  launch(ride, flat, 0.6)
  const initial = [ride.vx, ride.vertical, ride.vz],
    lift = ride.lift
  const dx = 0.17,
    dz = 0.28,
    norm = Math.hypot(dx, 1, dz)
  const drop = dx * ride.vx + dz * ride.vz
  const rate = ride.vertical + drop
  const time = (rate + Math.sqrt(rate ** 2 + 2 * 9.81 * lift)) / 9.81
  let landed = false
  for (let i = 0; i < 300 && !landed; i++) landed = fly(ride, tick, 0, -drop * tick, { dx, dz })
  assert(landed)
  const vertical = initial[1] - 9.81 * time
  const impact = -(vertical + drop) / norm
  assert(Math.abs(ride.impact - impact) < 1e-8)
  assert(Math.abs(ride.vx - initial[0] - (dx * impact) / norm) < 1e-8)
  assert(Math.abs(ride.vz - initial[2] - (dz * impact) / norm) < 1e-8)
  const energy = initial[0] ** 2 + initial[2] ** 2 + vertical ** 2
  assert(Math.abs(ride.groundSpeed ** 2 + ride.impact ** 2 - energy) < 1e-7)
  const powder = motion(0, 10),
    hard = motion(0, 10)
  launch(powder, flat, 0.75, deepSnow)
  launch(hard, flat, 0.75, groomedSnow)
  assert(powder.vertical < hard.vertical)
})
