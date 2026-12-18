import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { Vector3, Matrix4 } from 'three'
import { decodeTowns } from '../src/town-field.js'
import { placement } from '../src/town-kits.js'
import { riverCrossings } from '../src/town-bridges.js'
import { courtRuns, courtFence } from '../src/town-courts.js'
import { slideBox } from '../src/contacts.js'
import { onFace } from '../src/town-massing.js'
import { contacts, objectAt, seat } from '../src/town-ground.js'
import { kandaharDetails } from '../src/kandahar.js'
import { boxDistance } from '../src/town-lanes.js'

const data = new Uint8Array(gunzipSync(readFileSync('public/towns/districts.vl')))
const atlas = decodeTowns(data.buffer)
function gltf(name) {
  const file = readFileSync('public/towns/' + name + '.glb')
  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
}

test('the furniture and parked vehicles in the binary keep the recorded origins and clearance', () => {
  const hardware = new Set(gltf('arredo').nodes.map((p) => p.name))
  const lot = kandaharDetails({ box() {}, line() {} }, () => 0)
  const checked = new Set()
  for (const d of atlas.districts) {
    const db = JSON.parse(readFileSync('public/towns/' + d.id + '.json', 'utf8'))
    assert.equal(d.decor.length, db.decor.length)
    assert.equal(d.crossings.length, db.crossings.length)
    for (const [i, row] of d.decor.entries()) {
      const o = objectAt(row, d.id)
      const r = db.decor[i]
      assert.equal(r.asset, row[0])
      assert.deepEqual(r.p, [o.x, o.z])
      assert.equal(o.angle, r.yaw)
      assert.equal(r.placement !== 'mapped', r.estimated.includes('position'))
      if (r.source.place == null) assert(r.source.ref && r.source.day)
      else assert(db.places[r.source.place]?.source)
      assert(atlas.sample(o.x, o.z) > 2, JSON.stringify(row))
      if (/^[A-Z]/.test(o.name)) {
        assert(hardware.has(o.name), o.name)
        continue
      }
      if (o.car)
        for (const b of lot) assert(boxDistance(b, o.x, o.z) > 0, o.box + ' inside a protected booth')
      if (checked.has(o.name)) continue
      const model = gltf(o.name)
      const parts = ['Street', 'District'].map((label) => {
        const node = model.nodes.find((n) => n.name === label)
        const part = model.meshes[node.mesh].primitives[0]
        const pos = model.accessors[part.attributes.POSITION]
        assert(Math.abs(pos.min[1]) < 0.001)
        assert(pos.max[1] > 0.45)
        assert(pos.max[0] - pos.min[0] <= o.width + 0.001)
        assert(pos.max[2] - pos.min[2] <= o.depth + 0.001)
        const mat = model.materials[part.material]
        assert(mat.normalTexture && mat.pbrMetallicRoughness.baseColorTexture)
        return [part.material, model.accessors[part.indices].count / 3, pos.max[1]]
      })
      const [near, far] = parts
      assert.equal(near[0], far[0])
      assert(far[1] <= 1700 && far[1] <= near[1])
      assert(Math.abs(near[2] - far[2]) < 0.001)
      checked.add(o.name)
    }
  }
  assert(checked.size >= 12)
})

test('all four tyre contacts agree with a sloping street irrespective of parking angle', () => {
  const ground = (x, z) => 0.125 * x - 0.103 * z + 1984
  for (let angle = -3; angle < 3; angle += 0.25) {
    const car = objectAt(['navetta', 19, 78, 2.15, 5.18, angle, 5], 'sestriere')
    const { y, pitch, roll } = seat(car, ground)
    const matrix = new Matrix4().fromArray(
      placement('Street', car.x, y, car.z, angle, 1, 1, 1, roll, pitch).matrix,
    )
    const { w, front, rear } = contacts(car)
    for (const i of [-1, 1])
      for (const axle of [front, rear]) {
        const contact = new Vector3(w * i, 0, axle).applyMatrix4(matrix)
        const gap = contact.y - ground(contact.x, contact.z)
        assert(gap < 0 && gap > -0.015)
      }
  }
})

test('hillside benches stand level on a footing and resting pedestrians never lean down the hill', () => {
  const hill = (x, z) => 2104 + 0.21 * x - 0.12 * z
  const bench = objectAt(['panchina', 0, 0, 1.84, 0.69, 1, 0], 'sestriere')
  const s = seat(bench, hill)
  assert(s.pad && s.y > 2104 && s.pitch === 0 && s.roll === 0)
  assert(!seat(bench, () => 2000).pad)
  const guide = objectAt(['guida', 0, 0, 0.7, 0.57, 0.7, 0], 'sestriere')
  const person = seat(guide, hill)
  assert(!person.pad && person.pitch === 0 && person.roll === 0)
  const { w, front, rear } = contacts(guide)
  const feet = [-w, w].flatMap((x) => [front, rear].map((z) => hill(...onFace(guide, x, z))))
  assert(Math.abs(person.y + 0.002 - Math.min(...feet)) < 0.0001)
})

test('sports gates admit a walker to the fitted padel court and every wire panel has a source', () => {
  const files = new Set(gltf('campi').nodes.map((n) => n.name))
  const data = JSON.parse(readFileSync('public/towns/borgata.json'))
  const d = atlas.districts.find((d) => d.id === 'borgata')
  const fences = courtRuns(d)
  assert.equal(data.sports.length, 2)
  assert.deepEqual(
    data.sports.flatMap((s) => s.panels),
    d.fences,
  )
  const padel = data.sports.find((s) => s.sport === 'padel')
  assert(data.sources.agea && Object.values(padel.imagery).every(Boolean))
  assert(padel.estimated.includes('courtEdges'))
  assert.equal(padel.original, 'campo tennis')
  const ring = padel.court[0]
  const ax = ring.map((p) => p[0]),
    az = ring.map((p) => p[1])
  assert(Math.abs(Math.max(...ax) - Math.min(...ax) - 10) < 0.6)
  assert(Math.abs(Math.max(...az) - Math.min(...az) - 20) < 1.2)
  const X = (Math.max(...ax) + Math.min(...ax)) / 2,
    Z = (Math.max(...az) + Math.min(...az)) / 2
  const walk = data.places.find((q) => q.sports)
  const used = new Set()
  const ground = (x, z) => 1800 + x * 0.02 - z * 0.03
  const edges = atlas.districts.flatMap((d) => {
    const district = JSON.parse(readFileSync('public/towns/' + d.id + '.json'))
    assert.deepEqual(
      d.edges,
      (district.edges ?? []).flatMap((e) => e.panels),
    )
    return courtRuns({ fences: d.edges })
  })
  for (const f of fences.concat(edges)) {
    assert(!slideBox([...walk.walk.p], f.box, 0.55))
    const draw = {
      show({ name, matrix }, asset) {
        assert.equal(asset, 'campi')
        assert(files.has(name), name)
        assert(matrix.every(Number.isFinite))
        used.add(name)
      },
    }
    courtFence(f, draw, ground, true)
    for (const { frame } of f.panels) {
      const m = new Matrix4().fromArray(frame.matrix)
      for (const sign of [-1, 1]) {
        const { x, y, z } = new Vector3(1.25 * sign, 0, 0).applyMatrix4(m)
        assert(Math.abs(ground(x, z) - y) < 0.001)
      }
    }
  }
  assert.deepEqual(used, files)
  for (let u = 0; u <= 9; u += 0.25) assert(!fences.some((f) => slideBox([X + u, Z], f.box, 0.62)))
  assert(fences.some((f) => slideBox([Math.max(...ax), Z + 5], f.box, 0.48)))
})

test('a stone deck carries the walker across the Via Roma channel on the visible surface', () => {
  const data = JSON.parse(readFileSync('public/towns/cesana.json'))
  const town = atlas.districts.find((d) => d.id === 'cesana')
  const spans = data.edges.filter((e) => e.kind === 'bridge')
  assert.deepEqual(
    town.bridges,
    spans.map((e) => [...e.deck, e.surface]),
  )
  const bridge = spans.find((e) => Object.keys(e.source).some((k) => k.startsWith('w197666035v')))
  const [cx, cz, w, d, a] = bridge.deck
  const at = (u, v = 0) => [cx + Math.cos(a) * u + Math.sin(a) * v, cz - Math.sin(a) * u + Math.cos(a) * v]
  const bank = (x, z) => 1338 + Math.min(4, Math.hypot(x - cx, z - cz) * 0.4)
  const result = riverCrossings(null, { districts: [town] }, bank)
  const center = result.floor(cx, cz)
  assert(center > 1342 && center < 1342.15)
  assert.equal(result.floor(...at(0, d)), -Infinity)
  for (let i = -w / 2; i <= w / 2; i += 0.3) {
    const q = at(i)
    assert(Math.abs(result.floor(...q) - center) < 0.001)
    assert(!bridge.panels.some((p) => slideBox([...q], p, 0.52)))
  }
  const drawn = []
  const decks = riverCrossings(
    {
      add(m) {
        drawn.push(m)
      },
    },
    { districts: [town] },
    bank,
  )
  decks.focus(cx, cz)
  const surface = drawn.find((m) => m.position.x === cx && m.position.z === cz)
  assert(surface?.visible && surface.castShadow)
  assert(atlas.water(cx, cz) > 0 && atlas.sample(cx, cz) < 32)
  assert(surface.geometry.attributes.position.count > 100)
  decks.focus(cx + 1000, cz)
  assert(!surface.visible)
  surface.geometry.dispose()
})

test('the stand grid shares mountain coordinates and keeps ski clearances at every density', async () => {
  const { decodeWoodland, crownShade, woodlandBytes } = await import('../src/woodland.js')
  const data = new Uint8Array(gunzipSync(readFileSync('public/woodland.vl')))
  assert.equal(data.byteLength, woodlandBytes)
  const stand = decodeWoodland(data.buffer)
  assert.throws(() => decodeWoodland(data.subarray(1)))
  assert.equal(stand(-15000.01, 0), -1)
  assert.equal(stand(6504, 0), -1)
  assert.equal(stand(-14996, -9596), data[0])
  const i = data.findIndex((v, i) => i > 400000 && (v & 7) > 4)
  assert(i > 0)
  assert.equal(stand((i % 2688) * 8 - 14996, Math.floor(i / 2688) * 8 - 9596), data[i])
  assert(crownShade(0, data[i]) > 0)
  for (let byte = 0; byte < 256; byte++) assert.equal(crownShade(2, byte), 0)
  assert.equal(crownShade(0.5, -1), 0.5)
})
