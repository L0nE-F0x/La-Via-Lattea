import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BufferAttribute, BufferGeometry } from 'three/webgpu'
import { kitPrint, printedGeometry } from '../src/equipment.js'
import { V } from '../src/geometry.js'
import { person } from '../src/people.js'
import { poleLength } from '../src/snowgear.js'
import { equipWalker, skiPair } from '../src/travelling-gear.js'

// Read just the original vertex streams. The GLB image decoder requires
// browser APIs and these tests run without a window or a GPU.
function deck(name) {
  const bytes = readFileSync('public/' + name + '.glb')
  const end = 20 + bytes.readUInt32LE(12)
  const model = JSON.parse(bytes.toString('utf8', 20, end))
  const source = new BufferGeometry()
  const primitive = model.meshes[0].primitives[0]
  for (const key of ['POSITION', 'NORMAL']) {
    const accessor = model.accessors[primitive.attributes[key]]
    const view = model.bufferViews[accessor.bufferView]
    const offset = bytes.byteOffset + end + 8 + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    source.setAttribute(
      key.toLowerCase(),
      new BufferAttribute(new Float32Array(bytes.buffer, offset, accessor.count * 3), 3),
    )
  }
  return source
}

test('all guest prints stay inside their atlas lane on the actual Meshy decks and share the vertex buffers', () => {
  assert.equal(kitPrint(0), null)
  for (const name of ['ski', 'snowboard', 'freestyle']) {
    const source = deck(name)
    const styles = new Set()
    const edgeColors = new Set()
    for (let id = 1; id <= 7; id++)
      for (let variant = 0; variant < 3; variant++) {
        const style = kitPrint(id, variant)
        const g = printedGeometry(source, style, name === 'ski')
        assert.strictEqual(printedGeometry(source, style, name === 'ski'), g)
        styles.add(g)
        edgeColors.add(g.attributes.color)
        assert.strictEqual(g.attributes.position, source.attributes.position)
        assert.strictEqual(g.attributes.normal, source.attributes.normal)
        const { uv } = g.attributes
        for (let i = 0; i < uv.count; i++) {
          assert.equal(Math.floor(uv.getX(i) * 8), style.slot)
          assert(uv.getY(i) > 0 && uv.getY(i) < 1)
        }
      }
    assert.equal(styles.size, 7)
    assert.equal(edgeColors.size, 1)
    assert(!source.attributes.uv)
  }
})

test('chair, piste and backpack keep a matched pair without modifying the lift boot pivots', () => {
  const colors = new Set()
  for (let outfit = 1; outfit <= 7; outfit++) {
    const chair = person('seat', outfit, 'lift')
    const skis = skiPair(chair.root, outfit)
    const skier = person('ski', outfit)
    const walker = person('walk', outfit, 'carry-ski')
    equipWalker(walker, 'ski', outfit)
    const color = skis[0].children[0].geometry.attributes.color
    const read = (attr) => V().fromBufferAttribute(attr, 0)
    colors.add(read(color).toArray().join('/'))
    for (const [i, ski] of skis.entries()) {
      const blade = ski.children[0]
      const boot = chair.limbs[i].shoe
      const piste = skier.limbs[i].shoe
      const pack = walker.root.getObjectByName(ski.name)
      assert.equal(blade.scale.x, piste.scale.x)
      assert.strictEqual(blade.geometry, pack.children[0].geometry)
      assert.deepEqual(read(color), read(piste.children[0].geometry.attributes.color))
      for (const stand of [1, 0.5, 0]) {
        chair.pose(0, 1, 0.52, 0, 0, 0, 1, true, {}, false, stand, 0, true)
        assert(Math.abs(boot.position.x - ski.position.x) < 1e-8)
        assert(Math.abs(boot.position.z - ski.position.z) < 0.025)
      }
    }
  }
  assert.equal(colors.size, 7)
})

test('each pole plants and releases at full length while boots edge together on the inclined ski frame', () => {
  const actor = person('ski', 3)
  const highs = [0, 0],
    lows = [1, 1]
  let yawMin = Infinity,
    yawMax = -Infinity
  for (let i = 0; i <= 180; i++) {
    const phase = (i * Math.PI) / 90
    actor.pose(0.6 * Math.sin(phase), phase, 0.92, 0, 0, 0, phase, false, { pitch: 0.41, roll: -0.33 })
    yawMin = Math.min(yawMin, actor.torso.rotation.y)
    yawMax = Math.max(yawMax, actor.torso.rotation.y)
    for (const [k, { hand, shoe }] of actor.limbs.entries()) {
      const tip = V(0, -poleLength, 0).applyQuaternion(hand.quaternion).add(hand.position)
      assert(Math.abs(hand.position.distanceTo(tip) - poleLength) < 1e-7)
      assert(tip.z < hand.position.z)
      assert(tip.y >= -0.037 && tip.y < 0.13)
      highs[k] = Math.max(highs[k], tip.y)
      lows[k] = Math.min(lows[k], tip.y)
      assert(Math.abs(shoe.rotation.z - (0.198 * 0.6 * Math.sin(phase)) / 0.7) < 1e-7)
      assert(shoe.position.y >= 0 && shoe.position.y < 0.013)
    }
  }
  assert(highs.every((y) => y > 0.052))
  assert(lows.every((y) => y < -0.034))
  assert(yawMax - yawMin > 0.15)
})

test('stopped skiers stay quiet and borrowed animation slots do not retain a previous turn', () => {
  const actor = person('ski', 5)
  const pose = (t, v, edge) => {
    actor.pose(edge, t, v, 0, 0, 0, 4)
    return actor.limbs.flatMap(({ shoe, hand }) => [...shoe.position, ...hand.position, ...hand.quaternion])
  }
  assert.deepEqual(pose(0, 0, 0), pose(2.3, 0, 0))
  const first = pose(1.47, 0.81, 0.37)
  assert.notDeepEqual(first, pose(3.6, 0.81, 0.37))
  pose(0.13, 0.32, -0.6)
  assert.deepEqual(first, pose(1.47, 0.81, 0.37))
})
