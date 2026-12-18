import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import { bindingFlex, boardProfiles, boardResponse, bootFlex, standard } from '../src/board-profiles.js'
import { clamp } from '../src/geometry.js'
import { fallLine, fly, launch, motion, rideStep, tick } from '../src/motion.js'
import { boardLaunch, boardStep, settleLanding, touchdown } from '../src/riding.js'
import { at, bearing, nearest, prepare, wrap } from '../src/routes.js'
import { createSnowSurface, deepSnow, groomedSnow } from '../src/snow-surface.js'

const boards = Object.keys(boardProfiles)
const flexes = ['soft', 'medium', 'stiff']
const flat = { dx: 0, dz: 0 }
const hill = { dx: 0, dz: 0.3 }
const setups = boards.flatMap((board) =>
  Object.keys(bootFlex).flatMap((boots) =>
    Object.keys(bindingFlex).map((bindings) => ({ board, boots, bindings })),
  ),
)
const rider = (speed, board, flex = 'medium') =>
  Object.assign(motion(0, speed), { setup: { board, boots: flex, bindings: flex } })
const label = (setup) => Object.values(setup).join('/')

function turn(m, snow, seconds = 0.5) {
  for (let i = 0; i < Math.round(seconds / tick); i++) boardStep(m, tick, hill, 1, false, false, snow)
  return m
}

function stop(m, snow, slope = hill) {
  let metres = 0
  for (let i = 0; i < 8 / tick && m.speed; i++) {
    boardStep(m, tick, slope, 0, false, true, snow)
    metres += m.groundSpeed * tick
  }
  assert.equal(m.speed, 0, label(m.setup) + ' came to rest')
  return metres
}

const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
const snow = createSnowSurface(atlas.runs)

// Follow a real piste with the same rider for every board. `lane` moves the
// line sideways, which takes it off the groomed width and into deep snow.
function ridePiste(name, setup, step, { from = 190, seconds = 12, lane = 0 } = {}) {
  const run = prepare(atlas.runs.find((r) => r.name === name))
  const path = (s) => {
    const side = bearing(at(run, s - 4), at(run, s + 4)) + Math.PI / 2
    const [x, z] = at(run, s)
    return [x + lane * Math.sin(side), z + lane * Math.cos(side)]
  }
  let p = path(from),
    off = 0,
    powder = 0
  const m = motion(bearing(p, path(from + 8)), 6)
  if (setup) m.setup = setup
  const trace = []
  for (let i = 0; i < seconds / tick; i++) {
    const s = nearest(run, p).s
    const steer = clamp(2 * wrap(bearing(p, path(s + 14)) - m.yaw), -1, 1)
    const surface = snow.sample(p, 9)
    step(m, tick, fallLine(height, p), steer, false, m.groundSpeed > 15, surface)
    p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
    const q = path(nearest(run, p).s)
    off = Math.max(off, Math.hypot(p[0] - q[0], p[1] - q[1]))
    powder += surface.powder * tick
    trace.push(p[0], p[1], m.yaw, m.groundSpeed, m.cant, m.slip, m.edge)
  }
  return { m, trace, off, powder: powder / seconds, metres: nearest(run, p).s - from }
}

test('riding without a setup, or on the neutral one, matches the original board exactly', () => {
  const neutral = { board: 'allmountain', boots: 'medium', bindings: 'medium' }
  for (const setup of [undefined, {}, { board: 'toString', boots: 'constructor' }, neutral]) {
    assert.equal(boardResponse(setup), standard)
    for (const lane of [0, 60]) {
      const now = ridePiste('1', setup, boardStep, { lane })
      const before = ridePiste('1', undefined, rideStep, { lane })
      assert.deepEqual(now.trace, before.trace)
    }
    for (const surface of [undefined, true, groomedSnow, deepSnow]) {
      const a = motion(0.4, 11),
        b = motion(0.4, 11)
      if (setup) a.setup = setup
      for (let i = 0; i < 300; i++) {
        const input = [hill, Math.sin(i / 30), i > 90, i > 210, surface, i > 60 && i < 110 ? 0.4 : 0]
        boardStep(a, tick, ...input)
        rideStep(b, tick, ...input)
      }
      boardLaunch(a, hill, 0.6, surface, 1)
      launch(b, hill, 0.6, surface, 1)
      delete a.setup
      assert.deepEqual(a, b)
    }
  }
})

test('six boards each ride differently on a firm piste and in deep snow', () => {
  assert.deepEqual(boards, ['beginner', 'allmountain', 'freestyle', 'freeride', 'carving', 'powder'])
  for (const surface of [groomedSnow, deepSnow]) {
    const seen = boards.map((board) => {
      const m = turn(rider(14, board), surface, 1)
      return [m.yaw, m.groundSpeed, m.slip].map((v) => v.toFixed(3)).join()
    })
    assert.equal(new Set(seen).size, boards.length)
  }
})

test('ski rentals keep their own sidecut, flotation, pop and stopping power', () => {
  const ski = (model) => Object.assign(rider(14, model), { skis: true })
  const carve = turn(ski('carving'), groomedSnow)
  const powder = turn(ski('powder'), groomedSnow)
  assert(carve.yaw > powder.yaw)
  assert(carve.slip < powder.slip)
  assert(carve.yaw > turn(rider(14, 'carving'), groomedSnow).yaw)
  const glide = (model) => {
    const m = ski(model)
    for (let i = 0; i < 6 / tick; i++) boardStep(m, tick, hill, 0, true, false, deepSnow)
    return m.groundSpeed
  }
  assert(glide('powder') > glide('carving'))
  const jump = (model) => {
    const m = ski(model)
    boardLaunch(m, flat, 0.75, groomedSnow)
    return m.vertical
  }
  assert(jump('freestyle') > jump('allmountain'))
  for (const setup of setups) {
    const [free, check, full] = [0, 0.48, 1].map((brake) => {
      const m = Object.assign(ski(setup.board), { setup })
      for (let i = 0; i < 0.25 / tick; i++) boardStep(m, tick, hill, -0.4, false, brake, groomedSnow)
      return m
    })
    assert(free.speed > check.speed && check.speed > full.speed, label(setup))
    assert(stop(check, groomedSnow) < 45)
  }
})

test('the carving board holds the tightest line on groomed snow and drifts the least', () => {
  const ride = Object.fromEntries(boards.map((b) => [b, turn(rider(14, b), groomedSnow)]))
  for (const b of boards.filter((b) => b !== 'carving')) {
    assert(ride.carving.yaw > ride[b].yaw * 1.04, b)
    assert(ride.carving.slip < ride[b].slip * 0.85, b)
  }
  assert(ride.beginner.slip > ride.allmountain.slip * 1.1)
  assert(ride.beginner.yaw < ride.allmountain.yaw)
})

test('the powder board leads in deep snow and gives that up on the piste', () => {
  const cruise = (b, surface) => {
    const m = rider(10, b)
    for (let i = 0; i < 40 / tick; i++) boardStep(m, tick, hill, 0, false, false, surface)
    return m.groundSpeed
  }
  for (const b of boards.filter((b) => b !== 'powder')) {
    assert(turn(rider(14, 'powder'), deepSnow).yaw > turn(rider(14, b), deepSnow).yaw, b)
    assert(cruise('powder', deepSnow) > cruise(b, deepSnow), b)
  }
  assert(turn(rider(14, 'powder'), groomedSnow).yaw < turn(rider(14, 'allmountain'), groomedSnow).yaw)
  assert(cruise('carving', deepSnow) < cruise('allmountain', deepSnow))
  assert(cruise('freeride', deepSnow) > cruise('allmountain', deepSnow))
})

test('the freestyle board reaches its edge first and jumps highest', () => {
  const edge = (b) => turn(rider(9, b), groomedSnow, 0.1).edge
  const jump = (b, surface) => {
    const m = rider(10, b)
    boardLaunch(m, flat, 0.75, surface)
    return m.vertical ** 2 / 19.62
  }
  for (const b of boards.filter((b) => b !== 'freestyle')) {
    assert(edge('freestyle') > edge(b), b)
    for (const surface of [groomedSnow, deepSnow]) {
      assert(jump('freestyle', surface) > jump(b, surface), b)
      assert(jump('freestyle', surface) < jump('allmountain', surface) * 1.35)
    }
  }
})

test('stiff boots and bindings sharpen every board while soft ones forgive', () => {
  for (const board of boards) {
    const [soft, medium, stiff] = flexes.map((flex) => turn(rider(14, board, flex), groomedSnow))
    assert(soft.yaw < medium.yaw && medium.yaw < stiff.yaw, board)
    assert(soft.slip > medium.slip && medium.slip > stiff.slip, board)
  }
})

test('left and right turns mirror for every board', () => {
  for (const setup of setups) {
    const [a, b] = [1, -1].map((side) => {
      const m = Object.assign(motion(0, 12), { setup })
      for (let i = 0; i < 90; i++) boardStep(m, tick, hill, side, false, false, groomedSnow)
      return m
    })
    for (const k of ['yaw', 'slip', 'edge', 'cant', 'vx']) assert(Math.abs(a[k] + b[k]) < 1e-9, k)
  }
})

test('every combination stops close to the original distance, on a steep slope too', () => {
  for (const surface of [groomedSnow, deepSnow])
    for (const slope of [hill, { dx: 0.1, dz: 0.55 }]) {
      const usual = stop(rider(15, 'allmountain'), surface, slope)
      for (const setup of setups) {
        const metres = stop(Object.assign(motion(0, 15), { setup }), surface, slope)
        assert(Math.abs(metres / usual - 1) < 0.2, `${label(setup)} ${metres} against ${usual}`)
      }
    }
})

test('no board gains energy on the flat, coasting, carving or braking', () => {
  for (const setup of setups)
    for (const surface of [groomedSnow, deepSnow])
      for (const [steer, brake] of [
        [0, false],
        [1, false],
        [-1, true],
      ]) {
        const m = Object.assign(motion(0, 14), { setup })
        for (let i = 0; i < 20 / tick; i++) {
          const before = m.groundSpeed
          boardStep(m, tick, flat, steer, false, brake, surface)
          assert(m.groundSpeed <= before + 1e-12, label(setup))
          assert(Math.abs(m.cant) <= 0.83 && Math.abs(m.edge) <= 1)
          assert(Math.abs(m.speed - Math.hypot(m.vx, m.vz)) < 1e-9)
        }
      }
})

test('the same landing pays the same points on every board', () => {
  for (const surface of [groomedSnow, deepSnow])
    for (const spin of [0, 0.4, Math.PI - 0.5, Math.PI, 2 * Math.PI + 0.5]) {
      const pay = (setup) => {
        const m = Object.assign(motion(0, 12), {
          setup,
          spin,
          spinRate: 1.2,
          impact: 3,
          grab: 1,
          grabTime: 0.3,
        })
        touchdown(m)
        let points = 0
        for (let i = 0; i < 1 / tick; i++) {
          boardStep(m, tick, hill, 0, false, false, surface)
          points += settleLanding(m, tick)?.points ?? 0
        }
        return points
      }
      const usual = pay()
      assert(usual > 0)
      for (const setup of setups) assert.equal(pay(setup), usual, label(setup))
    }
})

test('a jump scales with the board without turning the rider in the air', () => {
  for (const setup of setups) {
    const m = Object.assign(motion(0, 12), { setup })
    boardLaunch(m, hill, 0.75, groomedSnow)
    assert(Math.abs(m.yaw) < 1e-12 && m.vertical > -hill.dz * 12)
    let ticks = 0
    while (!fly(m, tick, 0, -m.vz * hill.dz * tick, hill)) assert(++ticks < 300)
    assert(ticks > 60 && ticks < 180, label(setup))
  }
})

test('each combination rides a real Sestriere piste and its deep verge under control', () => {
  for (const setup of setups) {
    const piste = ridePiste('1', setup, boardStep, { seconds: 14 })
    assert(piste.powder < 0.05, 'stays on the groomed piste')
    assert(piste.off < 6, `${label(setup)} strayed ${piste.off} m`)
    const verge = ridePiste('1', setup, boardStep, { seconds: 14, lane: 60 })
    assert(verge.powder > 0.9, 'rides in powder')
    for (const { m, trace, metres } of [piste, verge]) {
      assert(trace.every(Number.isFinite) && metres > 40, label(setup) + metres)
      assert(m.groundSpeed < 17)
    }
  }
  // Equal input and equal terrain. Only the board differs.
  const far = (board, lane) =>
    ridePiste('1', { board, boots: 'medium', bindings: 'medium' }, boardStep, { seconds: 14, lane }).metres
  assert(far('powder', 60) > far('allmountain', 60))
  assert(far('carving', 60) < far('allmountain', 60))
})
