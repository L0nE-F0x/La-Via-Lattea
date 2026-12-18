import assert from 'node:assert/strict'
import test from 'node:test'
import { V } from '../src/geometry.js'
import { motion, tick, rideStep } from '../src/motion.js'
import { carvePose, flex, fallStep, wipeout } from '../src/riding.js'
import { person } from '../src/people.js'
import { skiFall } from '../src/guest-fall.js'
import { poleLength } from '../src/snowgear.js'

const position = (n) => n.getWorldPosition(V())
function pose(actor, rider, seconds) {
  actor.pose(
    -rider.edge * 0.7,
    seconds * 3,
    1,
    rider.grasp,
    rider.twist,
    rider.compression,
    seconds,
    false,
    {},
    false,
    0,
    0,
    0,
    0,
    0,
    1,
    { skis: true, stroke: rider.stroke, push: rider.push },
    carvePose(rider),
  )
}
test('a ski tuck clears the goggles and draws the elbows in while both poles trail the hands', () => {
  const actor = person('ski')
  const rider = Object.assign(motion(0, 22), { skis: true })
  const flat = { dx: 0, dz: 0 }
  pose(actor, rider, 0)
  const high = position(actor.helmet).y
  for (let step = 0; step < 490; step++) {
    const steer = step < 165 ? 0 : step < 255 ? 1 : step < 345 ? -1 : 0
    rideStep(rider, tick, flat, steer, true, step > 370)
    flex(rider, 0, step * tick, tick)
    pose(actor, rider, step * tick)
    const head = position(actor.helmet)
    for (const { hand, upper, calf } of actor.limbs) {
      const wrist = position(hand)
      const tip = hand.localToWorld(V(0, -poleLength, 0))
      assert(wrist.distanceTo(head) > 0.225)
      assert(wrist.distanceTo(position(upper)) <= 0.595)
      assert(wrist.distanceTo(position(calf)) > 0.12)
      assert(tip.z < wrist.z && tip.y >= -0.039)
      if (step === 160) {
        assert(high - head.y > 0.38)
        assert(wrist.z > head.z + 0.18 && Math.abs(wrist.x) < 0.14)
        assert(tip.y > 0.32)
      }
    }
  }
})

test('either ski can be grabbed near the binding without stretching an arm early in flight', () => {
  const actor = person('ski')
  for (const side of [-1, 1]) {
    const rider = Object.assign(motion(0, 18), { skis: true, grasp: side })
    for (let i = 0; i <= 45; i++) {
      rider.lift = i * 0.025
      rider.compression = 0.1 + 0.64 * Math.min(1, rider.lift)
      pose(actor, rider, i * tick)
      const { hand, upper, shoe } = actor.limbs.find((l) => l.s === side)
      const glove = position(hand)
      assert(glove.distanceTo(position(upper)) < 0.595)
      if (rider.lift > 1) {
        const edge = shoe.localToWorld(V(0.05, -0.018, 0.227))
        assert(glove.distanceTo(edge) < 0.05)
      }
    }
  }
})

test('a skier keeps both blades attached through the slide and stands up with a finite pose', () => {
  const actor = person('ski')
  const rider = Object.assign(motion(0, 20), { skis: true })
  const fall = wipeout(rider, { kind: 'tree', nx: 0.6, nz: -0.8 }, 17)
  for (let i = 0; i < 420; i++) {
    fallStep(fall, tick, { dx: 0.1, dz: 0.2 })
    actor.root.position.set(0, 0, 0)
    actor.root.rotation.set(0, 0, 0)
    pose(actor, rider, i * tick)
    skiFall(actor, fall)
    for (const { shoe, hand } of actor.limbs) {
      assert(shoe.children[0].visible)
      assert(Number.isFinite(position(shoe.children[0]).length()))
      assert(Number.isFinite(position(hand).length()))
    }
    if (i === 120) assert(position(actor.helmet).y < 0.65)
  }
  assert(position(actor.helmet).y > 1.25)
})
