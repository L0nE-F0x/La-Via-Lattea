import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Batch } from '../src/geometry.js'
import { roomProps } from '../src/room-props.js'

const faces = ['dario', 'lucia', 'kenji-knit', 'celine-knit']
const trees = ['cembra', 'peccio', 'larice']
const fixtures = [
  'cornetti',
  'cantina',
  'cervo',
  'casco',
  'campana',
  'scarpone',
  'forno',
  'fonduta',
  'legna',
  'polenta',
  'barista',
  'velluto',
  'cappuccino',
  'edelweiss',
]
const outside = [
  'cairn',
  'camp-sack',
  'mugo',
  'red-stake',
  'summit-pack',
  'patrol-mitt',
  'tow-reel',
  'gneiss',
  'quartzite',
  ...trees,
]
function asset(key) {
  const bytes = readFileSync(new URL('../public/' + key + '.glb', import.meta.url))
  assert.equal(bytes.readUInt32LE(8), bytes.length, key)
  const file = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
  const [mesh] = file.meshes
  const p = mesh.primitives[0]
  const pos = file.accessors[p.attributes.POSITION]
  return { file, mesh, bytes: bytes.length, pos, t: file.accessors[p.indices].count / 3 }
}

test('alpine models use self-contained PBR materials within the streamed budgets', () => {
  let total = 0
  for (const key of [...fixtures, ...outside, ...faces]) {
    const { file, bytes, t } = asset(key)
    total += bytes
    assert.equal(file.materials.length, 1, key)
    assert.equal(file.images.length, 3, key)
    assert(
      file.images.every((i) => !i.uri && Number.isInteger(i.bufferView)),
      key,
    )
    const m = file.materials[0]
    assert(m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture, key)
    assert(t > 100 && t < (faces.includes(key) ? 16000 : 7800), key + ' ' + t)
    assert(bytes < 1100000, key + ' ' + bytes)
  }
  assert(total < 14000000, 'new bytes ' + total)
})
test('the tow spindle, sleeve cuff and trail stake have fitted pivots', () => {
  const { min, max } = asset('tow-reel').pos
  for (const [i, m] of [0.115, 0.16, 0.2].entries()) {
    assert(Math.abs(min[i] + m) < 0.005)
    assert(Math.abs(max[i] - m) < 0.005)
  }
  const pack = asset('camp-sack').pos
  assert(Math.abs(pack.min[1]) < 0.002 && Math.abs(pack.max[1] - 0.165) < 0.014)
  const glove = asset('patrol-mitt').pos
  assert(glove.min[1] < -0.16 && glove.max[1] > 0.04)
  const post = asset('red-stake').pos
  assert(Math.abs(post.min[1]) < 0.006 && Math.abs(post.max[1] - 2.56) < 0.006)
})
test('woodland variants retain trunk and boulder contact heights', () => {
  for (const key of trees) {
    const { pos, t } = asset(key)
    assert(Math.abs(pos.min[1]) < 0.05 && Math.abs(pos.max[1] - 12) < 0.06, key)
    assert(t <= 5000, key)
  }
  for (const key of ['gneiss', 'quartzite', 'cairn']) {
    const { file } = asset(key)
    assert.deepEqual(
      file.nodes.map((m) => m.name),
      ['Outcrop', 'OutcropDistant'],
    )
    for (const {
      primitives: [p],
    } of file.meshes) {
      const { min, max } = file.accessors[p.attributes.POSITION]
      assert(min[1] < -0.43 && Math.abs(max[1] - 0.98) < 0.05, key)
    }
  }
})
test('portrait expressions and furnishing bases survive export', () => {
  for (const key of faces) {
    const { mesh, file } = asset(key)
    assert.deepEqual(mesh.extras.targetNames, ['Speak', 'Blink'])
    assert.equal(file.nodes[1].name, mesh.name + 'Distant')
  }
  for (const key of fixtures) assert(Math.abs(asset(key).pos.min[1]) < 0.002, key)
})
test('room props build their fallback immediately in the same batch as the room', () => {
  const wood = new Batch(),
    metal = new Batch()
  const { prop } = roomProps(wood, metal)
  prop('barista', 1, 1, 1, 0, 1, () => {
    wood.box(0xff0000, 1, 1, 1, 1, 1, 1)
    metal.box(0x222222, 1, 1, 1, 1, 1, 1)
  })
  assert.equal(wood.i.length, 36)
  assert.equal(metal.i.length, 36)
})
