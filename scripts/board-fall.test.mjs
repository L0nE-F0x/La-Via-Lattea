import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { MeshBasicMaterial } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { groundFall, poseBoardFall } from '../src/board-fall.js'
import { V } from '../src/geometry.js'
import { motion, tick } from '../src/motion.js'
import { person } from '../src/people.js'
import { boardSlope, fallImpactTime, fallStep, wipeout } from '../src/riding.js'
import { bindingSide } from '../src/snowgear.js'
import { skinSuit } from '../src/wardrobe.js'

const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' != ' + b)
const point = (object) => object.getWorldPosition(V())

function draw(actor, fall, slope = { dx: 0, dz: 0 }) {
  const { age, lead, tilt, boardYaw } = fall
  const { pitch, roll } = boardSlope(slope, boardYaw)
  actor.root.position.set(0, 0, 0)
  actor.root.rotation.set(pitch, boardYaw, roll, 'YXZ')
  actor.pose(0, age * 3, 0, 0, 0, tilt, age, false, {}, false, 0, 0, false, 0, 0, lead)
  const angle = poseBoardFall(actor, fall)
  actor.root.updateMatrixWorld()
  return angle
}

test('both bindings and all four limb chains stay connected through a rotating fall on a bank', () => {
  const rider = person()
  const board = rider.root.getObjectByName('Snowboard')
  const slope = { dx: 0.34, dz: 0.25 }
  const normal = V(slope.dx, 1, slope.dz).normalize()
  for (const lead of [-1, 1]) {
    for (const side of [-1, 1]) {
      const m = motion(0, 14)
      m.switch = lead < 0
      m.skidAngle = side * lead * 1.4
      const fall = wipeout(m, { kind: 'edge' }, 14)
      const last = new Map()
      while (!fallStep(fall, tick, slope)) {
        assert(fall.age < 5)
        assert(draw(rider, fall, slope) * side > 0)
        assert(point(rider.helmet).dot(normal) > 0.18)
        for (const [i, { shoe, thigh, calf, upper, fore, hand }] of rider.limbs.entries()) {
          const seat = bindingSide[i]
          const toe = board.worldToLocal(shoe.localToWorld(V(0, 0, 1))).sub(seat)
          near(board.worldToLocal(point(shoe)).distanceTo(seat), 0)
          near(toe.distanceTo(V(Math.cos(seat.yaw), 0, -Math.sin(seat.yaw))), 0)
          near(point(thigh).distanceTo(point(calf)), 0.434)
          near(point(calf).distanceTo(shoe.localToWorld(V(0, 0.117, 0))), 0.422)
          near(point(upper).distanceTo(point(fore)), 0.321)
          near(point(fore).distanceTo(point(hand)), 0.283)
          for (const joint of [calf, fore, hand]) {
            const p = point(joint)
            if (last.has(joint)) assert(p.distanceTo(last.get(joint)) < 0.14)
            last.set(joint, p)
          }
        }
      }
      near(draw(rider, fall, slope), 0)
      near(rider.root.position.length(), 0)
    }
  }
})

test('the rising lip of the piste supports the uphill end of a fallen board', () => {
  const rider = person()
  const fall = wipeout(motion(0, 14), { kind: 'tree', nx: -1, nz: 0 }, 14)
  fallStep(fall, 0.85)
  fall.boardYaw = 0
  for (const side of [-1, 1]) {
    fall.side = side
    rider.root.position.set(0, 0, 0)
    rider.root.rotation.set(0, 0, 0)
    rider.pose(0, 0, 0, 0, 0, 1)
    const floor = (x, z) => Math.max(0, (z - 0.3) * 0.28)
    const { edge, body, gap } = groundFall(rider, fall, floor)
    const tip = rider.root.localToWorld(V(-side * 0.135, 0, 0.61))
    near(tip.y, floor(tip.x, tip.z))
    near(edge.y, tip.y)
    assert(gap > 0.06 && gap < 0.1)
    assert(Math.abs(body.x - edge.x) > 0.8)
  }
})

// Exercise the shipped vertices without decoding their textures in Node.
async function outfit(rider) {
  const loader = new GLTFLoader().register(() => ({
    name: 'geometry',
    loadMaterial: async () => new MeshBasicMaterial(),
  }))
  async function model(name) {
    const bytes = Uint8Array.from(readFileSync('public/' + name + '.glb'))
    return (await loader.parseAsync(bytes.buffer, '')).scene.children[0]
  }
  const suit = skinSuit(await model('rider'), 'rider', 0, rider)
  for (const joint of suit.skeleton.bones.slice(1)) joint.visible = false
  rider.helmet.clear().add(await model('alessio'))
  rider.root.getObjectByName('Snowboard').geometry = (await model('snowboard')).geometry
  const boot = await model('softboot')
  for (const { shoe } of rider.limbs) shoe.geometry = boot.geometry
  return [suit]
}

function clearance(mesh) {
  const v = V()
  let low = Infinity
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
    low = Math.min(low, v.y)
  }
  return low
}

for (const fitted of [false, true]) {
  test(
    (fitted ? 'fitted suit' : 'fallback rider') + ' takes the hit and braces before lifting off the snow',
    async () => {
      const rider = person()
      const clothes = fitted
        ? await outfit(rider)
        : [
            rider.torso.children.find((m) => m.isMesh),
            rider.hips,
            ...rider.limbs.flatMap(({ thigh, calf, upper, fore }) => [thigh, calf, upper, fore]),
          ]
      const deck = rider.root.getObjectByName('Snowboard')
      const gear = [deck, deck.getObjectByName('Bindings'), ...rider.limbs.map((l) => l.shoe)]
      for (const lead of [-1, 1]) {
        for (const side of [-1, 1]) {
          const m = motion(0, 19)
          m.switch = lead < 0
          const fall = wipeout(m, { kind: 'tree', nx: -side * lead, nz: 0 }, 19)
          const { rise } = fall
          const hit = fallImpactTime(fall.force)
          const front = rider.limbs.find((l) => l.s === -lead)
          const rear = rider.limbs.find((l) => l !== front)
          let glove, shoulder
          for (const age of [hit - 0.08, hit, hit + 0.09, 0.85, rise, rise + 0.15, rise + 0.63]) {
            fallStep(fall, age - fall.age)
            draw(rider, fall)
            const boardGap = Math.min(...gear.map(clearance))
            const fabricGap = Math.min(...clothes.map(clearance))
            const leadGap = clearance(front.hand)
            const rearGap = clearance(rear.hand)
            assert(Math.min(boardGap, fabricGap, leadGap, rearGap) > -0.015)
            assert(Math.min(...rider.helmet.children.map(clearance)) > 0.03)
            if (age === hit) assert(boardGap > 0.04 && fabricGap < 0.03)
            if (age >= 0.85 && age <= rise) {
              assert(fabricGap < 0.018 && boardGap < 0.02)
              assert(Math.abs(leadGap) < 0.01)
              if (side < 0) {
                assert(Math.abs(rearGap) < 0.01)
                assert(point(rear.calf).y < 0.13)
              } else {
                assert(rearGap > 0.32)
                assert(point(rider.hips).y < 0.21)
              }
              glove = point(front.hand)
              shoulder = point(front.upper)
            }
            if (age === rise + 0.15) {
              assert(point(front.hand).distanceTo(glove) < 0.01)
              assert(point(front.upper).y > shoulder.y + 0.08)
            }
            if (age === rise + 0.63) assert(Math.min(leadGap, rearGap) > 0.2)
          }
        }
      }
    },
  )
}
