import test from 'node:test'
import assert from 'node:assert/strict'
import { avoid } from '../src/contacts.js'
import { motion, tick } from '../src/motion.js'
import { boardRotation, checkSlide, fallStep, impactSpeed, slideToContact, wipeout } from '../src/riding.js'
import { deepSnow, groomedSnow } from '../src/snow-surface.js'
import { snowTracks } from '../src/tracks.js'
import { wrap } from '../src/routes.js'

const near = (x, y, tolerance = 1e-7) => assert(Math.abs(x - y) < tolerance, x + ' != ' + y)
const flat = { dx: 0, dz: 0 }
const hill = { dx: 0, dz: 0.3 }

function catchEdge(yaw = 0, speed = 16, reverse = false, side = 1) {
  const m = motion(yaw, speed)
  m.switch = reverse
  m.skidAngle = side * 1.47
  const f = wipeout(m, { kind: 'edge' }, speed)
  assert.equal(f.lead, reverse ? -1 : 1)
  assert.equal(f.side, side * f.lead)
  return f
}

function slide(f, slope, surface, brake, dt = tick) {
  let x = 0,
    z = 0,
    stopped = false
  const yaw = f.boardYaw
  while (!fallStep(f, dt, slope, surface, brake)) {
    assert(f.age < 5)
    assert(Number.isFinite(f.speed + f.boardYaw + f.tilt))
    if (stopped) assert.equal(f.speed, 0)
    if (f.age >= f.rise) {
      assert.equal(f.speed, 0)
      stopped = true
    }
    x += f.vx * dt
    z += f.vz * dt
    near(f.vy, -slope.dx * f.vx - slope.dz * f.vz)
  }
  assert(stopped && !f.speed && !f.tilt)
  return { x, z, turn: wrap(f.boardYaw - yaw), duration: f.age }
}

test('a caught edge runs out farther downhill on hardpack and bites sooner under braking', () => {
  const downhill = slide(catchEdge(), hill, groomedSnow, false)
  const level = slide(catchEdge(), flat, groomedSnow, false)
  const uphill = slide(catchEdge(Math.PI), hill, groomedSnow, false)
  const powder = slide(catchEdge(), hill, deepSnow, false)
  const braked = slide(catchEdge(), hill, groomedSnow, true)
  assert(downhill.z > level.z + 1 && level.z > -uphill.z && uphill.z < 0)
  assert(powder.z < downhill.z * 0.8 && braked.z < downhill.z * 0.85)
  assert(downhill.duration > powder.duration)
  const traverse = slide(catchEdge(Math.PI / 2), hill, groomedSnow, false)
  assert(traverse.x > 3 && traverse.z > 0.5)
  near(traverse.turn, -1.47, 0.01)
})

test('switch keeps the same slide path and the opposite foot leading as the board turns across the hillside', () => {
  for (const side of [-1, 1]) {
    for (const grade of [0.14, 0.48, 0.96]) {
      const slope = { dx: grade * 0.6, dz: grade * 0.8 }
      const regular = catchEdge(-0.42, 22, false, side)
      const reverse = catchEdge(-0.42, 22, true, side)
      const a = slide(regular, slope, groomedSnow, false)
      const b = slide(reverse, slope, groomedSnow, false)
      near(a.x, b.x)
      near(a.z, b.z)
      near(Math.cos(regular.boardYaw - reverse.boardYaw), -1)
      near(slope.dx * Math.sin(regular.boardYaw) + slope.dz * Math.cos(regular.boardYaw), 0, 0.009)
    }
  }
})

test('a scrape preserves the component along the obstacle and carries the airborne board angle through impact', () => {
  for (const kind of ['tree', 'rock', 'obstacle']) {
    const m = motion(Math.PI / 3, 18)
    m.spin = -3.1
    m.spinRate = -3
    m.slip = 0.16
    m.lift = 0.8
    m.vertical = -1
    const heading = m.yaw + m.slip + boardRotation(m)
    const hit = { kind, nx: 0, nz: -1 }
    const f = wipeout(m, hit, impactSpeed(m, hit))
    assert(f.vx > 8 && f.vz < 0 && m.switch)
    near(wrap(m.yaw + m.slip + boardRotation(m) - heading), 0)
    near(wrap(f.boardYaw - heading), 0)
    const dry = structuredClone(f)
    for (let i = 0; i < 22; i++) {
      fallStep(f, tick, hill, deepSnow)
      fallStep(dry, tick, hill, groomedSnow)
      assert(f.air > 0 && !f.contact)
      near(f.vx, dry.vx)
    }
    while (f.air && f.age < 1) fallStep(f, tick, hill, deepSnow)
    assert(!f.air)
    near(f.vy, -f.vz * hill.dz)
    assert(slide(f, hill, deepSnow, false).x > 1)
  }
})

test('a second strike removes only the inward velocity, even against a banked wall', () => {
  const f = catchEdge(0.5)
  const slope = { dx: -0.65, dz: 0.44 }
  fallStep(f, tick, slope)
  const speed = f.speed
  const along = f.vx - slope.dx * f.vy
  const p = [0, -0.36]
  const wall = [0, 0.15, 8, 0.3, 0]
  const q = slideToContact(f, p, slope, tick, [], [], 0)
  const moved = [...q]
  assert(avoid(q, [wall], [], []) > 0)
  checkSlide(f, q[0] - moved[0], q[1] - moved[1], slope)
  near(q[1], -0.33)
  assert(f.speed < speed && f.speed > 0)
  near(f.vz, 0)
  near(f.vx - slope.dx * f.vy, along)
  const skim = { ...f }
  checkSlide(f, 0, -1, slope)
  near(f.speed, skim.speed)
  for (const kind of ['tree', 'rock']) {
    const knocked = catchEdge()
    const obstacle = [[0, 0, 0.77, kind, 1]]
    const next = slideToContact(knocked, [0, -0.8], flat, tick, obstacle, [], 0)
    near(next[1], -0.77)
    near(knocked.speed, 0)
  }
})

test('a skier crossing a fallen player can tumble once without restarting recovery or moving the player', () => {
  const f = catchEdge()
  while (f.speed && f.age < 2) fallStep(f, tick, flat)
  const before = { ...f }
  let hits = 0
  const skier = {
    x: 0,
    z: -0.9,
    vx: 0,
    vz: 18,
    radius: 0.43,
    kind: 'ski',
    time: 1,
    hit() {
      this.down = true
      hits++
    },
  }
  for (let i = 0; i < 4; i++) {
    const p = slideToContact(f, [0, 0], flat, tick, [], [skier], 1 + tick * i)
    assert.deepEqual(p, [0, 0])
  }
  assert.equal(hits, 1)
  assert.deepEqual(f, before)
})

test('fall physics remains stable across frame rates and on a steep drop', () => {
  const slope = { dx: 0.17, dz: 0.82 }
  const reference = slide(catchEdge(0.37, 20), slope, deepSnow, false)
  for (const dt of [1 / 60, 1 / 90, 1 / 144]) {
    const other = slide(catchEdge(0.37, 20), slope, deepSnow, false, dt)
    near(other.x, reference.x, 0.15)
    near(other.z, reference.z, 0.15)
    near(other.duration, reference.duration, 0.04)
  }
})

for (const small of [false, true]) {
  test(
    (small ? 'touch' : 'desktop') + ' leaves a body track and a separate lip without drawing through a reset',
    () => {
      const marks = snowTracks(small)
      const { data, width: n } = marks.texture.image
      const center = (n * n + n) / 2
      const scale = n / marks.width
      const f = catchEdge()
      f.tilt = 1
      f.air = 0.8
      marks.move([0, 0], 9)
      marks.tumble([0, -5], f, groomedSnow)
      marks.tumble([0, -3], f, groomedSnow)
      assert(data.every((x) => x === 128))
      f.air = 0
      for (let i = 0; i < 14; i++) marks.tumble([0, i * 0.2], f, groomedSnow)
      const index = center + n * Math.round(scale)
      const row = data.slice(index - 20, index + 20)
      assert(row.filter((v) => v < 128).length > scale)
      assert(Math.max(...row) > 140 && Math.min(...row) < 86)
      const before = data.slice()
      marks.tumble([0, 2.6], null, groomedSnow)
      marks.tumble([0, -2], catchEdge(), deepSnow)
      assert(data.every((v, i) => v === before[i]))
      marks.move([0, 0], 22)
      assert(data.every((v) => v === 128))
    },
  )
}

test('scrubbing across the mountain preserves marks and the live grooming clock', () => {
  const marks = snowTracks(true)
  const bytes = marks.texture.image.data
  marks.move([0, 0], 21)
  marks.footfall([0, 0], 0.1, -1)
  const live = bytes.slice()
  assert(live.some(b => b !== 128))
  marks.move([80, 20])
  marks.move([0, 0])
  assert.deepEqual(bytes, live)
  marks.move([0, 0], 22)
  assert(bytes.every(b => b === 128))
})
