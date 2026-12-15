import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { slideBox } from '../src/contacts.js'
import { liftLines } from '../src/lift-lines.js'
import { passengers } from '../src/lift-people.js'
import { carrierAt, occupant, place, slidesIn } from '../src/lift-system.js'
import { fallLine, motion, rideStep, skateStep, tick } from '../src/motion.js'
import { distance, point, wrap } from '../src/routes.js'
import { unloadHeight, unloadPose, unloadSpeed, unloadTime } from '../src/unload.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { stations, cable, buildings, lanes, footprints } = liftLines(atlas, height)
const solids = buildings.concat(lanes, footprints)
// Odd departures use the six-seat chair on a mixed line.
const trips = stations.map(({ l, dir }) => l.ops.departure(1, dir, 10)).filter(slidesIn)
const position = ({ x, z }) => [x, z]
const boots = (q, lane) => {
  const x = lane ? 0 : -0.125
  const z = (lane ? 0.47 : 0.172) * Math.cos(q.pitch) + x * Math.sin(q.roll) * Math.sin(q.pitch)
  return position(place(q, x * Math.cos(q.roll), z))
}
const endOf = (r) => carrierAt(r, r.l.ops.trip, cable)

function coast(q, powder, visit) {
  const p = boots(q, 0)
  const m = motion(q.yaw, unloadSpeed)
  for (let i = 0; i < 2 / tick && m.speed; i++) {
    skateStep(m, tick, fallLine(height, p), 0, false, false, powder)
    p[0] += m.vx * tick
    p[1] += m.vz * tick
    visit?.(p)
  }
  assert.equal(m.speed, 0)
  return p
}

test('all open carriers release smoothly onto snow, clear of piers, fences and the returning bench', () => {
  for (const r of trips) {
    const { l, dir } = r
    const arrival = l.stations[dir > 0 ? 1 : 0]
    const end = endOf(r)
    const duration = unloadTime(r)
    // The terminal blocks ordinary traffic, but passengers start inside it.
    const nearby = solids.filter((b) => distance(b, position(end)) < 24 + Math.hypot(b[2], b[3]) / 2)
    const path = nearby.filter((b) => b !== arrival?.blocks[0])
    const player = unloadPose(r, end, 0, duration, height)
    const parked = coast(player, false)
    for (const lane of l.surface ? [0, -1] : [0, -1, 1]) {
      const n = Math.ceil(unloadTime(r, lane) * 30)
      const dt = unloadTime(r, lane) / n
      const label = l.name + ' / ' + dir + ' / ' + lane
      const start = occupant(end, r, lane)
      let prev
      for (let i = 0; i <= n; i++) {
        const age = dt * i
        const q = unloadPose(r, end, lane, age, height)
        const p = boots(q, lane)
        if (!i) {
          assert(distance(position(start), position(q)) < 1e-6, label)
          assert(Math.abs(start.y - q.y) < 1e-6, label)
          assert(Math.abs(wrap(start.yaw - q.yaw)) < 1e-6, label)
        } else {
          const speed = distance(position(prev), position(q)) / dt
          assert(speed <= 3.41 && Math.abs(q.y - prev.y) < 2.5 * dt, label)
          for (const k of ['yaw', 'pitch', 'roll']) assert(Math.abs(wrap(q[k] - prev[k])) < 2.5 * dt, label)
          if (i === n) assert(Math.abs(speed - unloadSpeed) < 0.01, label)
        }
        prev = q
        if (lane) {
          assert(distance(p, parked) > 1.5, label)
          if (!l.surface) {
            const rider = unloadPose(r, end, 0, age, height)
            assert(distance(p, boots(rider, 0)) > 1.1, label)
            const across = (p[0] - rider.x) * Math.cos(rider.yaw) - (p[1] - rider.z) * Math.sin(rider.yaw)
            assert(lane * across > (i === n ? 2.3 : 0.85), label)
          }
        }
        if (!l.surface && age > 0.55) {
          const chair = carrierAt(r, l.ops.trip + age, cable)
          const half = r.type === 'six' ? 1.9 : 1.56
          const box = [chair.x, chair.z, 2 * half, 0.6, chair.yaw]
          assert(!slideBox(position(place(q, 0, 0.47)), box, 0.38), label)
        }
        const boxes = i === n ? nearby : path
        assert(!boxes.some((b) => slideBox([...p], b, 0.56)), label)
        for (const d of [-0.7, 0.7]) {
          assert(!boxes.some((b) => slideBox(point(p, q.yaw, d), b, 0.22)), label)
          if (age < 0.45) continue
          const x = lane ? 0 : -0.125,
            z = d + (lane ? 0.47 : 0.172)
          const tip = position(
            place(q, x * Math.cos(q.roll), z * Math.cos(q.pitch) + x * Math.sin(q.roll) * Math.sin(q.pitch)),
          )
          const y = q.y + x * Math.sin(q.roll) * Math.cos(q.pitch) - z * Math.sin(q.pitch)
          const snow = arrival ? unloadHeight(arrival, ...arrival.local(tip)) : height(...tip)
          assert(y - snow > 0.07 && y - snow < 0.25, label)
        }
      }
    }
    const free = (p) => assert(!nearby.some((b) => slideBox([...p], b, 0.55)), l.name)
    for (let i = 0; i <= 13; i++) free(point(boots(player, 0), player.yaw, i / 10))
    for (const powder of [false, true]) free(coast(player, powder, free))
  }
})

test('late frames transfer each passenger once at the shared boot position and preserve elapsed time', () => {
  const handedOff = new Map()
  const people = passengers(null, height, {
    arrival(guest, q, skis, age) {
      assert(!handedOff.has(guest))
      assert(skis)
      assert.equal(age, 0.125)
      handedOff.set(guest, position(q))
    },
  })
  for (const trip of trips) {
    const seats = (trip.l.surface ? [-1] : [-1, 1]).map((lane) => ({ lane, outfit: lane + 2 }))
    const r = { ...trip, seats }
    const end = endOf(r)
    const duration = unloadTime(r, -1)
    people.unload(r, end, duration + 0.125)
    people.unload(r, end, duration + 0.25)
    for (const guest of seats) {
      const q = unloadPose(r, end, guest.lane, duration, height)
      assert.deepEqual(handedOff.get(guest), boots(q, guest.lane))
    }
  }
})

test('strapping in at the top of an open lift leaves room for the first downhill slide', () => {
  for (const r of trips) {
    if (r.dir < 0) continue
    const q = unloadPose(r, endOf(r), 0, unloadTime(r), height)
    const near = solids.filter((b) => distance(position(q), b) < 22 + Math.hypot(b[2], b[3]) / 2)
    for (const powder of [false, true]) {
      const p = coast(q, powder)
      const start = p.slice()
      const m = motion(fallLine(height, p).yaw)
      for (let i = 0; i < 8 / tick && distance(start, p) < 16; i++) {
        rideStep(m, tick, fallLine(height, p), 0, false, false, powder)
        p[0] += m.vx * tick
        p[1] += m.vz * tick
        assert(!near.some((b) => slideBox([...p], b, 0.55)), r.l.name)
      }
    }
  }
})
