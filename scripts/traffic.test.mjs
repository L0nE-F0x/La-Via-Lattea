import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { carrierAt } from '../src/lift-system.js'
import { passengers } from '../src/lift-people.js'
import { distance, nearRoutes, prepare, wrap } from '../src/routes.js'
import { advance, afterLift, course, obstacleIndex, sampleJourney } from '../src/slope-traffic.js'
import { residents } from '../src/residents.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
atlas.runs.forEach(prepare)
const lines = liftLines(atlas, height)
const free = obstacleIndex({ ...lines, laneBoxes: lines.lanes }, atlas)
const runs = atlas.runs.map((line, id) => (line.len >= 120 ? course(line, id, height, free) : null))
const watched = () => true,
  hidden = () => false
const position = ({ x, z }) => [x, z]
function follow(entry, time, level = 5, visible = watched) {
  const guests = []
  advance(entry, time, level, visible, (guest, pose) => guests.push({ guest, pose }))
  return guests
}

test('a whole descent stays continuous through closure, passing a fork and reaching the end', () => {
  const entry = { ...runs[0].roster.find((v) => v.track.duration > 100), delay: 0 }
  const independent = { ...entry }
  let previous,
    travel = 0
  for (let frame = 0; frame <= (entry.period + 13) * 30; frame++) {
    const t = frame / 30
    const guests = follow(entry, t, t < 20 ? 5 : 0)
    assert.equal(guests.length, 1)
    const [{ guest, pose }] = guests
    assert.equal(guest, entry.squad[0])
    if (previous) {
      const step = distance(position(pose), position(previous))
      assert(step < 0.61)
      assert(Math.abs(wrap(pose.yaw - previous.yaw)) < 0.32)
      travel += step
    }
    if (t < entry.period && frame % 91 === 0) {
      // A different observer only samples occasionally and never watches
      // the skier. Their position must still be identical.
      assert.deepEqual(follow(independent, t, 5, hidden)[0].pose, pose)
    }
    previous = pose
  }
  assert(travel > 1200)
  assert.equal(previous.speed, 0)
  assert.equal(follow(entry, entry.period + 14, 0, hidden).length, 0)
  assert.equal(follow(entry, entry.period * 2 + 1, 5, watched).length, 0)
  assert.equal(follow(entry, entry.period * 3 + 0.1, 5, hidden).length, 1)
})

test('the class follows the instructor’s line and stays together when any pupil remains visible', () => {
  const run = runs[atlas.runs.findIndex((l) => l.name === 'Baby sx')]
  const entry = { ...run.roster.find((v) => v.squad[0].teacher), delay: 0 }
  const leader = follow(entry, 12)[0].pose
  for (const [i, pupil] of entry.squad.entries()) {
    const state = follow(entry, 12 + pupil.delay)
    assert.equal(state.length, 4)
    assert.equal(state[i].guest, pupil)
    assert(distance(position(state[i].pose), position(leader)) < 0.001)
  }
  const parked = follow(entry, entry.period + 5, 0, (p) => distance(p, entry.goals.at(-1)) < 0.5)
  assert.equal(parked.length, 4)
  for (const [i, { pose }] of parked.entries()) {
    assert.equal(pose.speed, 0)
    if (i) assert(distance(position(pose), position(parked[i - 1].pose)) > 2)
  }
})

test('timed piste trajectories clear buildings, lift supports and gates on the detailed terrain', () => {
  const active = runs.filter((r) => r?.tracks.length)
  assert(active.length > 320)
  for (const { tracks } of active)
    for (const track of tracks) {
      assert(track.duration > 0)
      let previous
      for (let t = 0; t < track.duration; t += 0.1) {
        const pose = sampleJourney(track, t)
        const p = position(pose)
        assert(Number.isFinite(pose.yaw))
        assert(free(p, 0.62))
        if (previous) assert(distance(previous, p) < 1.68)
        previous = p
      }
      assert.equal(sampleJourney(track, track.duration).speed, 0)
    }
})

test('guests continue from their actual unloading position on both sides of every lift', () => {
  let count = 0
  // With no draw destination, a missed handoff also fails this test.
  const people = passengers(null, height, {
    arrival(guest, q, skis) {
      const path = afterLift(q, skis, guest.outfit, [], height, free)
      const pose = sampleJourney(path, 0)
      assert(distance(position(q), position(pose)) < 0.001)
      assert(free(position(pose), 0.56))
      assert(distance(position(q), position(sampleJourney(path, 0.05))) < 0.18)
      count++
    },
  })
  let expected = 0
  for (const l of atlas.lifts) {
    for (const dir of l.surface ? [1] : [1, -1]) {
      for (let seq = 0; seq < (l.type === 'mixed_lift' ? 2 : 1); seq++) {
        const r = { ...l.ops.departure(seq, dir, 10) }
        r.seats = (l.surface ? [-1] : [-1, 1]).map((lane) => ({ lane, outfit: 3 + lane }))
        expected += r.seats.length
        people.unload(r, carrierAt(r, l.ops.trip, lines.cable), 7.9)
        people.unload(r, carrierAt(r, l.ops.trip, lines.cable), 7.95)
      }
    }
  }
  assert.equal(count, expected)
})

test('Cit Roc skiers joining a piste leave space to fasten up in the middle lane', () => {
  const l = atlas.lifts.find((l) => l.citRoc)
  const r = l.ops.departure(3, 1, 9)
  const tracks = nearRoutes(atlas.runs, l.p.at(-1), 510).flatMap(
    ({ line }) => runs[atlas.runs.indexOf(line)]?.tracks ?? [],
  )
  let count = 0
  const people = passengers(null, height, {
    arrival(guest, q, skis) {
      const track = afterLift(q, skis, guest.outfit, tracks, height, free)
      for (let i = 0; i <= 120; i++) {
        const p = position(sampleJourney(track, i / 12))
        assert(distance(p, q.runout) > 2)
        if (i === 120) assert(distance(p, position(q)) > 3)
      }
      count++
    },
  })
  people.unload(r, carrierAt(r, l.ops.trip, lines.cable), 7.9)
  assert.equal(count, 2)
})

test('waiting groups leave through the entrance when the reader closes', () => {
  const l = atlas.lifts.find((l) => l.type === 'chair_lift')
  const st = l.stations[0],
    departed = []
  const people = passengers({ add() {} }, height, {
    arrival(guest, pose) {
      departed.push({ guest, pose })
    },
  })
  const frame = (now, open) => {
    people.begin(st.world(100, 0))
    people.lineUp(st, { now, open, hour: open ? 10 : 17 })
    people.finish()
  }
  frame(110, true)
  l.ops.close(110.05)
  frame(110.05, false)
  assert.equal(departed.length, 0)
  for (let t = 110.1; t <= 126; t += 0.1) frame(t, false)
  assert(departed.length >= 4)
  assert.equal(new Set(departed.map(({ guest }) => guest)).size, departed.length)
  for (const { pose } of departed) assert(st.local(position(pose))[1] < -18)
})

test('a local stays attached to one person while the player crosses between nearby squares', () => {
  const update = residents(
    { areas: [{ p: [0, 0] }, { p: [60, 0] }], huts: [], lifts: [] },
    {},
    () => 0,
    () => true,
  )
  let person, previous
  for (let i = 0; i <= 400; i++) {
    const seen = new Map()
    update([i * 0.15, 0], i / 20, 0, 2, false, [], (g, q) => seen.set(g, q))
    person ??= seen.keys().next().value
    assert(seen.has(person))
    const pose = seen.get(person)
    if (previous) assert(distance(position(previous), position(pose)) < 0.075)
    previous = pose
  }
})
