import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { height } from './height.mjs'
import { prepare, at } from '../src/routes.js'
import { quarterWalls, townMask } from '../src/quarter.js'
import { slideBox } from '../src/contacts.js'
import { createSnowSurface } from '../src/snow-surface.js'

const a = JSON.parse(readFileSync('public/atlas.json'))

test('the regional grids align with independent source pixels in Italy and France', () => {
  // Nearest raw source cells before reprojection/filtering. Allow for the
  // offset to the pixel centre, quantisation and smooth interpolation.
  for (const [x, z, source] of [
    [86, 447.1, 2023.156],
    [673.8, 1465, 2346.156],
    [455, 725, 2099.805],
    [604.7, 1222, 2293.428],
    [115.9, 446.7, 2022.792],
    [-1587.7, -1828.5, 2684.515],
    [905, 1752.1, 2512.65],
    [-7962.1, 4360.7, 2291.103],
    [-12369, 3318, 1845.218],
  ])
    assert(Math.abs(height(x, z) - source) < 1.25, [x, z].join(','))
})

test('all map profiles and lift elevations agree with the runtime snow surface', () => {
  for (const line of a.runs) {
    prepare(line)
    const n = line.profile.length - 1
    assert(n >= 8)
    for (const [i, h] of line.profile.entries())
      assert.equal(line.h + h, Math.round(height(...at(line, (i * line.len) / n))), line.name)
  }
  for (const lift of a.lifts) assert.equal(lift.h, Math.round(height(...lift.p.at(-1))))
  for (const hut of a.huts) assert.equal(hut.h, Math.round(height(...hut.p)))
})

test('mapped freeride itineraries retain powder outside groomed crossings', () => {
  const snow = createSnowSurface(a.runs)
  const route = a.runs.find((r) => r.name === '90 tris')
  assert.equal(snow.sample(route.p[0], 8).kind, 'groomed') // shared with 90 bassa
  assert.equal(snow.sample(at(route, 20), 8).kind, 'powder')
  const on = a.runs.find((r) => r.name === 'Kandahar Agnelli')
  assert.equal(snow.sample(at(prepare(on), on.len / 2), 8).kind, 'groomed')
})

test('Sestriere has one surveyed church and no duplicate generic houses or blocked spawn', () => {
  const walls = quarterWalls(a.quarter)
  const mask = townMask(a.quarter)
  assert(mask(-120.4, 446.5))
  assert(!mask(59, 412))
  assert.equal(a.quarter.filter((b) => b.use === 'church').length, 1)
  assert(!a.houses.some(([x, z]) => x > -490 && x < 170 && z > 332 && z < 564))
  for (const b of walls) {
    assert(b.every(Number.isFinite))
    assert.equal(slideBox([...a.areas[0].p], b, 2), 0)
  }
})
