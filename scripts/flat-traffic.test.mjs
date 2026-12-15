import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { passengers } from '../src/lift-people.js'
import { prepare } from '../src/routes.js'
import { advance, afterLift, course, obstacleIndex, sampleJourney, timedPath } from '../src/slope-traffic.js'

const path = Array.from({ length: 81 }, (_, i) => [0, 3 * i])
const clear = () => true

test('flat links, uphill traverses and cross-slope paths are walked from the start', () => {
  for (const H of [() => 0, (_, z) => 0.09 * z, (x, z) => -0.5 * x - 0.025 * z]) {
    const track = timedPath(path, H, 12)
    let prev
    for (let time = 0; time < track.duration; time += 0.25) {
      const q = sampleJourney(track, time)
      assert(q.walk)
      assert.equal(q.turn, 0)
      assert(q.speed <= 1.5)
      if (prev) {
        assert(q.step > prev.step)
        assert(q.z - prev.z <= 0.38)
      }
      prev = q
    }
  }
})

test('a rider coasts a short bench, stops to pack on long flats and straps in before descending again', () => {
  const H = (_, z) => -0.21 * (Math.min(48, z) + Math.min(51, Math.max(0, z - 60)) + Math.max(0, z - 192))
  const track = timedPath(path, H, 11)
  const changes = track.path.filter((n) => n.hold)
  assert.equal(changes.length, 2)
  assert(!track.path[18].walk)
  assert(track.path[18].speed > 5)
  assert(changes[0].s > 111 && changes[0].s < 142)
  assert(changes[1].s >= 192)
  assert(track.path[54].walk)
  assert(!track.path[73].walk)
  for (const n of changes) {
    const states = [0, 0.5, 1].map((f) => sampleJourney(track, n.time - (1 - f) * n.hold))
    for (const q of states) {
      assert(q.walk)
      assert.equal(q.speed, 0)
      assert.deepEqual([q.x, q.z], n.p)
    }
    assert.equal(states[0].carry, Number(!n.walk))
    assert(Math.abs(states[1].carry - 0.5) < 1e-9)
    assert.equal(states[2].carry, Number(n.walk))
  }
})

test('chair passengers change on a flat exit and pedestrians keep walking even on a descent', () => {
  const q = { x: 0, z: 0, y: 0, yaw: 0 }
  const arrival = afterLift(q, true, 37, [], () => 0, clear)
  assert.equal(sampleJourney(arrival, 0).carry, 0)
  assert(sampleJourney(arrival, 4).walk)
  assert(sampleJourney(arrival, 4).speed <= 1.5)
  const cabin = afterLift(q, false, 91, [], (_, z) => -0.23 * z, clear)
  assert(cabin.path.every((n) => n.walk && !n.hold))
})

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)
const free = obstacleIndex({ ...lines, laneBoxes: lines.lanes }, atlas)
test('the Sestriere golf plateau is pedestrian terrain for all lines through its base', () => {
  const id = atlas.runs.findIndex((l) => l.name === 'Boulevard Golf')
  const { tracks } = course(atlas.runs[id], id, height, free)
  assert(tracks.length >= 2)
  for (const { path } of tracks) {
    assert(path.filter((n) => n.s < 80).every((n) => n.walk && n.speed <= 1.5))
    assert(path.some((n) => !n.walk && n.speed > 3))
  }
})

test('chairlift guests are on both skis from the back of the queue through pickup, then walk away at closing', () => {
  const objects = [],
    departed = []
  const people = passengers(
    {
      add(o) {
        objects.push(o)
      },
    },
    height,
    {
      arrival(guest, q, skis, age, carried) {
        departed.push({ skis, carried })
      },
    },
  )
  const l = atlas.lifts.find((l) => l.type === 'chair_lift')
  const st = l.stations[0]
  function frame(now, open) {
    people.begin(st.gate)
    people.lineUp(st, { now, open, hour: open ? 10 : 17 })
    people.finish()
    return objects.filter((o) => !o.isInstancedMesh && o.visible)
  }
  const now = l.ops.start(11, 1)
  for (const offset of [19, 13, 9, 8.4, 6, 4, 0.5]) {
    const queue = frame(now - offset, true)
    assert(queue.length > 1)
    for (const actor of queue) {
      assert(!actor.getObjectByName('Pack-ski'))
      for (const foot of ['Lead', 'Rear']) {
        const ski = actor.getObjectByName(foot + 'Ski')
        const boot = actor.getObjectByName(foot + 'Boot')
        assert(ski && boot)
        assert(Math.abs(ski.position.x - boot.position.x) < 1e-5)
        assert(Math.abs(ski.position.z - boot.position.z) < 0.025)
        assert.equal(boot.position.y, 0)
      }
    }
  }
  l.ops.close(now - 0.4)
  frame(now - 0.4, false)
  frame(now + 17, false)
  assert(departed.length)
  assert(departed.every((d) => d.skis && d.carried))
})

test('a parked rider shoulders the board on a short run-out and remains visible after closing', () => {
  const points = path.slice(0, 41)
  const track = timedPath(points, (_, z) => -0.25 * Math.min(102, z), 12)
  const guest = { kind: 'board', outfit: 4, delay: 0 }
  const entry = {
    track,
    period: track.duration + 8,
    rank: 0,
    delay: 0,
    squad: [guest],
    slot: 40,
    goals: [points.at(-1)],
  }
  const seen = []
  function frame(time, level) {
    advance(
      entry,
      time,
      level,
      () => true,
      (person, q) => {
        assert.equal(person, guest)
        seen.push(q)
      },
    )
  }
  frame(0, 5)
  frame(track.duration + 3, 0)
  frame(entry.period * 3, 0)
  assert.equal(seen.length, 3)
  for (const pose of seen.slice(1)) {
    assert.equal(pose.speed, 0)
    assert.equal(pose.walk, true)
    assert.equal(pose.carry, 1)
    assert.equal(pose.z, 120)
  }
})

test('a resumed walk can join a sustained descent only after strapping back in', () => {
  const q = { x: 0, z: 0, y: 0, yaw: 0, walk: true }
  const next = afterLift(q, true, 3, [], (_, z) => -0.27 * z, clear, true)
  assert.equal(sampleJourney(next, 0).carry, 1)
  assert.equal(sampleJourney(next, 0.8).speed, 0)
  assert.equal(sampleJourney(next, 4).walk, false)
})
