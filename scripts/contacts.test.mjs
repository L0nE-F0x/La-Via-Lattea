import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { avoid, clearRange, sweepContact } from '../src/contacts.js'
import { liftLines } from '../src/lift-lines.js'
import { deflect, motion, tick } from '../src/motion.js'
import { height } from './height.mjs'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b)
const tree = [0, 0, 1]
const walk = { x: 2, z: 0, radius: 0.38, kind: 'walk' }

test('swept contacts find the first obstacle even when both endpoints are clear', () => {
  const from = [-50, 0],
    to = [50, 0]
  const hit = sweepContact(from, to, [[8, 0, 0.6], tree], [walk])
  assert.equal(hit.kind, 'tree')
  near(hit.t, 0.49)
  near(hit.x, -1)
  near(hit.z, 0)
  near(hit.nx, -1)
  near(hit.nz, 0)
  const reverse = sweepContact(to, from, [tree], [walk])
  assert.equal(reverse.kind, 'guest')
  assert.equal(reverse.body, walk)
  near(reverse.x, 2.8)
  near(reverse.nx, 1)
  near(sweepContact(from, [-1, 0], [tree], []).t, 1)
})

test('glancing hits preserve the tangent and allow separation from an overlap', () => {
  const hit = sweepContact([-2, 0.8], [2, 0.8], [tree], [])
  near(hit.x, -0.6)
  near(hit.z, 0.8)
  near(hit.nx, -0.6)
  near(hit.nz, 0.8)
  const m = motion(Math.PI / 2, 10)
  near(deflect(m, hit.nx, hit.nz), 6)
  near(m.vx, 6.4)
  near(m.vz, 4.8)
  for (const [x, z, X, Z] of [
    [-2, 1, 2, 1],
    [-1, 0, -1, 4],
    [0.9, 0, 2, 0],
    [1, 0, 1, 0],
    [0, 0, 1, 0],
    [-2, 0.1, -1, 0.1],
  ]) {
    assert.equal(sweepContact([x, z], [X, Z], [tree], []), null)
  }
  const inward = sweepContact([0.9, 0], [0.2, 0], [tree], [])
  near(inward.t, 0)
  near(inward.x, 1)
})

test('jump clearance is shared by swept and resting contacts', () => {
  const rock = [-3, 0, 0.75, 'rock', 0.65]
  const lowTree = [4, 0, 0.53, 'tree', 2.2]
  const fallen = { ...walk, height: 0.8 }
  const trace = (air) => sweepContact([-5, 0], [5, 0], [lowTree, rock], [fallen], air)
  assert.equal(trace(0.64).kind, 'rock')
  assert.equal(trace(0.7).body, fallen)
  assert.equal(trace(0.85).kind, 'tree')
  assert.equal(trace(2.3), null)
  const p = [-2.9, 0]
  assert.equal(avoid(p, [], [rock], [], 0.7), 0)
  assert.ok(avoid(p, [], [rock], []) > 0)
  near(p[0], -2.25)
})

test('a passing skier hits a stationary rider between render frames', () => {
  const skier = { x: 0, z: -2, vx: 0, vz: 20, time: 4, radius: 0.38, kind: 'ski' }
  const p = [0, 0]
  const hit = sweepContact(p, p, [], [skier], 0, 0.12)
  near(hit.t, 0.5)
  near(hit.nz, 1)
  near(hit.z, 0)
  assert.equal(hit.body, skier)
  const step = sweepContact(p, p, [], [skier], 0, tick, 4 + 7 * tick)
  near(step.t, 0.2)
  assert.equal(sweepContact(p, [0, 2.4], [], [skier], 0, 0.12), null)
  assert.equal(sweepContact(p, p, [], [skier], 0, tick, 4 + 13 * tick), null)
})

test('the camera eases in alongside trunks on the correct shoulder', () => {
  const behind = (x, shoulder = 0) => clearRange([0, 0], 0, 4, [], [[x, -3, 0.74, 'tree', 8]], shoulder)
  near(behind(0), 2.49)
  const d = behind(-0.56, 0.56)
  assert.ok(d < 3)
  near(Math.hypot(0.56 * (1 - d / 4), 3 - d), 0.51)
  near(behind(0.56, 0.56), 4)
  assert.ok(behind(0.6) < behind(0.9) && behind(0.9) < 4)
  near(
    clearRange(
      [0, 0],
      0,
      4,
      [],
      [
        [0, 3, 0.74],
        [0, -2, 1, 'rock', 1],
      ],
    ),
    4,
  )
  near(clearRange([0, 0], Math.PI / 2, 4, [], [[-3, 0, 0.74]]), 2.49)
})

test('only the offset sight line crosses a narrow rotated support', () => {
  const support = [-0.75, -3, 0.1, 0.14, Math.PI / 4]
  const sweep = (shoulder) => clearRange([0, 0], 0, 4, [support], [], shoulder)
  near(sweep(0), 4)
  near(sweep(-1), 4)
  near(sweep(1), 3 - (0.26 * Math.SQRT2) / 1.25)
  near(clearRange([0, 0], 0, 0, [support], [], 1), 0)
})

test('wall corners and approaching trunks feather only on the first camera pass', () => {
  const sweep = (boxes, trees, feather) => clearRange([0, 0], 0, 4, boxes, trees, 0, 1, 1, undefined, feather)
  const corner = (gap) => [[Math.SQRT1_2 + gap, -2, 0.62, 0.62, Math.PI / 4]]
  const nearLens = [[0, -4.59, 0.74]]
  near(sweep(corner(0.08), [], false), 4)
  near(sweep([], nearLens, false), 4)
  assert.ok(sweep(corner(0.08), []) < sweep(corner(0.16), []))
  assert.ok(sweep(corner(0.16), []) < 4)
  assert.ok(sweep([], nearLens) > 3.95 && sweep([], nearLens) < 4)
  near(sweep([], [[0, -4.8, 0.74]]), 4)
})

test('an orbit beside a long wall eases through parallel and opens up facing away', () => {
  const yaw = 0.78
  const wall = [-0.83 * Math.cos(yaw), 0.83 * Math.sin(yaw), 1, 10, yaw]
  const orbit = (degrees, feather = true) =>
    clearRange([0, 0], yaw + (degrees * Math.PI) / 180, 4, [wall], [], 0, 1, 2, undefined, feather)
  near(orbit(-90), 4)
  near(orbit(-20), 4)
  near(orbit(0, false), 4)
  assert.ok(orbit(0) > 1.9 && orbit(0) < 2.3)
  let previous = 4
  for (let angle = -20; angle <= 15; angle++) {
    const next = orbit(angle)
    assert.ok(next <= orbit(angle, false))
    assert.ok(previous >= next && previous - next < 0.18)
    previous = next
  }
})

test('a descending camera hits a finite rock or trunk only while inside its footprint', () => {
  const sweep = (kind, start, end) =>
    clearRange([0, 0], 0, 6, [], [[0, -3, 1.23, kind, 1.2]], 0, start, end, () => 100)
  // The inflated footprint runs from 2 to 4 m, with its cap at 101.39 m.
  for (const kind of ['tree', 'rock']) {
    near(sweep(kind, 101, 101), 2)
    near(sweep(kind, 102.14, 100.64), 3)
    near(sweep(kind, 102.64, 101.14), 6)
    near(sweep(kind, 101.7, 102), 6)
  }
})

test('the camera eases over a low rock while a hard recheck clears the cap', () => {
  const rock = [0, -3, 1.23, 'rock', 1.2]
  const sweep = (y, feather) => clearRange([0, 0], 0, 6, [], [rock], 0, y, y, undefined, feather)
  near(sweep(1.42, false), 6)
  assert.ok(sweep(1.42) < sweep(1.48) && sweep(1.48) < 6)
  near(sweep(1.55), 6)
})

test('a rock follows the snow plane on uphill, downhill and cross-slope sight lines', () => {
  const sweep = (x, y, terrain) =>
    clearRange([0, 0], 0, 6, [], [[x, -3, 1.23, 'rock', 1.2]], 0, y, y, terrain)
  // A 3:4 grade needs 1.25 times the lens radius in vertical clearance.
  const cap = 101.2 + 0.19 * 1.25
  near(
    sweep(0, cap + 3.5 * 0.75, (x, z) => 100 - z * 0.75),
    3.5,
  )
  near(
    sweep(0, cap - 2.5 * 0.75, (x, z) => 100 + z * 0.75),
    2,
  )
  near(
    sweep(-0.6, cap - 0.01, (x) => 100 + x * 0.75),
    2.2,
  )
})

test('the nearest wall rejects hidden rocks before sampling terrain', () => {
  const apron = [0, 0, 4, 4, 0]
  const wall = [0, -2, 4, 0.1, 0]
  const rocks = [
    [0, -4, 1.23, 'rock', 3],
    [3, -1, 1.23, 'rock', 3],
    [0, 2, 1.23, 'rock', 3],
  ]
  const terrain = () => assert.fail('No candidate rocks')
  near(clearRange([0, 0], 0, 6, [apron, wall], rocks, 0, 1, 2, terrain), 1.76)
})

test('all lift supports have a solid footprint at the rendered base including offset tram towers', () => {
  const atlas = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
  const { footprints } = liftLines(atlas, height)
  let checked = 0
  for (const lift of atlas.lifts)
    for (const node of lift.poles ?? []) {
      if (!node.base) continue
      const [x, z] = node.base
      const box = footprints.find((b) => b[0] === x && b[1] === z && b[4] === node.yaw)
      assert.ok(box, lift.name)
      assert.ok(box[2] >= (lift.tram ? 2.55 : lift.surface ? 0.69 : 1.22), lift.name)
      const p = node.base.slice()
      assert.ok(avoid(p, [box], [], []) > 0, lift.name)
      near(Math.hypot(p[0] - x, p[1] - z), box[2] / 2 + 0.33)
      checked++
    }
  assert.ok(checked > 500)
})
