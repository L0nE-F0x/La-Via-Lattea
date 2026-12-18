import assert from 'node:assert/strict'
import test from 'node:test'
import { snowTracks } from '../src/tracks.js'
import { createRiderStats } from '../src/rider-stats.js'
import { createStatsObserver } from '../src/stats-observer.js'
import { motion, tick, rideStep } from '../src/motion.js'
import { groomedSnow, deepSnow } from '../src/snow-surface.js'
import { linkedTurns } from '../src/linked-turns.js'
import { turnSurvey } from './turn-survey.mjs'
import { popFromCrest } from '../src/riding.js'

const flat = { dx: 0, dz: 0 }
test('taps bite promptly, the opposite edge engages before 100ms and a brake check tightens the line', () => {
  for (const skis of [false, true]) {
    const r = turnSurvey(skis)
    assert(r.halfEdgeMs <= 50)
    assert(r.reverseToHalfMs < 100)
    assert(r.releaseToTenPercentMs < 130)
    assert(r.brakeTap.angle > r.carve.angle * 1.08)
    assert(r.brakeTap.speed < r.carve.speed && r.carve.speed < r.coast.speed)
  }
  assert(turnSurvey(true).carve.angle > turnSurvey(false).carve.angle * 1.12)
})

test('ski pole pushes get across flats, release cleanly and cannot overcome braking', () => {
  for (const snow of [groomedSnow, deepSnow]) {
    const rider = Object.assign(motion(0), { skis: true })
    for (let i = 0; i < 3 / tick; i++) rideStep(rider, tick, flat, 0, true, false, snow)
    const speed = rider.speed
    assert(speed > 2 && speed < 5)
    for (let i = 0; i < 0.5 / tick; i++) rideStep(rider, tick, flat, 0, false, false, snow)
    assert(rider.speed < speed)
    for (let i = 0; i < 2 / tick; i++) rideStep(rider, tick, flat, 1, true, true, snow)
    assert.equal(rider.speed, 0)
  }
})

test('alternating clean arcs pay once each, while key chatter, straight lines, braking and air do not', () => {
  for (const skis of [false, true]) {
    const m = Object.assign(motion(0, 17), { skis })
    const turns = linkedTurns()
    function ride(side, secs, brake = false, contact = true) {
      let points = 0
      for (let i = 0; i < Math.round(secs / tick); i++) {
        const before = m.yaw
        rideStep(m, tick, flat, side, false, brake, groomedSnow)
        points += turns.step(tick, m, before, contact)
      }
      return points
    }
    for (let i = 0; i < 24; i++) assert.equal(ride(i % 2 ? 1 : -1, 0.05), 0)
    assert.equal(turns.count, 0)
    assert.equal(ride(1, 0.65), 0)
    assert.equal(turns.count, 1)
    assert.equal(ride(-1, 0.65), 30)
    assert.equal(ride(-1, 0.4), 0)
    assert.equal(ride(1, 0.6, false, false), 0)
    assert.equal(ride(1, 0.6), 45)
    assert.equal(ride(1, 0.4, true), 0)
    assert.equal(turns.count, 0)
    ride(-1, 0.62)
    ride(0, 3)
    assert.equal(turns.count, 0)
  }
})

for (const small of [true, false]) {
  test(
    'two independent ski cuts keep a raised centre through a turn and clear on takeoff (' +
      (small ? 'compact' : 'full') +
      ')',
    () => {
      const t = snowTracks(small)
      t.move([0, 0], 8)
      const { width: n, data } = t.texture.image
      for (let i = -6; i <= 6; i++) t.carve([0, i * 0.18], 0, 0.04, 0.8, groomedSnow, true)
      const centre = (n * n + n) / 2
      const cross = data.subarray(centre - 14, centre + 14)
      const cuts = [...cross].filter((v, i) => v < 128 && cross[i - 1] >= 128)
      assert.equal(cuts.length, 2)
      assert(cross[14] >= 128 && cross[13] >= 128)
      assert(Math.min(...cross.slice(0, 14)) < Math.min(...cross.slice(14)))
      t.carve(null)
      t.carve([0, 3], 0, 0, 0, groomedSnow, true)
      const gap = centre + n * Math.round((2 * n) / t.width)
      assert(data.slice(gap - 14, gap + 14).every((v) => v === 128))
    },
  )
}

test('ski trick labels and turn points survive a simultaneous landing without counting extra tricks', () => {
  const stats = createRiderStats({})
  const observer = createStatsObserver({ stats })
  const base = { p: [0, 0], time: 0, mode: 'ride', speed: 12, score: 0, sport: 'Skis' }
  observer.observe(base)
  observer.observe({ ...base, time: 0.12, air: 0.45 })
  const landing = {
    ...base,
    time: 0.7,
    score: 80,
    turnPoints: 30,
    linkedTurns: 2,
    landing: { points: 50, settled: true },
  }
  observer.observe(landing)
  observer.observe({ ...landing, time: 0.8 })
  assert.equal(stats.getHistory()[0].label, 'Straight air')
  for (const b of [stats.getSessionStats(), stats.getLifetimeStats()]) {
    assert.equal(b.points, 80)
    assert.equal(b.tricksLanded, 1)
    assert.equal(b.turnPoints, 30)
    assert.equal(b.bestLinkedTurns, 2)
  }
  assert.equal(stats.recordTrick({ grab: 1, skis: true }).grab, 'Left grab')
  assert.equal(stats.recordTrick({ grab: -1, skis: true }).grab, 'Right grab')
  assert.equal(stats.recordTrick({ grab: 1 }).grab, 'Indy')
})

test('a quick brake check keeps a chain alive and a clean edge saves speed without adding energy', () => {
  for (const skis of [true, false]) {
    const m = Object.assign(motion(0, 21), { skis })
    const turns = linkedTurns()
    for (const direction of [1, -1]) {
      for (let i = 0; i < 58; i++) {
        const yaw = m.yaw
        rideStep(m, tick, flat, direction, false, i < 17, groomedSnow)
        turns.step(tick, m, yaw, true)
      }
    }
    assert.equal(turns.count, 2)
    const entry = m.groundSpeed
    const alone = { ...m }
    m.linked = 5
    for (let i = 0; i < 80; i++) {
      for (const rider of [alone, m]) rideStep(rider, tick, flat, 1, false, false, groomedSnow)
    }
    assert(m.groundSpeed > alone.groundSpeed && m.groundSpeed < entry)
  }
})

test('a natural lip accepts one late jump, preserves the existing clearance and expires after 100 ms', () => {
  const slope = { dx: 0, dz: 0.29 }
  const m = Object.assign(motion(0, 20), { coastingAir: true, lift: 0.145, vertical: -2, flightTime: 0.089 })
  for (const other of [{ flightTime: 0.108 }, { lift: 0.26 }, { lift: 0 }, { coastingAir: false }])
    assert.equal(popFromCrest({ ...m, ...other }, slope, groomedSnow), false)
  assert(popFromCrest(m, slope, groomedSnow))
  assert.equal(m.lift, 0.145)
  assert(m.vertical > 0 && m.vertical < 0.6)
  assert.equal(popFromCrest(m, slope, groomedSnow), false)
})
