import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { V } from '../src/geometry.js'
import { assist, barAngle, chairPose, closure, pivotY, pivotZ, railPull } from '../src/chair-pose.js'
import { carriers, fitHanger } from '../src/lift-carriers.js'
import { liftLines } from '../src/lift-lines.js'
import { guestTow } from '../src/lift-people.js'
import { person, liftBoard } from '../src/people.js'
import { readFrame, writeFrame, stride, stringTable } from '../src/replay-frames.js'
import { carrierAt, seatOffset, smooth } from '../src/lift-system.js'
import { towEye, towGlove, towPose, towSleeve, towTiming, towPassenger } from '../src/lift-tow.js'
import { boardingView } from '../src/lift-view.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { cable } = liftLines(atlas, height)
const models = carriers()
const ride = (name, seq = 1) => atlas.lifts.find((l) => l.name === name).ops.departure(seq, 1, 10)
const close = (p, q) => assert(p.distanceTo(q) < 1e-6, p.toArray() + ' != ' + q.toArray())

test('the platter swings in beside the loose boot and the lower hand lets go first', () => {
  const r = ride('Baby 1')
  const { trip } = r.l.ops
  assert.equal(towPose(r, -1, true), null)
  assert.equal(towPose(r, trip, true), null)
  assert.equal(towPose(ride('Cit Roc'), 3, true), null)
  assert.equal(towPose({ l: { surface: true, carpet: true } }, 0), null)
  const catchTow = towPose(r, 0.18, true)
  assert.equal(catchTow.right.amount, 1)
  assert.equal(catchTow.left.amount, 0)
  assert(catchTow.origin.x > 0.34)
  const loaded = towPose(r, 3, true)
  assert.equal(loaded.load, 1)
  assert.equal(loaded.left.amount, 1)
  assert(loaded.origin.x < -0.22 && loaded.origin.z < 0.27)
  const release = towPose(r, trip - 0.83, true)
  assert.equal(release.left.amount, 0)
  assert.equal(release.right.amount, 1)
  assert.deepEqual(towPose(r, 3, true), loaded)
  const exit = towPose(r, trip - 0.01, true)
  assert.equal(exit.right.amount, 0)
  assert.equal(exit.turn, 0)
  close(exit.origin, towPose(r, 0, true).origin)
})

test('grip and draw line stay connected across grades, turns, passenger sizes and pooled carriers', () => {
  for (const l of atlas.lifts.filter((l) => l.surface && !l.carpet)) {
    const root = models.passing(l.type)
    const stick = root.getObjectByName('TowStick')
    const line = root.getObjectByName('TowLine')
    const reel = root.getObjectByName('TowReel')
    reel.geometry.computeBoundingBox()
    close(reel.geometry.boundingBox.getSize(V()), V(0.23, 0.32, 0.4))
    for (const seq of [1, 2]) {
      const r = l.ops.departure(seq, 1, 10)
      const trip = l.ops.trip
      for (const t of [0, 0.34, 1.38, trip * 0.36, trip * 0.63, trip - 0.26, trip + 0.62]) {
        const q = carrierAt(r, t, cable)
        const tow = seq === 1 ? towPose(r, t, true, -0.25) : guestTow(r, q, t)
        const grip = tow?.tension ? cable(l, q.s + 1.43 * tow.tension) : q
        root.position.set(q.x, q.y, q.z)
        root.rotation.y = q.yaw
        fitHanger(root, l, q, tow, grip)
        close(reel.parent.getWorldPosition(V()), V(grip.x, grip.h, grip.z))
        close(line.localToWorld(V()), reel.parent.localToWorld(V(0, -0.422, 0)))
        close(line.localToWorld(V(0, 1, 0)), stick.localToWorld(towEye.clone()))
        if (!tow) {
          close(root.children[0].scale, V(1, 1, 1))
          close(root.children[0].position, V())
        }
        if (tow?.load === 1) {
          for (const [s, f] of [
            [-1, 0.25],
            [1, 0.68],
          ]) {
            const hand = s === 1 ? tow.right : tow.left
            const wrist = V()
            const anchor = hand.wrist.clone().add(V(s * 0.12, 0.16, -0.36))
            const grasp = towGlove(s, tow, anchor, wrist, V())
            const palm = V(-s * 0.046, -0.112, 0.012)
              .applyQuaternion(grasp.rotation)
              .add(wrist)
            const pos = towSleeve[0].clone().lerp(towSleeve[1], f)
            close(stick.parent.localToWorld(palm), stick.localToWorld(pos))
          }
        }
      }
    }
  }
})

test('the centre hand loop follows the rail during lowering and lifting on both chair sizes', () => {
  for (const name of ['Cit Roc', 'Garnel']) {
    const r = ride(name)
    const root = models.passing(r.type)
    const pivot = V(0, pivotY, pivotZ),
      offset = V(seatOffset(r, 0), 0, 0)
    const rail = root.children[2]
    close(rail.position, pivot)
    let up = 0,
      down = 0
    for (let i = 0; i <= 600; i++) {
      const t = i / 30,
        exitAge = t - 20
      const pose = chairPose({ t, exitAge, lane: 0 }, 0, 0)
      const guest = chairPose({ t, exitAge, lane: 1 }, 1, 0)
      assert.equal(guest.pull, 0)
      const angle = barAngle(closure(t, exitAge))
      rail.rotation.x = angle
      const anchor = V(0.18, 1.055, 0.075)
      const wrist = V(0.18, 0.78, 0.27)
      const grasp = railPull(anchor, wrist, V(), pose)
      assert(anchor.distanceTo(wrist) < 0.598)
      if (grasp?.amount === 1 && angle < 0) {
        if (t < 10) down++
        else up++
        const palm = V(-0.018, -0.12, 0.046).applyQuaternion(grasp.rotation).add(wrist).add(offset)
        close(palm, rail.localToWorld(assist.clone().add(offset).sub(pivot)))
      }
    }
    assert(up >= 20 && down >= 20)
  }
})

test('the loading shot ends beside the tow and leaves the covered belt alone', () => {
  const r = ride('Baby 1')
  const st = r.l.stations[0]
  const frame = boardingView(st, r, 0, st.q)
  assert.equal(frame.angle, -1.13)
  assert.equal(frame.range, 3.15)
  const belt = atlas.lifts.find((l) => l.carpet)
  const apron = belt.stations[0]
  const other = boardingView(apron, { type: belt.type, l: belt }, 0, apron.q)
  assert.equal(other.angle, 0)
  assert.equal(other.range, 3.6)
})

test('the outside hand follows the returning stick around the bottom wheel', () => {
  for (const l of atlas.lifts.filter((l) => l.surface && !l.carpet)) {
    const r = l.ops.departure(1, 1, 10)
    const previous = l.ops.departure(1 - 2 * l.ops.slots, -1, 10)
    const stop = carrierAt(r, 0, cable)
    const up = V(0, 1, 0)
    for (const t of [-0.48, -0.34, -0.22, -0.07]) {
      const turn = carrierAt(previous, l.ops.half + t, cable)
      const actual = V(0.496, 0.724, 0.271)
        .applyAxisAngle(up, turn.yaw)
        .add(V(turn.x, turn.y, turn.z))
      const target = towPose(r, t, true)
        .origin.applyAxisAngle(up, stop.yaw)
        .add(V(stop.x, stop.y, stop.z))
      assert(Math.hypot(actual.x - target.x, actual.z - target.z) < 1e-6)
    }
  }
})

test('the replay tape retains wrist, elbow and board transforms at tow pickup and release', () => {
  const data = new Float64Array(stride)
  const strings = stringTable()
  const riders = [person('seat'), person('seat')]
  for (const actor of riders) actor.root.add(liftBoard())
  function pose(actor, t, skating) {
    actor.pose(0, t * 3, 0.6, 0, 0, 0, t, true, {}, false, 1, 0, 0, 0, 0, 1, skating)
    const joints = []
    actor.root.updateMatrixWorld(true)
    actor.root.traverse((n) => joints.push(...n.matrixWorld.elements))
    return joints
  }
  for (const lift of atlas.lifts.filter((l) => l.surface && !l.carpet)) {
    const r = lift.ops.departure(1, 1, 10)
    const end = lift.ops.trip
    for (const t of [
      -0.8,
      -0.55,
      -0.48,
      -0.3,
      -0.13,
      0,
      0.16,
      0.35,
      0.56,
      0.73,
      0.88,
      1.12,
      1.3,
      2,
      18,
      end - 1.48,
      end - 1.24,
      end - 0.76,
      end - 0.31,
      end - 0.11,
    ]) {
      const skating = { ...towTiming(r, t), loose: 1, stand: 1 - smooth(0, 0.78, t) }
      writeFrame(data, 0, { kind: 'seat', skating }, strings)
      const stored = readFrame(data, 0, 0, strings.list).skating
      assert.deepEqual(towPassenger(skating, true), towPassenger(stored, true))
      assert.deepEqual(pose(riders[0], t, skating), pose(riders[1], t, stored), lift.name + ' at ' + t)
    }
  }
})
