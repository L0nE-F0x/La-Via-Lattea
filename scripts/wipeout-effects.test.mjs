import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Vector3 } from 'three/webgpu'
import { wipeoutEffects } from '../src/wipeout-effects.js'

function setup(height = () => 0) {
  const scene = new Scene()
  const fx = wipeoutEffects(scene, { height })
  const part = (name) => scene.getObjectByName(name)
  const skis = [part('LeadSki'), part('RearSki')]
  const soft = [part('Beanie'), part('LeftGlove'), part('RightGlove')]
  return { fx, part, skis, soft, root: part('Wipeout') }
}

test('a skier hit launches independent skis with bindings and a fan of snow', () => {
  const { fx, skis, soft, part } = setup()
  fx.burst([0, 0], 0, 18, 'ski')
  assert(part('PowderCloud').count > 0)
  assert(skis.every((s) => s.visible && s.children.length >= 2))
  const [a, b] = skis
  fx.update(0.42)
  assert(part('SnowClumps').count > 100)
  assert(a.position.x < -1 && b.position.x > 1)
  assert(Math.abs(a.position.y - b.position.y) > 0.2)
  assert(a.quaternion.angleTo(b.quaternion) > 0.5)
  assert(soft.every((obj) => obj.visible && obj.position.y > 1))
  fx.update(2.03)
  for (const piece of [...skis, ...soft]) {
    assert(piece.position.y < 0.29)
    assert(piece.position.y > -0.01)
  }
})

test('a caught edge throws a low fan of snow and leaves all equipment attached', () => {
  const { fx, skis, soft, part } = setup()
  fx.burst([0, 0], 0, 14, 'ski')
  fx.update(0.2)
  fx.burst([0, 0], 0, 14, 'edge')
  fx.update(0.23)
  assert([...skis, ...soft].every((piece) => !piece.visible))
  assert(part('SnowClumps').count > 0)
  const mist = part('PowderCloud').count
  assert(mist > 0 && mist <= 18)
})

test('ski tips stay above a rolling, banked piste even at 20 frames per second', () => {
  const H = (x, z) => 1500 + 0.28 * x - 0.46 * z + 0.1 * Math.sin(x * 1.4)
  const { fx, skis } = setup(H)
  const point = new Vector3()
  for (const yaw of [0, 1.3, -0.7, Math.PI]) {
    fx.burst([-1200, 320], yaw, 17, 'ski')
    for (let i = 0; i < 54; i++) {
      fx.update(1 / 20)
      for (const ski of skis)
        for (const [y, z] of [
          [0.027, -0.784],
          [0.084, 0.79],
          [0.03, 0],
        ]) {
          point.set(0, y, z).applyQuaternion(ski.quaternion).add(ski.position)
          assert(point.y >= H(point.x, point.z))
        }
    }
  }
})

test('other collisions scatter soft gear only and reuse buffers across bursts and resets', () => {
  const { fx, root, skis, soft, part } = setup()
  const cloud = part('PowderCloud'),
    snow = part('SnowClumps')
  const identity = () => {
    const ids = []
    root.traverse((obj) => ids.push(obj.id, obj.geometry?.id, obj.material?.id, obj.instanceMatrix?.array))
    return ids
  }
  const before = identity()
  fx.burst([-12, 4], 2, 12, 'ski')
  fx.update(0.4)
  for (const kind of ['tree', 'rock', 'board', 'walk', 'obstacle']) {
    fx.burst([25, 62], 1.4, 9, kind)
    fx.update(0.12)
    assert(root.visible && soft.every((obj) => obj.visible))
    assert(skis.every((obj) => !obj.visible))
    assert(cloud.count && snow.count)
    assert(snow.instanceMatrix.array[12] > 22)
    fx.update(3)
    assert(!root.visible && !cloud.count && !snow.count)
  }
  fx.burst([0, 0], 0, 20, 'ski')
  fx.clear()
  fx.update(0.2)
  assert(!root.visible && !cloud.count && !snow.count)
  identity().forEach((id, i) => assert.equal(id, before[i]))
})
