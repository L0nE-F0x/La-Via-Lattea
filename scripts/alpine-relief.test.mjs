import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { alpineRelief, reliefSize } from '../src/alpine-relief.js'

const { offset, data } = alpineRelief()

test('skyline relief preserves every surveyed run, lift and hut, even at full effect', () => {
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  for (const { p, name } of [...atlas.runs, ...atlas.lifts])
    for (const [x, z] of p) assert.equal(offset(x, z, 3200, 6000), 0, name)
  for (const {
    p: [x, z],
    name,
  } of atlas.huts)
    assert.equal(offset(x, z, 3200, 6000), 0, name)
  for (const x of [-14720, 4475]) for (const z of [-8640, 8635]) assert.equal(offset(x, z, 3200, 6000), 0)
})

test('distant detail fades out before the inner terrain rings and the valley floor', () => {
  for (let x = -19968; x < -16416; x += 96) {
    const full = offset(x, 0, 3000, 3648)
    assert.equal(offset(x, 0, 3000, 864), 0)
    assert.equal(offset(x, 0, 2170, 3648), 0)
    assert(Math.abs(offset(x, 0, 3000, 865)) < 0.1)
    assert(Math.abs(offset(x, 0, 2460, 3648)) <= Math.abs(full))
    assert.equal(offset(x, 0, 3000, 3648 + 96), full)
  }
})

test('the same periodic skyline is regenerated at negative and positive world coordinates', () => {
  const second = alpineRelief()
  assert.equal(data.length, 4 * reliefSize ** 2)
  assert.deepEqual(data, second.data)
  const span = 24 * reliefSize
  let low = Infinity,
    high = -Infinity
  for (let z = -span; z < 0; z += 48)
    for (let x = -span * 3; x < -span * 2; x += 96) {
      const h = offset(x, z, 3000, 4096)
      assert.equal(h, second.offset(x + 4 * span, z + span, 3000, 4096))
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
  assert(low < -20 && high > 20)
  assert(low > -120 && high < 120)
})

test('cliff normals point downhill and hollows retain snow across texture seams', () => {
  // Sample a complete repeat beyond the survey, including its four borders.
  const height = (i, j) => offset(24 * (reliefSize + i), 24 * j, 3000, 4096)
  for (let k = 0; k < reliefSize; k++)
    for (const [i, j] of [
      [k, 0],
      [k, reliefSize - 1],
      [0, k],
      [reliefSize - 1, k],
    ]) {
      const p = 4 * (j * reliefSize + i)
      const west = height(i - 1, j),
        east = height(i + 1, j)
      const north = height(i, j - 1),
        south = height(i, j + 1)
      const hollow = (west + east + north + south) / 4 - height(i, j)
      for (const [channel, value] of [height(i, j), west - east, north - south, hollow].entries())
        if (Math.abs(value) > 1) assert((data[p + channel] - 128) * value > 0)
    }
})
