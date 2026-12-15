import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Raycaster } from 'three/webgpu'
import { V } from '../src/geometry.js'
import { carriers } from '../src/lift-carriers.js'
import { liftLines } from '../src/lift-lines.js'
import { approach, cabinPivot, cabinStand, leaveCabin, occupant } from '../src/lift-system.js'
import { person } from '../src/people.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { stations } = liftLines(atlas, height)
const lanes = [-1, 0, 1]
const floor = { x: 0, y: 0, z: 0, yaw: 0 }
const journey = { type: 'gondola' }

test('both gondola benches support three seats, face one another and leave a central aisle', () => {
  const cabin = carriers().passing('gondola')
  cabin.updateMatrixWorld()
  const probe = new Raycaster()
  function below(x, z) {
    probe.set(V(x, 1.29, z), V(0, -1, 0))
    return probe.intersectObject(cabin.children[0])[0].point.y
  }
  for (const x of [-0.64, 0, 0.64]) {
    assert(below(x, 0) < 0.05)
    for (const z of [-0.75, 0.75]) assert(Math.abs(below(x, z) - 0.52) < 0.01)
  }
  const seats = lanes.map((lane) => occupant(floor, journey, lane))
  assert(seats[0].z * seats[2].z < 0)
  for (const [i, seat] of seats.entries()) {
    assert(seat.z * Math.cos(seat.yaw) < -0.72)
    const rider = person('seat', [1, 0, 3][i], 'lift')
    rider.root.position.set(seat.x, seat.y, seat.z)
    rider.root.rotation.y = seat.yaw
    rider.root.updateMatrixWorld()
    const hip = rider.hips.getWorldPosition(V())
    assert(Math.abs(hip.y - below(hip.x, hip.z) - 0.1) < 0.04)
    for (const { shoe } of rider.limbs) {
      const toe = shoe.localToWorld(V(0, 0, 0.185))
      assert(Math.sign(toe.z) === Math.sign(seat.z) && Math.abs(toe.z) > 0.075)
      assert(Math.abs(toe.y - below(toe.x, toe.z)) < 0.01)
    }
  }
})

test('mixed and dedicated gondolas board through the open doorway in both directions without overlapping', () => {
  const types = new Set()
  for (const st of stations) {
    const r = st.l.ops.departure(2, st.dir, 10)
    if (r.type !== 'gondola') continue
    types.add(st.l.type)
    const crossed = new Set()
    for (let i = -300; i <= 0; i++) {
      const t = i / 60
      const row = lanes.map((lane) => approach(st, r, lane, t))
      for (const [j, q] of row.entries()) {
        const [u, v] = st.local([q.x, q.z])
        if (Math.abs(u - st.l.gauge - 1.31) < 0.09) {
          crossed.add(j)
          assert(Math.abs(v - st.l.ops.pickup) < 0.1)
          assert(t > -4.55 && t < -0.79)
        }
        for (const other of row.slice(j + 1)) assert(Math.hypot(q.x - other.x, q.z - other.z) > 0.61)
      }
    }
    assert.equal(crossed.size, 3)
  }
  assert.deepEqual([...types].sort(), ['gondola', 'mixed_lift'])
})

test('feet stay planted as the player changes rigs and guests leave the nearest seat first', () => {
  const st = stations.find((s) => s.l.type === 'gondola')
  const r = st.l.ops.departure(2, st.dir, 10)
  const rider = person('seat')
  const seat = occupant(st.q, r, 0)
  for (let i = -135; i <= 0; i++) {
    const t = i / 100
    const q = approach(st, r, 0, t)
    rider.root.position.set(q.x, q.y, q.z)
    rider.root.rotation.y = q.yaw
    cabinPivot(rider.root, cabinStand(t, 0))
    assert(rider.root.position.distanceTo(V(seat.x, seat.y, seat.z)) < 0.001)
  }
  for (let i = 0; i <= 240; i++) {
    const t = i / 60
    const [last, first] = [-1, 1].map((lane) => leaveCabin(floor, r, lane, t).pose)
    assert(first.x - last.x > 1.2)
    if (t > 3.75) assert(last.x > 2.1)
  }
})
