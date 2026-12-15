import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion } from 'three/webgpu'
import { bindingChange } from '../src/bindings.js'
import { V } from '../src/geometry.js'
import { liftBoard, person } from '../src/people.js'
import { bindingSide, ratchet } from '../src/snowgear.js'

const position = (node) => node.getWorldPosition(V())
const rotation = (node) => node.getWorldQuaternion(new Quaternion())
const deck = (actor) => actor.root.getObjectByName('Snowboard')
const local = (actor, node) => deck(actor).worldToLocal(position(node))
const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' != ' + b)

function pose(actor, skating, rise = 0) {
  actor.pose(0, 0, 0.17, 0, 0, 0, 1.2, !!rise, {}, false, rise, 0, 0, 0, 0, 1, skating)
}

function planted(actor, index) {
  const binding = bindingSide[index]
  const boot = actor.limbs[index].shoe
  near(local(actor, boot).distanceTo(binding), 0)
  const toes = deck(actor)
    .worldToLocal(boot.localToWorld(V(0, 0, 1)))
    .sub(binding)
  near(toes.distanceTo(V(Math.cos(binding.yaw), 0, -Math.sin(binding.yaw))), 0)
}

test('a push leaves the deck, drives only on snow, then settles between the bindings', () => {
  const rider = person('board')
  rider.root.rotation.set(0.21, 0.83, -0.06, 'YXZ')
  const [front, rear] = rider.limbs
  const boot = [],
    glove = []
  for (let i = 0; i <= 100; i++) {
    pose(rider, { loose: 1, push: 1, stroke: i / 100 })
    planted(rider, 0)
    const foot = local(rider, rear.shoe)
    boot.push(foot)
    glove.push(local(rider, rear.hand))
    if (i >= 22 && i <= 56) {
      near(foot.y, 0)
      assert(foot.x > 0.28)
      assert(foot.z < boot[i - 1].z)
    }
    assert(position(front.calf).distanceTo(position(rear.calf)) > 0.19)
    for (const { thigh, calf, upper, fore } of rider.limbs) {
      near(thigh.scale.y, 0.434)
      near(calf.scale.y, 0.422)
      near(upper.scale.y, 0.321)
      near(fore.scale.y, 0.283)
    }
  }
  near(boot[0].y, 0.036)
  assert(Math.abs(boot[0].z) < 0.1)
  near(boot[0].distanceTo(boot[100]), 0)
  assert(boot[11].y > 0.14 && boot[76].y > 0.14)
  assert(boot[22].z - boot[56].z > 0.62)
  assert(glove[56].z - glove[22].z > 0.36)
})

test('braking during a stroke brings the boot alongside the board without crossing the knees', () => {
  const rider = person('board')
  const [front, rear] = rider.limbs
  for (const stroke of [0.22, 0.39, 0.56, 0.75]) {
    for (let i = 0; i <= 20; i++) {
      pose(rider, { loose: 1, push: 1, stroke, stand: i / 20 })
      assert(position(front.calf).distanceTo(position(rear.calf)) > 0.19)
      near(rear.calf.scale.y, 0.422)
    }
    near(local(rider, rear.shoe).distanceTo(V(0.288, 0, 0.388)), 0)
  }
})

test('the rear boot seats before fastening, the glove follows each ratchet and release reverses the motion', () => {
  const rider = person('board')
  const gear = rider.root.getObjectByName('Bindings')
  const { shoe, hand } = rider.limbs[1]
  for (const fastening of [true, false]) {
    const change = fastening ? bindingChange('skate', 'ride') : bindingChange('ride', 'skate')
    const sequence = new Set()
    let peak = 0
    for (let frame = 0; frame < 240; frame++) {
      const done = change.step(1 / 120, 0)
      pose(rider, change.pose())
      planted(rider, 0)
      peak = Math.max(peak, local(rider, shoe).y)
      const [toe, ankle, frontToe, frontAnkle] = gear.morphTargetInfluences
      near(frontToe + frontAnkle, 0)
      if (ankle < 1) planted(rider, 1)
      for (const [atToe, open] of [
        [true, toe],
        [false, ankle],
      ]) {
        if (open < 0.22 || open > 0.78) continue
        sequence.add(atToe ? 'toe' : 'ankle')
        const buckle = ratchet(atToe, open)
        buckle.y += 0.02
        const finger = hand.localToWorld(V(-0.029, -0.163, 0))
        assert(shoe.localToWorld(buckle).distanceTo(finger) < 0.021)
        assert(rider.helmet.getWorldDirection(V()).y < -0.89)
      }
      if (done) break
    }
    assert.deepEqual([...sequence], fastening ? ['ankle', 'toe'] : ['toe', 'ankle'])
    assert(peak > 0.17)
    if (fastening) planted(rider, 1)
    else near(local(rider, shoe).y, 0.036)
  }
})

test('surface pickup matches the queue and the last unloading pose matches the rider on a banked exit', () => {
  const seat = person('seat')
  const board = liftBoard()
  seat.root.add(board)
  seat.root.position.set(3, 2, -7)
  seat.root.rotation.set(0.13, -1.39, 0.08, 'YXZ')
  const rider = person('board')
  const queue = person('seat')
  queue.root.add(liftBoard())
  queue.root.position.copy(seat.root.position)
  queue.root.quaternion.copy(seat.root.quaternion)
  pose(queue, null, 1)
  for (const [other, stand] of [
    [queue, 1],
    [rider, 0],
  ]) {
    pose(seat, { loose: 1, stand }, 1)
    if (other === rider) {
      rider.root.position.copy(position(board))
      rider.root.quaternion.copy(rotation(board))
      pose(rider, { loose: 1 })
    }
    planted(seat, 0)
    for (const key of ['hips', 'torso', 'helmet']) {
      near(position(seat[key]).distanceTo(position(other[key])), 0)
      near(rotation(seat[key]).angleTo(rotation(other[key])), 0)
    }
    for (const i of [0, 1]) {
      for (const key of ['thigh', 'calf', 'shoe', 'upper', 'fore', 'hand']) {
        const a = seat.limbs[i][key],
          b = other.limbs[i][key]
        near(position(a).distanceTo(position(b)), 0)
        near(rotation(a).angleTo(rotation(b)), 0)
      }
    }
  }
})

test('stepping off releases the front boot and a new ride resets all straps without altering guests', () => {
  const rider = person('board')
  const gear = rider.root.getObjectByName('Bindings')
  const finish = { loose: 1, bend: 1 }
  pose(rider, finish)
  assert.deepEqual(gear.morphTargetInfluences, [1, 1, 1, 1])
  pose(rider, null)
  assert.deepEqual(gear.morphTargetInfluences, [0, 0, 0, 0])
  const guest = person('board', 3)
  pose(guest, finish)
  for (const actor of [rider, guest]) {
    planted(actor, 0)
    planted(actor, 1)
  }
  assert(!guest.root.getObjectByName('Bindings').morphTargetInfluences)
})
