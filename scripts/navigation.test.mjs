import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { planRoute } from '../src/navigation.js'
import { distance } from '../src/routes.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
test('every chalet can be marked from the original base with a continuous route', () => {
  const p = atlas.areas[0].p
  for (const h of atlas.huts) {
    const path = planRoute(atlas, p, h.p)
    assert(Number.isFinite(path.totalDist))
    let last = p
    for (const part of path.segments) {
      assert(distance(last, part.points[0]) <= 3, h.name)
      last = part.points.at(-1)
    }
    assert(distance(last, h.p) <= 2, h.name)
    assert(path.totalDist >= distance(p, h.p) - 5, h.name)
  }
})

test('both directions on a gondola, including the order of the line drawn on the map', () => {
  const points = [
    [0, 0],
    [230, 5],
    [900, 0],
  ]
  const net = {
    runs: [],
    road: [
      [2000, 0],
      [3000, 500],
    ],
    lifts: [{ name: 'A', type: 'gondola', p: points }],
  }
  for (const [p, q] of [
    [points[0], points[2]],
    [points[2], points[0]],
  ]) {
    const route = planRoute(net, p, q)
    assert.equal(route.segments[0].mode, 'lift')
    assert.deepEqual(route.segments[0].points[0], p)
    assert.deepEqual(route.segments[0].points.at(-1), q)
  }
})

test('a moving player sees a shorter walk to a nearby pin without affecting the previous route', () => {
  const path = planRoute(atlas, [0, 0], [0, 23])
  const next = planRoute(atlas, [0, 6], [0, 23])
  assert.equal(path.totalDist, 23)
  assert.equal(next.totalDist, 17)
  assert.deepEqual(next.segments[0].points, [
    [0, 6],
    [0, 23],
  ])
})
