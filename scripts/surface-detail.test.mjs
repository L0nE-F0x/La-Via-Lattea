import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { Batch } from '../src/geometry.js'
import { textile, shell, lens } from '../src/snowgear.js'
import { detailMap, grainTile, loadDetail } from '../src/surface-detail.js'
import { surfaceFiltering } from '../src/alpine-surface.js'
import { piazzaEdge } from '../src/sestriere-centre.js'

test('six metre-scaled surfaces share one linear page with full resolution colour channels', async () => {
  const file = readFileSync('public/village/detail.jpg')
  const header = file.indexOf(Buffer.from([0xff, 0xc0]))
  assert(header > 0)
  assert.equal(file.readUInt16BE(header + 5), 2048)
  assert.equal(file.readUInt16BE(header + 7), 3072)
  assert.equal(file[header + 9], 3)
  for (const channel of [0, 1, 2]) assert.equal(file[header + 11 + 3 * channel], 0x11)
  assert.deepEqual(grainTile, { timber: 0, snow: 1, rock: 2, metal: 3, weave: 4, asphalt: 5 })
  assert.equal(detailMap.colorSpace, T.NoColorSpace)

  const version = detailMap.version
  let finish
  const decoded = { width: 3072, height: 2048 }
  const loading = loadDetail({
    loadAsync(path) {
      assert.equal(path, './village/detail.jpg')
      return new Promise((resolve) => {
        finish = resolve
      })
    },
  })
  surfaceFiltering(4)
  assert.equal(detailMap.version, version, 'never upload an incomplete page')
  finish(decoded)
  await loading
  assert.equal(detailMap.version, version + 1)
  assert.equal(detailMap.image, decoded)
  assert.equal(detailMap.anisotropy, 4)
})

test('default batches, cloth and hard shells use the scans for colour, normal and roughness', () => {
  const batch = new Batch().box(0x98603c, 0, 0, 0, 1, 1, 1).bake()
  for (const material of [batch.material, textile, shell]) {
    assert(material.vertexColors && material.isMeshStandardNodeMaterial)
    for (const key of ['colorNode', 'normalNode', 'roughnessNode']) {
      let usesPage = false
      material[key].traverse((node) => {
        if (node.isTextureNode && node.value === detailMap) usesPage = true
      })
      assert(usesPage, key + ' lost its surface sample')
    }
  }
  assert(lens.emissiveNode && !lens.normalNode, 'goggles have a smooth reflected view')
})

test('the snow margin at Piazza Fraiteve follows the mapped line between terrain samples', () => {
  // The western edge runs north-south at x = -119.5 m.
  for (const delta of [-0.72, -0.16, 0, 0.24, 0.83])
    assert(Math.abs(piazzaEdge(-119.5 + delta, 174) + delta) < 1e-5)
})
