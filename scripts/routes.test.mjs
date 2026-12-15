import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { distance, at, prepare, nearest, widthAt } from '../src/routes.js'
const a = JSON.parse(readFileSync('public/atlas.json'))
test('all selected lines can be ridden from beginning to end', () => {
  for (const l of [...a.runs, ...a.lifts, { p: a.road }]) {
    prepare(l)
    assert(l.len > 0)
    assert.deepEqual(at(l, 0), l.p[0])
    assert.deepEqual(at(l, l.len), l.p.at(-1))
    assert(nearest(l, at(l, l.len * 0.48)).d < 1e-5)
  }
})
test('piste width interpolates by distance and clamps at both ends', () => {
  const line = {
    p: [
      [0, 0],
      [3, 4],
      [3, 24],
    ],
    widths: [8, 18, 10],
    width: 14,
  }
  assert.equal(widthAt(line, -1), 8)
  assert.equal(widthAt(line, 2), 12)
  assert.equal(widthAt(line, 5), 18)
  assert.equal(widthAt(line, 20), 12)
  assert.equal(widthAt(line, 40), 10)
  assert.equal(widthAt({ width: 14 }, 40), 14)
})
test('Sestriere outlines include both narrow traverses and wide downhill runs', () => {
  const mapped = a.runs.filter((r) => r.area === 0 && r.widths)
  assert(mapped.length >= 30)
  for (const line of mapped) {
    assert.equal(line.widths.length, line.p.length)
    assert(line.widths.every((v) => v >= 5 && v <= 64))
    prepare(line)
    for (let i = 0; i < line.p.length; i++) {
      assert(Math.abs(widthAt(line, line.s[i]) - line.widths[i]) < 1e-6)
    }
  }
  assert(mapped.find((r) => r.name === 'Boulevard Garnel').widths.some((w) => w < 8))
  assert(mapped.some((r) => r.name === '2' && r.widths.some((w) => w > 40)))
})
test('both sides of the border and key connections', () => {
  assert(a.runs.some((r) => r.name === '99'))
  assert(a.runs.some((r) => r.name === 'Kandahar Agnelli'))
  for (const id of ['Cit Roc', 'Sestriere - Fraiteve', 'Pattemouche-Anfiteatro', 'Chalmettes'])
    assert(a.lifts.some((l) => l.name === id))
  assert(distance(a.road[0], a.areas[0].p) < 150)
  assert(distance(a.road.at(-1), a.areas[8].p) < 150)
})
import { nextFork, smoothRoad } from '../src/routes.js'
test('mapped branches meet in space, including Standard from Kandahar Agnelli', () => {
  const runs = a.runs.map(prepare)
  let count = 0
  for (const r of runs)
    for (const [s, j, d] of r.links) {
      assert(distance(at(r, s), at(runs[j], d)) < 3.7)
      count++
    }
  assert(count > 900)
  const line = runs.find((r) => r.name === 'Kandahar Agnelli' && r.len > 600)
  assert.equal(nextFork(runs, line, 0, 50)?.line.name, 'Standard')
})
import { slideBox, slideTree } from '../src/contacts.js'
test('contacts slide along rotated walls and tree trunks', () => {
  const p = [1.11, 0.4]
  assert(slideBox(p, [0, 0, 10, 2, Math.PI / 2]) > 0)
  assert(Math.abs(p[0] - 1.33) < 0.001 && Math.abs(p[1] - 0.4) < 0.001)
  assert(slideTree(p, [1.33, 0.4, 0.52]) > 0)
  assert(slideTree(p, [9, 10, 0.7]) === 0)
})
test('road smoothing retains both stops and stays near the mapped centerline', () => {
  const road = prepare({ p: smoothRoad(a.road) })
  assert.deepEqual(road.p[0], a.road[0])
  assert.deepEqual(road.p.at(-1), a.road.at(-1))
  assert(road.len > 20000)
  for (const q of a.road) assert(nearest(road, q).d < 4)
})
