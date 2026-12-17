import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { decodeTowns } from '../src/town-field.js'
import { matchShopfrontBay } from '../src/sestriere-shops.js'
import { onFace, isShop, districtPlan } from '../src/town-massing.js'
import { distanceFrom } from '../src/street-index.js'

const read = (file) => readFileSync('public/towns/' + file)
const raw = gunzipSync(read('vetrine.vlm'))
const gltf = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)))
const kit = new Set(gltf.nodes.map((n) => n.name))
const buffer = new Uint8Array(gunzipSync(read('districts.vl')))
const data = decodeTowns(buffer.buffer)

test('the playable threshold kit reuses the glass and lamp positions at both distances', () => {
  const file = read('ingressi.vlm')
  assert(file.byteLength < 200 * 1024)
  const raw = gunzipSync(file)
  const doc = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)))
  assert(!doc.images && !doc.textures)
  const expected = new Set(['Sci', 'Caffe', 'Locanda', 'Bottega', 'Casa', 'Gradino', 'Usci'])
  for (const node of doc.nodes) {
    assert(expected.delete(node.name))
    const [prim] = doc.meshes[node.mesh].primitives
    const tris = doc.accessors[prim.indices].count / 3
    assert(tris < (node.name === 'Usci' || node.name === 'Gradino' ? 300 : 2200))
    assert(Object.hasOwn(prim.attributes, 'TEXCOORD_1'))
    const {
      min: [x, y, z],
      max: [u, v, w],
    } = doc.accessors[prim.attributes.POSITION]
    if (node.name === 'Gradino') {
      assert(Math.abs(w) < 0.001 && v < 0.01 && y < -0.61 && z < -0.47)
      assert(x >= -1.35 && u <= 1.35)
    } else {
      assert(x <= -1.24 && u >= 1.24 && u <= 1.39 && x >= -1.39)
      assert(y < 0 && z < 0 && w > 0.48 && w <= 0.68 && v < 2.8)
    }
  }
  assert.equal(expected.size, 0)
})

test('Blender windows share finishes, fit their wall envelope and have no photographic textures', () => {
  assert(!gltf.images && !gltf.textures)
  assert.equal(gltf.materials.length, 1)
  for (const n of gltf.nodes) {
    const [m] = gltf.meshes[n.mesh].primitives
    const { POSITION, COLOR_0, NORMAL, TEXCOORD_0, TEXCOORD_1 } = m.attributes
    for (const k of [POSITION, COLOR_0, NORMAL, TEXCOORD_0, TEXCOORD_1])
      assert.equal(gltf.accessors[k].count, gltf.accessors[POSITION].count)
    const { min, max } = gltf.accessors[POSITION]
    assert(min[0] >= -1.72 && max[0] <= 1.72 && min[2] >= -0.05 && max[2] < 1.255, n.name)
    assert(max[1] < 3.22, n.name)
    if (['Vetrina', 'Metallo', 'Ottone'].includes(n.name)) {
      assert(min[1] < -0.6 && max[1] > 2.84 && max[2] < 0.59)
    }
    assert(gltf.accessors[m.indices].count / 3 <= 4500, n.name)
  }
})

test('a fitted name belongs to exactly one numbered bay and preserves the partner entrances', () => {
  const used = new Set()
  const plan = districtPlan(data, [], { buildings: [], footprints: [] })
  for (const d of data.districts) {
    const db = JSON.parse(read(d.id + '.json'))
    const entries = db.places.filter((q) => q.front)
    assert.equal(entries.length, d.shops.length)
    assert.equal(
      entries.length,
      Object.values(db.coverage.fronts).reduce((t, n) => t + n, 0),
    )
    const filled = new Set()
    for (const [j, q] of entries.entries()) {
      const f = q.front,
        a = d.shops[j]
      assert.deepEqual(a, [
        q.host,
        ...f.p,
        f.yaw,
        f.width,
        q.name,
        f.display,
        f.ink,
        f.hood ?? null,
        f.arcade,
        f.vertical,
        f.frame,
      ])
      const [x, z] = f.p
      const k = q.host + '|' + f.p.join(',')
      assert(!filled.has(k) && !q.partner && q.estimated.includes('frontage'), q.name)
      filled.add(k)
      if (!d.area) assert.equal(matchShopfrontBay(x, z, f.yaw), null, q.name)
      for (const m of [f.frame, f.display, f.hood].filter(Boolean)) {
        assert(kit.has(m), m)
        used.add(m)
      }
      if (!f.arcade)
        assert(
          plan.blocks.some((b) => b.i === q.host && b.area === d.area && isShop(b, x, z)),
          q.name,
        )
      if (q.walk && q.kind !== 'stay') {
        const [u, v] = q.walk.p
        const focus = onFace({ x, z, angle: f.yaw }, 0, 0.48)
        assert((u - x) * Math.sin(f.yaw) + (v - z) * Math.cos(f.yaw) > 1.6, q.name)
        const facing = onFace({ x: u, z: v, angle: q.walk.yaw }, 0, distanceFrom(focus, q.walk.p))
        assert(distanceFrom(facing, focus) < 0.01, q.name)
      }
    }
  }
  assert.deepEqual(used, kit)
})

test('mapped merchandise uses the source business type before words in a name', () => {
  const { places } = JSON.parse(read('sestriere.json'))
  const at = (name) => places.find((q) => q.name === name)
  assert.equal(at('Biancaneve Hotel').front.display, 'Accueil')
  assert.equal(at("L'Orso Bianco").front.display, 'Scarpe')
  assert.equal(at('Bonori').front.display, 'Orafo')
  assert(at('Bonori').aliases.includes('Gioelleria Bonori'))
  assert(at('Passet Sport di Monica').front.reference)
  assert(at('Passet Sport di Gloria').front.reference)
  assert.notEqual(at('Passet Sport di Gloria').host, at('Passet Sport di Monica').host)
  assert.equal(at('Il Barbasel').front, undefined)
})
