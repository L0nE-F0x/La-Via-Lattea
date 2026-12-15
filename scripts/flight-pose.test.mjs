import assert from 'node:assert/strict'
import test from 'node:test'
import { V } from '../src/geometry.js'
import { person } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'

const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' != ' + b)
const span = ({ limbs }) => limbs[0].hand.position.distanceTo(limbs[1].hand.position)

function pose(rider, lead, { load = 0.69, grab = 0, slip = 0, time = 1, ...motion } = {}) {
  const carve = { cant: 0, lean: 0, pressure: 0, brake: 0, transfer: 0, ...motion }
  rider.pose(0, 1, 1, grab, slip, load, time, false, {}, false, 0, 0, false, 0, 0, lead, null, carve)
}

test('winding loads the tail while the rider keeps sight of the takeoff in either stance', () => {
  const rider = person()
  for (const lead of [-1, 1]) {
    pose(rider, lead, { load: 1 })
    const hips = rider.hips.position.clone()
    const yaw = rider.torso.rotation.y
    for (const wind of [-1, 1]) {
      pose(rider, lead, { wind, load: 1 })
      assert(lead * (rider.hips.position.x - hips.x) > 0.04)
      assert(rider.hips.position.y < hips.y)
      assert(wind * (rider.torso.rotation.y - yaw) < -0.2)
      assert(lead * rider.helmet.getWorldDirection(V()).z > 0.88)
    }
  }
})

test('tucking brings the knees up and arms in while the eyes lead the rotation', () => {
  const rider = person()
  // At a quarter turn both feet are the same distance down the run.
  pose(rider, 0)
  const reach = span(rider)
  const height = rider.hips.position.y
  for (const rotation of [-1, 1]) {
    pose(rider, 0, { float: 1, rotation })
    const gaze = rider.helmet.getWorldDirection(V())
    assert(gaze.y < -0.15 && rotation * gaze.z < -0.3)
    assert(span(rider) < reach - 0.2)
    assert(rider.hips.position.y < height - 0.06)
    assert(rider.torso.rotation.y * rotation > 0.15)
  }
})

test('both grabs reach the edge through a full spin with bound boots and constant limb lengths', () => {
  const rider = person()
  const board = rider.root.getObjectByName('Snowboard')
  for (const grab of [-1, 1]) {
    for (const rotation of [-1, 1]) {
      for (let step = 0; step <= 72; step++) {
        const angle = (step * Math.PI * rotation) / 36
        rider.root.rotation.set(0.32, 0.49, -0.18, 'YXZ')
        rider.root.rotateY(angle)
        const lead = Math.cos(angle)
        pose(rider, lead, { float: 1, rotation, grab })
        if (step % 36 === 0) {
          const gaze = rider.helmet
            .getWorldDirection(V())
            .applyQuaternion(rider.root.quaternion.clone().invert())
          assert(gaze.y < 0 && lead * gaze.z > 0.4)
        }
        for (const [i, { s, shoe, thigh, calf, upper, fore, hand }] of rider.limbs.entries()) {
          const seat = bindingSide[i]
          const toes = board.worldToLocal(shoe.localToWorld(V(0, 0, 1))).sub(seat)
          near(board.worldToLocal(shoe.getWorldPosition(V())).distanceTo(seat), 0)
          near(toes.distanceTo(V(Math.cos(seat.yaw), 0, -Math.sin(seat.yaw))), 0)
          near(thigh.scale.y, 0.434)
          near(calf.scale.y, 0.422)
          near(upper.scale.y, 0.321)
          near(fore.scale.y, 0.283)
          if (s === grab) {
            // Middle fingertip on the top sheet beside the steel edge.
            const finger = board.worldToLocal(hand.localToWorld(V(-0.029 * s, -0.171, 0.026)))
            assert(Math.abs(finger.x - s * 0.135) < 0.015)
            assert(Math.abs(finger.y) < 0.018 && Math.abs(finger.z) < 0.1)
          } else assert(hand.position.y > 0.8)
        }
      }
    }
  }
})

test('a late press sweeps each glove clear of the knees in regular and switch', () => {
  const rider = person()
  for (const lead of [-1, 1]) {
    for (const rotation of [-1, 1]) {
      for (const grab of [-1, 1]) {
        pose(rider, lead, { float: 1, rotation, time: 0 })
        const last = rider.limbs.map(({ hand }) => hand.position.clone())
        for (let frame = 1; frame <= 24; frame++) {
          pose(rider, lead, { float: 1, rotation, grab, time: frame / 120 })
          for (const [i, { hand, calf }] of rider.limbs.entries()) {
            const glove = hand.localToWorld(V(0, -0.095, 0.012))
            assert(glove.distanceTo(calf.getWorldPosition(V())) > 0.15)
            assert(hand.position.distanceTo(last[i]) < 0.15)
            last[i].copy(hand.position)
          }
        }
      }
    }
  }
})

test('a skid counters the leftover yaw and eases back to the same braking pose', () => {
  const rider = person()
  for (const lead of [-1, 1]) {
    for (const save of [-1, 1]) {
      const cant = save * lead * 0.65
      const brake = { cant, lean: 0.8 * cant, brake: 1, pressure: 0.8, slip: save * 1.2 }
      pose(rider, lead, brake)
      const height = rider.hips.position.y
      const yaw = rider.torso.rotation.y
      const hands = rider.limbs.map(({ hand }) => hand.position.clone())
      pose(rider, lead, { ...brake, absorb: 1, save })
      assert(rider.hips.position.y < height - 0.06)
      assert((rider.torso.rotation.y - yaw) * save < -0.15)
      for (const { hand } of rider.limbs) assert(hand.localToWorld(V(0, -0.17, 0)).y > 0.1)
      pose(rider, lead, { ...brake, wind: 0, rotation: 0, float: 0, absorb: 0, save: 0 })
      near(rider.hips.position.y, height)
      near(rider.torso.rotation.y, yaw)
      rider.limbs.forEach(({ hand }, i) => near(hand.position.distanceTo(hands[i]), 0))
    }
  }
})
