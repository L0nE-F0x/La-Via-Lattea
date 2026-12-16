import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshBasicMaterial } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { V } from '../src/geometry.js'
import { person } from '../src/people.js'
import { skinSuit } from '../src/wardrobe.js'

const loader = new GLTFLoader().register(() => ({
  name: 'geometry',
  loadMaterial: async () => new MeshBasicMaterial(),
}))
async function asset(name) {
  return (await loader.parseAsync(Uint8Array.from(readFileSync('public/' + name + '.glb')).buffer, '')).scene
}
const guests = await asset('guests')
const outfits = new Map()
for (const name of ['rider', 'shell', 'anorak', 'puffer']) {
  outfits.set(name, (await asset(name)).children[0])
  if (name !== 'rider')
    outfits.set('distant-' + name, guests.getObjectByName(name[0].toUpperCase() + name.slice(1)))
}

test('every Meshy cut and crowd mesh keeps normalized weights on its side of the inseam', () => {
  const actor = person('walk', 1, 'sample')
  for (const [style, mesh] of outfits) {
    const skin = skinSuit(mesh, style, 1, actor)
    const { position, normal, skinWeight, skinIndex } = skin.geometry.attributes
    const source = mesh.geometry.attributes.position
    assert.notEqual(position, source)
    for (let i = 0; i < position.count; i++) {
      const y = source.getY(i),
        x = source.getX(i)
      if (normal) assert(Math.abs(V().fromBufferAttribute(normal, i).length() - 1) < 1e-4)
      let total = 0
      for (let j = 0; j < 4; j++) {
        const w = skinWeight.getComponent(i, j)
        if (!w) continue
        assert(w > 0 && w <= 1)
        total += w
        const bone = skin.skeleton.bones[skinIndex.getComponent(i, j)]
        assert(bone)
        if (y >= 0.92) assert(!/^(Hip|Thigh|Knee|Shin|Seat)/.test(bone.name))
        if (y < 0.92) assert(!bone.name.endsWith(x < 0 ? '.L' : '.R'))
        if (y > 1.5 && Math.abs(x) < 0.1) assert.equal(bone, actor.torso)
      }
      assert(Math.abs(total - 1) < 1e-6, style)
    }
  }
})

const chair = { t: 7, exitAge: -12, lane: 1 }
const poses = [
  ['walk', 0, 0, 0.85],
  ['walk', 0, 0.9, 1],
  ['walk', 0, 2, 1],
  ['ski', -0.92, 1, 0.94],
  ['ski', 0.75, 3, 0.65],
  ['board'],
  ['board', 1, 2, 1, 0, 0.3, 1],
  ['board', -0.84, 1, 1, 0, 0.7, 1],
  ['board', -0.8, 3, 1, -1, 0.4, 0.4],
  ['board', 1, 2.6, 1, 1, 0, 0.4],
  ['seat', 0, 0, 0, 0, 0, 0, 0, true],
  ['seat', 0, 0, 0, 0, 0, 0, 0, true, {}, false, 0.6],
  ['seat', 0, 0, 0, 0, 0, 0, 7, true, {}, false, 0, 0, false, 0, 0, 1, { chair }],
]

test('bent suits keep their waist, cuff and elbow volume through walks, pole plants, grabs and lifts', () => {
  const actors = poses.map(([kind, ...args]) => {
    const actor = person(kind, 0, 'sample')
    actor.pose(...args)
    actor.root.updateMatrixWorld()
    return actor
  })
  for (const [style, mesh] of outfits) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const original = Array.from({ length: position.count }, (_, i) => V().fromBufferAttribute(position, i))
    const width = (xs) => Math.max(...xs) - Math.min(...xs)
    const waist = original.map((v, i) => [v, i]).filter(([v]) => v.y > 0.947 && v.y < 1.017)
    const rest = width(waist.map(([v]) => v.x))
    const edges = []
    for (let i = 0; i < index.count; i++) {
      const a = index.getX(i),
        b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
      const length = original[a].distanceTo(original[b])
      if (length > 0.0001) edges.push([a, b, length])
    }
    for (const [n, actor] of actors.entries()) {
      const name = style + ' ' + poses[n][0] + ' ' + n
      const skin = skinSuit(mesh, style, 1, actor)
      const { position: fitted } = skin.geometry.attributes
      const now = original.map((_, i) => skin.getVertexPosition(i, V()))
      const axis = V(1, 0, 0)
        .transformDirection(actor.torso.matrixWorld)
        .add(V(1, 0, 0).transformDirection(actor.hips.matrixWorld))
        .normalize()
      const ratio = width(waist.map(([, i]) => now[i].dot(axis))) / rest
      let max = 0,
        strain = 0
      for (const [a, b, length] of edges) {
        const r = now[a].distanceTo(now[b]) / length
        max = Math.max(max, r)
        if (r < 0.25 || r > 3) strain++
      }
      let radial = 1
      for (const { s, calf, fore, hand } of actor.limbs) {
        const knee = calf.getWorldPosition(V()),
          elbow = fore.getWorldPosition(V())
        const glove = hand.getWorldPosition(V())
        for (let i = 0; i < fitted.count; i++) {
          const v = V().fromBufferAttribute(fitted, i)
          if (v.y > 1.11 && v.x * s > 0.775) assert(now[i].distanceTo(glove) < 0.135)
          if (v.y > 1.11 && Math.abs(v.x * s - 0.504) < 0.009)
            radial = Math.min(radial, now[i].distanceTo(elbow) / v.distanceTo(V(0.504 * s, 1.349, 0)))
          if (v.x * s > 0 && Math.abs(v.y - 0.506) < 0.009)
            radial = Math.min(radial, now[i].distanceTo(knee) / v.distanceTo(V(0.099 * s, 0.506, 0)))
        }
      }
      assert(ratio >= 0.95, name + ' waist width ' + ratio)
      assert(radial >= 0.92, name + ' bent ring radius ' + radial)
      assert(max < 3, name + ' edge stretch ' + max)
      assert(strain / edges.length < 0.004, name + ' collapsed edges ' + strain)
    }
  }
})

test('raising and turning a hand carries the sleeve across vertical without flipping or moving the grip', () => {
  const actor = person('ski', 2, 'sample')
  const skin = skinSuit(outfits.get('shell'), 'shell', 2, actor)
  const { upper, fore, hand } = actor.limbs[1]
  const bone = (name) => skin.skeleton.bones.find((b) => b.name === name + '.L')
  const cuff = bone('Cuff'),
    sleeve = bone('Forearm')
  upper.quaternion.setFromUnitVectors(V(0, -1, 0), V(0.8, -0.6, 0))
  hand.quaternion.identity()
  let beforeVertical
  for (const [x, z] of [
    [0.0001, 0],
    [0, 0.0001],
  ]) {
    fore.quaternion.setFromUnitVectors(V(0, -1, 0), V(x, 1, z).normalize())
    actor.root.updateMatrixWorld()
    if (!z) beforeVertical = cuff.quaternion.clone()
    else assert(cuff.quaternion.angleTo(beforeVertical) < 0.002)
  }
  const wrist = hand.position.clone()
  const before = cuff.quaternion.clone(),
    beforeSleeve = sleeve.quaternion.clone()
  hand.rotateY(0.9)
  actor.root.updateMatrixWorld()
  const roll = cuff.quaternion.angleTo(before)
  const partial = sleeve.quaternion.angleTo(beforeSleeve)
  assert(roll > partial && partial > 0.05 && roll < 0.8)
  assert(hand.position.equals(wrist))
})
