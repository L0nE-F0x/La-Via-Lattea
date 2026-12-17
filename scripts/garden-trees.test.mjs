import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { height } from './height.mjs'
import { decodeTowns } from '../src/town-field.js'
import { forest } from '../src/forest.js'
import { approachMask, entrances } from '../src/entrances.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { liftLines } from '../src/lift-lines.js'
import { mountainRoad } from '../src/road.js'

const bytes = new Uint8Array(gunzipSync(readFileSync('public/towns/districts.vl')))
const towns = decodeTowns(bytes.buffer)
const atlas = JSON.parse(readFileSync('public/atlas.json'))
const ground = mountainRoad(atlas.road, height).terrain
const lines = liftLines(atlas, ground)
const snow = createSnowSurface(atlas.runs)
const atDoor = approachMask(entrances(atlas, lines, ground))

test('every planted trunk has evidence and clears the gameplay grid on both sides of a station', () => {
  let mapped = 0,
    inferred = 0
  for (const d of towns.districts) {
    const source = JSON.parse(readFileSync('public/towns/' + d.id + '.json'))
    assert.match(source.sources.canopy, /WRI|World Resources Institute/)
    assert.equal(source.trees.length, d.trees.length)
    const coverage = source.coverage.trees
    assert(coverage.sourcePoints >= (coverage.mapped ?? 0))
    for (const [i, row] of d.trees.entries()) {
      const t = source.trees[i]
      const [x, z, h, kind] = row
      assert.deepEqual(row, [...t.p, t.h, t.kind])
      const label = d.id + ' ' + x + ' ' + z
      assert(h >= 2.5 && h <= 24 && (kind === 0 || kind === 1), label)
      assert(!atDoor(x, z) && !snow.contains(x, z) && !lines.liftClear(x, z), label)
      assert(towns.sample(x, z) > 2, label)
      assert(t.source.ref && t.source.day && t.estimated.includes('species'))
      if (t.placement === 'mapped') {
        assert(!t.estimated.includes('position'))
        mapped++
      } else {
        assert(t.estimated.includes('position') && t.estimated.includes('height'))
        assert(t.source.photo || (t.source.pixel.length === 2 && t.source.value >= 4))
        inferred++
      }
    }
  }
  assert(mapped && inferred)
})

test('a surveyed tree shares stable size, location and contacts after a long trip or a moving hut', () => {
  const [[x, z, h, kind]] = towns.districts.find((d) => d.id === 'borgata').trees
  let occupied = false
  const terrain = {
    towns,
    land: () => 2,
    height: ground,
    forestClear: () => true,
    temporaryClear: () => occupied,
  }
  function at(visit, x0, z0) {
    const hits = []
    visit(
      x0,
      z0,
      (a, b, y, d2, id, k, species) => {
        if (Math.hypot(x - a, z - b) < 0.1) hits.push([a, b, y, id, k, species])
      },
      () => {},
    )
    return hits
  }
  const show = forest(terrain, false)
  const a = at(show, x, z)
  assert.equal(a.length, 1)
  assert.equal(a[0][5], kind)
  assert(Math.abs(a[0][4] * 12 - h) < 0.0001)
  assert(Math.abs(a[0][2] - ground(x, z)) < 0.001)
  occupied = true
  assert.equal(at(show, x, z).length, 0)
  occupied = false
  assert.equal(at(show, x - 5100, z + 1300).length, 0)
  assert.deepEqual(at(show, x - 11, z + 8), a)
  assert.deepEqual(at(forest(terrain, true), x, z), a)
})
