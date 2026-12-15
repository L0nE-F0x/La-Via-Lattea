import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three/webgpu'
import { V } from '../src/geometry.js'
import { publishBody, delayJourney } from '../src/guest-contacts.js'
import { recoverGuest } from '../src/guest-fall.js'
import { person } from '../src/people.js'
import { poleLength } from '../src/snowgear.js'
import { wipeoutEffects } from '../src/wipeout-effects.js'

function impact(kind, side) {
  const guest = { kind, outfit: 3, started: 0 }
  publishBody(guest, { x: 0, z: 0, yaw: 0, speed: 8 }, 0).hit(-side * 9, 13)
  return guest
}

function pose(actor, guest, age) {
  delayJourney(guest, age)
  actor.root.position.set(0, 0.042, 0)
  actor.root.rotation.set(0, 0, 0, 'YXZ')
  actor.pose(0, 0.2, 0.67 * (guest.fall?.pace ?? 1), 0, 0, 0, age)
  recoverGuest(actor, guest.kind, guest.fall, 0, 0)
  actor.root.updateMatrixWorld()
}

test('skier impacts vary in direction, preserve the same motion through pool swaps and keep the poles on snow', () => {
  const actors = [person('ski', 3), person('ski', 3)]
  const poses = new Set()
  let previous
  for (let hit = 0; hit < 20; hit++) {
    const guest = impact('ski', hit % 2 ? -1 : 1)
    const actor = actors[0]
    pose(actor, guest, 0.16)
    const motion = guest.fall.motion
    assert.notEqual(previous, motion.sweep)
    previous = motion.sweep
    for (let frame = 5; frame <= 97; frame++) {
      const t = frame / 30
      pose(actor, guest, t)
      assert.equal(guest.fall.motion, motion)
      for (const { upper, fore, thigh, calf, hand, shoe } of actor.limbs) {
        assert.equal(shoe.children[0].visible, false)
        assert(hand.localToWorld(V(0, -poleLength, 0)).y > -0.005)
        for (const [part, length] of [
          [upper, 0.321],
          [fore, 0.283],
          [thigh, 0.434],
          [calf, 0.422],
        ])
          assert(Math.abs(part.scale.y - length) < 0.001)
      }
      if (frame === 40) {
        poses.add(
          actor.root.quaternion
            .toArray()
            .map((v) => v.toFixed(2))
            .join(),
        )
        pose(actors[1], guest, t)
        assert.deepEqual(actors[1].root.matrixWorld, actor.root.matrixWorld)
        assert.deepEqual(actors[1].limbs[0].hand.matrixWorld, actor.limbs[0].hand.matrixWorld)
      }
    }
    pose(actor, guest, 3.3)
    assert(actor.limbs.every(({ shoe }) => shoe.children[0].visible))
  }
  assert(poses.size > 4)
})

test('the snowboard stays attached and both boots remain locked throughout a guest slide', () => {
  const rider = person('board', 2)
  const board = rider.root.getObjectByName('Snowboard')
  const foot = () => rider.limbs.map(({ shoe }) => board.worldToLocal(shoe.getWorldPosition(V())))
  const bindings = foot()
  for (const side of [-1, 1]) {
    const guest = impact('board', side)
    for (let i = 0; i <= 90; i++) {
      pose(rider, guest, i / 30)
      assert(board.visible)
      foot().forEach((p, j) => assert(p.distanceTo(bindings[j]) < 1e-6))
    }
  }
})

test('either ski can take the higher arc and each release varies the spin and forward travel', () => {
  const scene = new Scene()
  const fx = wipeoutEffects(scene, { height: () => 0 })
  const left = scene.getObjectByName('LeadSki')
  const right = scene.getObjectByName('RearSki')
  const sides = new Set(),
    spins = new Set(),
    distances = new Set()
  for (let i = 0; i < 10; i++) {
    fx.burst([0, 0], 0, 17, 'ski')
    fx.update(0.41)
    assert(left.position.x < -0.9 && right.position.x > 0.9)
    sides.add(Math.sign(left.position.y - right.position.y))
    spins.add(left.quaternion.angleTo(right.quaternion).toFixed(2))
    distances.add(left.position.z.toFixed(2))
  }
  assert.equal(sides.size, 2)
  assert(spins.size > 6 && distances.size > 6)
})
