import test from 'node:test'
import assert from 'node:assert/strict'
import { chaseView, followSlope, slopeAhead } from '../src/chase.js'
import { clearRange } from '../src/contacts.js'

const scene = {
  p: [0, 0],
  angle: 0,
  desired: 4,
  shoulder: 0.56,
  height: () => 100,
  ground: 100,
  air: 0,
  slope: 0,
  pullback: 0,
  lookUp: 0,
  boxes: [],
  walls: [],
  trees: [],
  towers: [],
}
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' != ' + y)
const pitch = ({ eye, aim, range }) => Math.atan2(eye - aim, range)

test('the open view holds its shoulder, follows the grade and responds to look input in one frame', () => {
  const state = {}
  const h = (x, z) => 100 + 0.22 * x - 0.45 * z
  const slope = slopeAhead(h, scene.p, 0)
  near(slope, Math.atan(0.45))
  near(slopeAhead(h, scene.p, Math.PI / 2), Math.atan(-0.22))
  near(followSlope(undefined, slope, 0), slope)
  const shot = chaseView(state, 1 / 60, { ...scene, height: h, slope })
  near(shot.range, 4)
  near(shot.shift, 0.56)
  near(shot.widen, 0)
  near(shot.eye, 102.13 + Math.sin(slope) * 4 * 0.82)
  near(shot.aim, 101.36)
  const up = chaseView(state, 1 / 60, { ...scene, height: h, slope, lookUp: 0.24 })
  near(up.aim - shot.aim, 0.24 * 4)
})

test('the horizon eases over a crest at different frame rates', () => {
  for (const fps of [20, 30, 60, 120]) {
    let slope = 0.58
    for (let i = 0; i < 2 * fps; i++) {
      const next = followSlope(slope, -0.36, 1 / fps)
      assert(next <= slope && slope - next < 1.13 / fps)
      slope = next
    }
    assert(Math.abs(slope + 0.36) < 0.001)
  }
})

test('the boom sees over a bank between clear endpoints on the offset path', () => {
  const height = (x, z) => 100 + Math.max(0, 1.93 - 1.6 * Math.hypot(x + 0.28, z + 2))
  const shot = chaseView({}, 1 / 60, { ...scene, height })
  assert(shot.eye > 102.13)
  for (let i = 1; i <= 50; i++) {
    const t = i / 50
    const sight = 100.94 + (shot.eye - 100.94) * t
    assert(sight >= height(-t * shot.shift, -t * shot.range) + 0.19)
  }
})

test('the shoulder tucks in around a trunk and recovers without pumping between trees', () => {
  const state = {}
  const tree = { ...scene, trees: [[-0.18, -2, 0.85, 'tree', 9]] }
  const shot = chaseView(state, 1 / 60, scene)
  for (let i = 0; i < 5; i++) {
    const blocked = chaseView(state, 1 / 60, tree)
    assert(blocked.shift < shot.shift * 0.35)
    assert(blocked.range < 1.6)
  }
  const previous = state.range
  assert(chaseView(state, 1 / 60, scene).range <= previous + 0.001)
  for (let i = 0; i < 150; i++) {
    const before = state.range
    const after = chaseView(state, 1 / 60, scene)
    assert(after.range >= before && after.range - before < 0.15)
  }
  assert(state.range > 3.99)
  assert(state.shift > 0.55)
})

test('a fast orbit at the shop wall keeps a level heading and the boots in frame', () => {
  const step = 1 / 60
  for (const desired of [4.1, 6.23]) {
    const state = {}
    const walls = [[0, -0.59, 2.7, 0.52, 0]]
    let last = null
    let closest = Infinity
    for (let i = -58; i <= 58; i++) {
      const angle = i * 2.2 * step
      const shot = chaseView(state, step, { ...scene, desired, shoulder: 0, walk: true, angle, walls })
      closest = Math.min(closest, shot.range)
      assert(shot.range > 0)
      assert(
        shot.range <=
          clearRange(scene.p, angle, desired, walls, [], 0, 101, shot.eye, scene.height, false) + 1e-7,
      )
      const vertical = (y) => Math.atan2(shot.eye - 100 - y, shot.range) - pitch(shot)
      assert(vertical(0) < 0.39)
      assert(vertical(1.78) > -0.48)
      if (last) assert(Math.abs(pitch(shot) - pitch(last)) < 0.14)
      last = shot
    }
    near(closest, 0.14)
  }
})

test('round towers and lift bases stop the camera even at a short walking distance', () => {
  const tower = { ...scene, towers: [[0, -11.04, 10.39 + 0.42]], shoulder: 0, walk: true }
  near(chaseView({}, 1 / 60, tower).range, 0.46)
  const lift = { ...scene, boxes: [[0, -2, 1.24, 1.24, 0]], shoulder: 0, walk: true }
  near(chaseView({}, 1 / 60, lift).range, 1.19)
})

test('a fall clears low rocks at torso height and follows the rider back up', () => {
  const trees = [[0, -2, 0.85, 'rock', 0.94]]
  const state = {}
  const start = chaseView(state, 1 / 60, { ...scene, trees })
  near(start.range, 4)
  const down = chaseView(state, 1 / 60, { ...scene, trees, fall: { tilt: 1 }, pullback: 0.5 })
  assert(down.range < 1.5 && down.shift < 0.2)
  for (let i = 0; i < 200; i++) chaseView(state, 1 / 60, { ...scene, trees })
  assert(state.range > 3.99)
  const air = chaseView({}, 1 / 60, { ...scene, air: 1.8, trees: [[0, -2, 1.23, 'rock', 2.1]] })
  near(air.range, 4)
})

test('a moving carve ignores an obstacle on a projected stationary orbit', () => {
  const trees = [[-1.1, -2.6, 0.75, 'tree', 9]]
  const field = { ...scene, trees, shoulder: 0 }
  const still = { angle: -0.11, range: 4 }
  const moving = { ...still }
  assert(chaseView(still, 0.05, field).range < 4)
  near(chaseView(moving, 0.05, { ...field, speed: 6 }).range, 4)
})
