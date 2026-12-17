// After the Blender and PBR passes, simplify the fine disconnected twigs that
// Blender keeps for topological reasons. Preserve UVs and embedded textures.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'

await MeshoptSimplifier.ready
for (const [key, budget] of [
  ['peccio', 4900],
  // The winter larch is built and packed separately by towns/larice.py.
  ['mugo', 2850],
]) {
  const file = new URL('../public/' + key + '.glb', import.meta.url)
  const bytes = fs.readFileSync(file)
  const length = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.subarray(20, 20 + length))
  const blob = bytes.subarray(28 + length)
  const { accessors, bufferViews } = doc
  assert.deepEqual(
    accessors.map((a) => a.type),
    ['VEC3', 'VEC3', 'VEC2', 'SCALAR'],
  )
  const views = bufferViews.map(({ byteOffset = 0, byteLength }) =>
    blob.subarray(byteOffset, byteOffset + byteLength),
  )
  const [points, , , faces] = accessors.map((a, i) => {
    assert.equal(a.bufferView, i)
    assert.equal(a.componentType, i === 3 ? 5123 : 5126)
    const type = i === 3 ? Uint16Array : Float32Array
    return new type(views[i].buffer, views[i].byteOffset, views[i].byteLength / type.BYTES_PER_ELEMENT)
  })
  if (faces.length <= budget * 3) continue
  const [indices, error] = MeshoptSimplifier.simplify(faces, points, 3, budget * 3, 0.06, [
    'Prune',
    'Permissive',
  ])
  const ids = Array.from(new Set(indices))
  const remap = new Map(ids.map((v, i) => [v, i]))
  assert(indices.length <= budget * 3 && ids.length < 65535)
  views[3] = Buffer.from(new Uint16Array(indices.map((i) => remap.get(i))).buffer)
  accessors[3].count = indices.length
  for (const i of [0, 1, 2]) {
    const stride = i === 2 ? 8 : 12
    views[i] = Buffer.concat(ids.map((v) => views[i].subarray(v * stride, v * stride + stride)))
    accessors[i].count = ids.length
  }
  const axis = (n) => ids.map((i) => points[i * 3 + n])
  accessors[0].min = [0, 1, 2].map((n) => Math.min(...axis(n)))
  accessors[0].max = [0, 1, 2].map((n) => Math.max(...axis(n)))
  let size = 0
  const data = views.flatMap((v, i) => {
    Object.assign(bufferViews[i], { byteLength: v.length, byteOffset: size })
    const pad = Buffer.alloc((4 - (v.length % 4)) % 4)
    size += v.length + pad.length
    return [v, pad]
  })
  doc.buffers[0].byteLength = size
  const json = Buffer.from(JSON.stringify(doc))
  const meta = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)])
  const header = Buffer.from(bytes.subarray(0, 20))
  header.writeUInt32LE(28 + meta.length + size, 8)
  header.writeUInt32LE(meta.length, 12)
  const bin = Buffer.from(bytes.subarray(20 + length, 28 + length))
  bin.writeUInt32LE(size)
  fs.writeFileSync(file, Buffer.concat([header, meta, bin, ...data]))
  console.log(key, indices.length / 3, 'triangles', error, 'relative error')
}
