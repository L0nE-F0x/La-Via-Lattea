import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { entrances, approachMask } from '../src/entrances.js'
import { forest } from '../src/forest.js'
import { liftLines } from '../src/lift-lines.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'

const wooded = { land: () => 1, height: () => 1800 }

function nearby(visit, x, z) {
  const result = []
  visit(
    x,
    z,
    (X, Z, h, d, id, k) => {
      if (d < 100 ** 2) result.push([X, Z, h, id, k])
    },
    () => {},
  )
  return result
}

test('mature forest has over 400 stems per hectare with stable positions across tile boundaries and devices', () => {
  const visit = forest(wooded, false)
  const near = nearby(visit, -1, -1)
  assert.ok(near.length > 400 * Math.PI)
  assert.ok(near.some((p) => p[4] < 0.55))
  assert.ok(near.some((p) => p[4] > 1.35))
  assert.deepEqual(nearby(forest(wooded, true), -1, -1), near)
  const common = (trees) => trees.filter(([x, z]) => x * x + z * z < 90 ** 2)
  assert.deepEqual(common(nearby(visit, 1, 1)), common(near))
  nearby(visit, -8000, 4000)
  assert.deepEqual(nearby(visit, -1, -1), near)
})

test('temporary clearings move without resampling the static terrain', () => {
  let n = 0,
    station = 40
  const terrain = {
    ...wooded,
    forestClear: (x) => {
      n++
      return Math.abs(x) < 12
    },
    temporaryClear: (_, z) => Math.abs(z - station) < 10,
  }
  const visit = forest(terrain, true)
  const before = nearby(visit, 0, 0)
  const samples = n
  station = -40
  const after = nearby(visit, 0, 0)
  assert.ok(n > 0)
  assert.equal(n, samples)
  assert.ok(before.every(([x, z]) => Math.abs(x) >= 12 && Math.abs(z - 40) >= 10))
  assert.ok(after.every(([x, z]) => Math.abs(x) >= 12 && Math.abs(z + 40) >= 10))
  assert.ok(after.some(([, z]) => Math.abs(z - 40) < 10))
})

test('forest and rocks keep pistes, lifts and door approaches clear across all resort hubs', () => {
  const read = (file) => readFileSync(new URL('../public/' + file, import.meta.url))
  const atlas = JSON.parse(read('atlas.json'))
  const mask = gunzipSync(read('cover.vl'))
  function land(x, z) {
    const i = Math.floor((x + 20000) / 5),
      j = Math.floor((z + 9000) / 5)
    return (mask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
  }
  const lines = liftLines(atlas, height)
  const snow = createSnowSurface(atlas.runs)
  const atDoor = approachMask(entrances(atlas, lines, height))
  const forestClear = (x, z) => lines.liftClear(x, z) || snow.contains(x, z) || atDoor(x, z)
  const visit = forest({ height, land, forestClear }, true)
  for (const { name, p } of atlas.areas) {
    let trees = 0
    function verify(x, z) {
      assert.ok(land(x, z) < 2 && !forestClear(x, z), name)
    }
    visit(
      ...p.slice(0, 2),
      (x, z, h) => {
        verify(x, z)
        assert.ok(h < 2358)
        trees++
      },
      verify,
    )
    assert.ok(trees > 500, name)
  }
})
