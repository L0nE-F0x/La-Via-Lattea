import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion } from 'three/webgpu'
import { V } from '../src/geometry.js'
import { motion, rideStep, tick } from '../src/motion.js'
import { carvePose } from '../src/riding.js'
import { person } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'

const position = (node) => node.getWorldPosition(V())
const rotation = (node) => node.getWorldQuaternion(new Quaternion())
const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' != ' + b)
const flat = { cant: 0, lean: 0, pressure: 0, brake: 0, transfer: 0 }

function pose(actor, lead, carve, { speed = 1, slip = 0, load = 0, grab = 0 } = {}) {
  actor.pose(0, 1, speed, grab, slip, load, 1, false, {}, false, 0, 0, false, 0, 0, lead, null, carve)
}

test('the uphill edge stays planted through a broadside stop in either stance', () => {
  const actor = person()
  const board = actor.root.getObjectByName('Snowboard')
  actor.root.position.set(3, 2, -7)
  for (const lead of [1, -1]) {
    actor.root.rotation.set(0.39, 0.77, -0.21, 'YXZ')
    if (lead < 0) actor.root.rotateY(Math.PI)
    for (const side of [1, -1]) {
      for (let step = 0; step <= 24; step++) {
        const brake = step / 24
        const cant = side * 0.83 * brake
        pose(
          actor,
          lead,
          { cant, lean: 0.79 * cant, pressure: brake, brake, transfer: 0 },
          {
            slip: lead * side * 1.31 * brake,
          },
        )
        const edge = V(side * 0.135, 0, 0)
        const opposite = actor.root.worldToLocal(board.localToWorld(edge.clone().negate()))
        near(board.localToWorld(edge.clone()).distanceTo(actor.root.localToWorld(edge)), 0)
        near(opposite.y, 0.27 * Math.abs(Math.sin(cant)))
        for (const [i, { shoe }] of actor.limbs.entries()) {
          const binding = bindingSide[i]
          const toes = new Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2 + binding.yaw)
          near(board.worldToLocal(position(shoe)).distanceTo(binding), 0)
          near(rotation(board).multiply(toes).angleTo(rotation(shoe)), 0)
        }
      }
    }
  }
})

test('pressure bends both knees while the hips load first the leading foot and then the trailing foot', () => {
  const actor = person()
  for (const lead of [1, -1]) {
    for (const side of [1, -1]) {
      const cant = side * 0.67
      const turn = { ...flat, cant, lean: 0.82 * cant }
      const extension = [Infinity, Infinity]
      for (let step = 0; step <= 8; step++) {
        pose(actor, lead, { ...turn, pressure: step / 8 })
        for (const [i, { thigh, shoe }] of actor.limbs.entries()) {
          const ankle = shoe.localToWorld(V(0, 0.117, 0))
          const span = position(thigh).distanceTo(ankle)
          assert(span < extension[i])
          extension[i] = span
        }
      }
      pose(actor, lead, { ...turn, pressure: 0.75, transfer: 1 })
      const entry = lead * actor.hips.position.x
      pose(actor, lead, { ...turn, pressure: 0.75, transfer: -1 })
      const finish = lead * actor.hips.position.x
      assert(entry < -0.1 && finish > 0.02)
    }
  }
})

test('linked turns exchange the low hand and keep the rider looking downhill into the stop', () => {
  const actor = person()
  for (const lead of [1, -1]) {
    for (const direction of [1, -1]) {
      const body = motion(0, 15)
      body.switch = lead < 0
      const edges = new Set()
      for (let step = 0; step < 540; step++) {
        const steer = step < 90 ? direction : step < 180 ? -direction : 0
        rideStep(body, tick, { dx: 0, dz: 0.28 }, steer, false, step >= 180)
        const carve = carvePose(body)
        pose(actor, lead, carve, {
          speed: body.groundSpeed / 12,
          slip: body.twist,
        })
        // Measure in the snow plane with the rotated nose along local +Z.
        const forward = V(-lead * Math.sin(body.slip), 0, lead * Math.cos(body.slip))
        assert(actor.helmet.getWorldDirection(V()).dot(forward) > 0.87)
        assert(position(actor.hips).y > 0.36)
        for (const { calf, hand } of actor.limbs) {
          assert(position(calf).y > 0.28)
          assert(hand.localToWorld(V(0, -0.17, 0)).y > 0.1)
        }
        if (Math.abs(carve.cant) < 0.68 || step >= 180) continue
        const side = Math.sign(carve.cant)
        edges.add(side)
        const [front, rear] = actor.limbs.map(({ hand }) => position(hand).y)
        assert(side * lead * (front - rear) > 0.2)
        const head = position(actor.helmet)
        const inclination = Math.atan2(head.x - side * 0.135, head.y)
        assert(Math.abs(inclination - carve.lean) < 0.16)
      }
      assert.equal(edges.size, 2)
      assert.equal(body.speed, 0)
      assert(Math.abs(body.slip) > 1.3)
    }
  }
})

test('a tucked rider can roll through flat without flipping an elbow or sweeping a glove through a knee', () => {
  const actor = person()
  for (const lead of [1, -1]) {
    for (const load of [0.88, 1]) {
      let previous
      for (let i = -100; i <= 100; i++) {
        const cant = i * 0.0083
        const pressure = Math.abs(i) / 100
        pose(actor, lead, { ...flat, cant, lean: 0.8 * cant, pressure }, { load, slip: lead * cant * 0.2 })
        for (const [j, { thigh, calf, upper, fore, hand }] of actor.limbs.entries()) {
          near(thigh.scale.y, 0.434)
          near(calf.scale.y, 0.422)
          near(upper.scale.y, 0.321)
          near(fore.scale.y, 0.283)
          const glove = hand.localToWorld(V(0, -0.095, 0.012))
          assert(glove.distanceTo(position(calf)) > 0.165)
          if (previous) assert(fore.position.distanceTo(previous[j]) < 0.02)
        }
        previous = actor.limbs.map(({ fore }) => fore.position.clone())
      }
    }
  }
})

test('releasing the edge restores the centered deck and both airborne grab targets', () => {
  const actor = person()
  for (const grab of [-1, 1]) {
    pose(actor, 1, { ...flat, cant: 0.7, lean: 0.58, pressure: 0.85 })
    pose(actor, 1, flat, { load: 0.5, grab })
    const hand = actor.limbs[grab < 0 ? 0 : 1].hand
    near(actor.frame.position.length(), 0)
    near(actor.frame.rotation.z, 0)
    near(hand.position.distanceTo(V(grab * 0.054, 0.182, grab * 0.134)), 0)
  }
})
