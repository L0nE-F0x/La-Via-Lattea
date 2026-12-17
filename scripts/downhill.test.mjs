import { strict as assert } from 'node:assert'
import test from 'node:test'
import { boardProfiles } from '../src/board-profiles.js'
import { descend, measureSlope, runout } from './speed-survey.mjs'
import { contactSteps, slideBox, sweepContact } from '../src/contacts.js'
import { boardMix, resortMix } from '../src/soundscape.js'
import { crossingAhead, rideFeedback } from '../src/ride-feedback.js'
import { groomedSnow } from '../src/snow-surface.js'
import { boardLaunch, boardStep, settleLanding, touchdown } from '../src/riding.js'
import { fly, motion, tick } from '../src/motion.js'

test('a steep pitch accelerates through 54 km/h and keeps rewarding a tuck beyond 120', () => {
  const mild = measureSlope(10, true)
  const red = measureSlope(15, true)
  const steep = measureSlope(25, true)
  const upright = measureSlope(25, false)
  assert(steep.accelerationAt54 > 4 && steep.accelerationAt54 > 1.8 * red.accelerationAt54)
  assert(red.accelerationAt54 > mild.accelerationAt54)
  assert(steep.ten > 115 && steep.terminal > 150)
  assert(upright.terminal > 115 && steep.terminal > upright.terminal + 18)
  assert(measureSlope(40, true).terminal > steep.terminal + 8)
  assert(measureSlope(40, true).terminal < 200)
})

test('speed earned on the pitch lasts through a long flat, with no thrust or endless slide', () => {
  const upright = runout(72)
  const tucked = runout(72, true)
  assert(upright.metres > 320 && upright.at100 > 45 && upright.stopped)
  assert(tucked.metres > upright.metres + 90 && tucked.at100 > upright.at100 + 5 && tucked.stopped)
  assert(tucked.seconds < 90)
})

test('every hire board stops from 144 km/h on a black run and can carve away at speed', () => {
  for (const board of Object.keys(boardProfiles)) {
    const setup = { board }
    const stop = runout(144, false, true, 25, setup)
    assert(stop.stopped && stop.metres < 80 && stop.seconds < 5, board)
    const carve = Object.assign(motion(0, 40), { setup })
    const free = Object.assign(motion(0, 40), { setup })
    for (let i = 0; i < 1 / tick; i++) {
      boardStep(carve, tick, { dx: 0, dz: 0 }, 1, true, false)
      boardStep(free, tick, { dx: 0, dz: 0 }, 0, true, false)
    }
    assert(carve.yaw > 0.4 && carve.groundSpeed < free.groundSpeed - 2.5, board)
  }
})

test('tucked descents reach the end of five mapped runs with working brakes and runout', () => {
  for (const i of [25, 3, 57, 60, 388]) {
    const run = descend(i)
    assert(run.finish && run.outside < 0.5, JSON.stringify(run))
    assert(run.peak > 115 && run.end > 35, JSON.stringify(run))
    if (i === 25) assert(run.seconds < 35 && run.end > 75, JSON.stringify(run))
  }
})

test('thin barriers keep a fast board on the approach side, even on a diagonal', () => {
  for (const speed of [20, 38, 43, 49, 64]) {
    for (const yaw of [0, 0.21, -0.8, Math.PI, 4.7]) {
      const step = (speed * tick) / contactSteps(speed, tick)
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw)
      for (let gap = 0.001; gap <= step; gap += 0.007) {
        const before = -0.33 - 0.01 - gap
        const p = [sin * (before + step), cos * (before + step)]
        slideBox(p, [0, 0, 6, 0.02, yaw])
        assert(Math.abs(sin * p[0] + cos * p[1] + 0.34) < 1e-8)
      }
    }
  }
  const skier = { x: 0, z: 1.3, vx: 0, vz: -13, radius: 0.38, height: 1.6, time: 1 }
  const step = tick / contactSteps(48, tick)
  const hit = sweepContact([0, 0.2], [0, 0.4], [], [skier], 0, step, 1 + step)
  assert(hit && hit.body === skier)
  assert.equal(sweepContact([0, 0.2], [0, 0.4], [], [skier], 2, step, 1 + step), null)
})

test('a fast jump keeps tangent velocity, pays on snow contact only and leaves the board steerable', () => {
  for (const board of Object.keys(boardProfiles)) {
    const m = Object.assign(motion(0, 43), { setup: { board } })
    const flat = { dx: 0, dz: 0 }
    boardLaunch(m, flat, 0.75, groomedSnow)
    let frames = 0
    while (!fly(m, tick, 0, 0, flat, 0, 1)) {
      assert(++frames < 160)
      assert(m.lift > 0 && !m.landing)
    }
    assert(m.impact > 3 && m.impact < 6 && m.groundSpeed === 43)
    const landing = touchdown(m)
    assert(!landing.caught && !landing.settled && landing.points === 200)
    let paid = 0
    for (let i = 0; i < 30; i++) {
      boardStep(m, tick, flat, 1, false, false)
      paid += settleLanding(m, tick)?.points ?? 0
    }
    assert.equal(paid, 200)
    assert(m.yaw > 0.04)
  }
})

test('wind, edge and base sound have headroom above the old speed range', () => {
  const mix = (speed) => resortMix({ mode: 'ride', air: 0, altitude: 2345, speed })
  const edge = (speed) => boardMix(speed, 0.41, 0.15, groomedSnow)
  for (const key of ['wind', 'rush']) assert(mix(42)[key] > mix(28)[key] && mix(28)[key] > mix(20)[key])
  for (const key of ['snow', 'rate', 'cutoff', 'grain', 'frequency']) assert(edge(42)[key] > edge(28)[key])
})

test('lens and haptics build once, release with the turn and stay quiet on reduced motion', () => {
  for (const fps of [24, 60, 144]) {
    const view = rideFeedback()
    const m = motion(0, 40)
    m.tuck = 1
    let pulses = 0
    for (let i = 0; i < 2 * fps; i++) {
      if (i === fps) m.edge = 1
      view.update(1 / fps, i / fps, 40, m, 0, false)
      if (view.pulse) pulses++
      assert(view.lower < 0.36 && view.lens < 20)
    }
    assert.equal(pulses, 2)
    assert(view.lens > 17 && view.lower > 0.23)
    view.update(1 / fps, 2, 44, m, 0, true, 6)
    assert.equal(view.pulse + view.lens + view.lower, 0)
    view.update(1 / fps, 3, 44, m, 1, false)
    assert.equal(view.pulse, 0)
    view.update(1 / fps, 4, 44, m, 0, false, 6)
    assert(view.pulse >= 25 && view.pulse <= 33)
    view.update(1 / fps, 5, 44, null, 0, false)
    assert.equal(view.pulse + view.lens + view.lower, 0)
  }
})

test('the radar gives room to react to a crossing guest, with no warning for a safe pass', () => {
  const m = motion(0, 40)
  const guest = (x, z, speed = 0, yaw = 0) => ({
    d: Math.hypot(x, z),
    g: { kind: 'ski' },
    q: { x, z, speed, yaw },
  })
  const warning = crossingAhead([guest(-12, 60, 8, Math.PI / 2), guest(0, 75)], [0, 0], m)
  assert.equal(warning.kind, 'ski')
  assert(Math.abs(warning.seconds - 1.5) < 1e-6)
  assert(Math.abs(warning.side) < 0.01)
  assert.equal(crossingAhead([guest(-4, 32), guest(0, 92), guest(1, -1), guest(0, 9, 39)], [0, 0], m), null)
  m.lift = 2
  assert.equal(crossingAhead([guest(0, 2)], [0, 0], m), null)
})
