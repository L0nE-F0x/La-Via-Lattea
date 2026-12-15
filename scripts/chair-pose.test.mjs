import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { V } from '../src/geometry.js'
import { liftLines } from '../src/lift-lines.js'
import { carrierAt, isChair, smooth } from '../src/lift-system.js'
import { liftBoard, person } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'
import { skiPair } from '../src/travelling-gear.js'
import { unloadPose } from '../src/unload.js'
import { height } from './height.mjs'

const near = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' != ' + b)
function passenger(id) {
  const actor = person('seat', id, id ? 'lift' : '')
  if (id) skiPair(actor.root, id)
  else actor.root.add(liftBoard())
  return actor
}

function ride(actor, lane, t, trip = 30) {
  const exitAge = t - trip
  const stand = 1 - smooth(0, 0.64, t) + smooth(-0.66, 0, exitAge)
  const skating = { chair: { t, exitAge, lane } }
  if (!lane && exitAge > -4.6) Object.assign(skating, { loose: 1, level: smooth(-4.6, -1.65, exitAge) })
  actor.pose(0, t * 3, lane ? 0 : 0.6, 0, 0, 0, t, true, {}, false, stand, 0, !!lane, 0, 0, 1, skating)
}

test('passengers rest a glove on the lowered rail, then withdraw before it opens', () => {
  for (const [id, lane] of [
    [0, 0],
    [1, -1],
    [2, 1],
  ]) {
    const actor = passenger(id)
    for (let i = 0; i <= 300; i++) {
      const t = i / 10
      ride(actor, lane, t)
      const closed = smooth(0.77, 3.4, t) * (1 - smooth(-3.45, -0.9, t - 30))
      const bar = V(0, -0.341, 0.737)
        .applyAxisAngle(V(1, 0, 0), -2.45 * (1 - closed))
        .add(V(0, 1.19, -0.19))
      let clearance = Infinity
      const p = V()
      for (const { hand, thigh, calf, upper, fore } of actor.limbs) {
        near(thigh.scale.y, 0.434)
        near(calf.scale.y, 0.422)
        near(upper.scale.y, 0.321)
        near(fore.scale.y, 0.283)
        const vertices = hand.geometry.attributes.position
        for (let j = 0; j < vertices.count; j++) {
          p.fromBufferAttribute(vertices, j).applyQuaternion(hand.quaternion).add(hand.position)
          clearance = Math.min(clearance, Math.hypot(p.y - bar.y, p.z - bar.z) - 0.049)
        }
      }
      assert(clearance > -0.002)
      if (closed < 1) assert(clearance > 0.04)
      if (t >= 4.6 && t <= 25.6) assert(clearance < 0.002)
    }
  }
})

test('skis swing with the boots and pooled guests reset on a level approach', () => {
  for (let id = 1; id <= 7; id++) {
    const actor = passenger(id)
    const skis = ['LeadSki', 'RearSki'].map((name) => actor.root.getObjectByName(name))
    let spread = 0
    for (const t of [0, 0.45, 1.2, 5, 6, 7, 8, 10, 12, 25, 28.5, 30, 14, -3]) {
      ride(actor, id % 2 ? -1 : 1, t)
      for (const [i, ski] of skis.entries()) {
        const { shoe } = actor.limbs[i]
        const footbed = ski.localToWorld(V(0, 0.041, 0.019))
        near(footbed.distanceTo(shoe.getWorldPosition(V())), 0)
        near(ski.quaternion.angleTo(shoe.quaternion), 0)
        if (t < 2 || t > 28) near(ski.rotation.x, 0)
        if (t < 0 || t >= 30) near(shoe.position.y, 0)
      }
      spread = Math.max(spread, Math.abs(skis[0].rotation.x - skis[1].rotation.x))
    }
    assert(spread > 0.08)
  }
})

test('the rider tips the board upright and keeps hold through both cabin doors', () => {
  const actor = person('walk')
  const board = actor.root.getObjectByName('Snowboard')
  const { hand, fore, upper } = actor.limbs[0]
  for (const type of ['gondola', 'cable_car']) {
    for (let i = -80; i < -13; i++) {
      const t = i / 10
      actor.pose(0, t * 5, 0.4, 0, 0, 0, t, false, {}, false, 0, 0, 0, 0, 0, 1, { cabin: { t, type } })
      const palm = board.localToWorld(V(0.218, 0.068, 0))
      near(hand.getWorldPosition(V()).distanceTo(palm), 0)
      near(upper.scale.y, 0.321)
      near(fore.scale.y, 0.283)
      const nose = board.localToWorld(V(0, 0.14, 0.846))
      const tail = board.localToWorld(V(0, 0.14, -0.846))
      assert(tail.y > 0.015 && nose.y < 1.8)
      if (t <= -7.9) assert(nose.z - tail.z > 1.5)
      if (t >= -4) {
        near(nose.y - tail.y, 1.692)
        if (type === 'gondola') assert(Math.abs(nose.x) < 0.18)
        else assert(nose.x < -0.3 && nose.z < 0.18)
      }
    }
  }
})

test('a skipped ride levels the board, then the loose foot comes aboard beyond the bench', () => {
  const actor = passenger(0)
  const board = actor.root.getObjectByName('Snowboard')
  const [lead, rear] = actor.limbs
  const { cable, stations } = liftLines(JSON.parse(readFileSync('public/atlas.json')), height)
  const trips = stations.map(({ l, dir }) => l.ops.departure(1, dir, 10)).filter((r) => isChair(r.type))
  assert(trips.length > 0)
  for (const r of trips) {
    const trip = r.l.ops.trip
    const end = carrierAt(r, trip, cable)
    ride(actor, 0, 0, trip)
    ride(actor, 0, trip / 2, trip)
    assert(board.rotation.x < -0.12)
    for (let i = -6; i <= 10; i++) {
      const age = i / 10
      const bench = carrierAt(r, trip + age, cable)
      const q = age > 0 ? unloadPose(r, end, 0, age, height) : { ...bench, pitch: 0, roll: 0 }
      actor.root.position.set(q.x, q.y, q.z)
      actor.root.rotation.set(q.pitch, q.yaw, q.roll, 'YXZ')
      ride(actor, 0, trip + age, trip)
      near(board.rotation.x, 0)
      near(board.worldToLocal(lead.shoe.getWorldPosition(V())).distanceTo(bindingSide[0]), 0)
      // Measure the rear shin at the front tube, in the moving chair frame.
      const local = (v) => v.sub(V(bench.x, bench.y, bench.z)).applyAxisAngle(V(0, 1, 0), -bench.yaw)
      const knee = local(rear.calf.getWorldPosition(V()))
      const ankle = local(rear.shoe.localToWorld(V(0, 0.117, 0)))
      const shin = ankle.clone().lerp(knee, (0.364 - ankle.y) / (knee.y - ankle.y))
      assert(shin.z > 0.27 + 0.042 + 0.085, r.l.name)
      if (age === 1) near(board.worldToLocal(rear.shoe.getWorldPosition(V())).y, 0.036)
    }
  }
})
