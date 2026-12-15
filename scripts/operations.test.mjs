import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { liftLines } from '../src/lift-lines.js'
import {
  queueAt,
  release,
  waitPosition,
  gateV,
  carrierAt,
  approach,
  occupant,
  isChair,
} from '../src/lift-system.js'
import { distance, wrap } from '../src/routes.js'
import { slideBox } from '../src/contacts.js'
import { activity, clockText, operating, resortClock } from '../src/resort.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { cable, stations, lanes, buildings, footprints } = liftLines(
  atlas,
  (x, z) => 2000 + 0.045 * x - 0.17 * z,
)
const cit = atlas.lifts.find((l) => l.name === 'Cit Roc')
const xyz = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
test('opening, closing, time rate, rollover and overnight selection', () => {
  const clock = resortClock(7.5)
  clock.advance(15, 0)
  assert.equal(clock.now, 0)
  assert.equal(clock.hour, 7.5)
  clock.advance(150, 12)
  assert.equal(clock.open, true)
  assert.equal(clockText(clock.hour), '08:00')
  assert.equal(activity(clock.hour), 'Quiet')
  assert.equal(activity(10), 'Peak')
  assert.equal(activity(14.5), 'Busy')
  assert(operating(16.499))
  clock.set(16.5)
  assert.equal(clock.open, false)
  clock.advance(36, 12)
  assert.equal(clock.now, 0)
  clock.set(23.9)
  clock.advance(60, 12)
  assert.equal(clock.day, 2)
  assert.equal(clockText(clock.hour), '00:06')
  clock.set(21)
  clock.set(8)
  assert.equal(clock.day, 3)
})
test('the first and last groups only appear after the reader releases them', () => {
  const clock = resortClock(8)
  const { ops } = cit
  ops.reset(clock)
  const first = ops.number(release, 1) + 1
  assert.equal(ops.departure(first - 1, 1, 8).seats.length, 0)
  const uphill = ops.departure(first, 1, 8)
  assert.equal(uphill.seats.length, 1)
  assert.strictEqual(ops.departure(first, 1, 10), uphill)
  const waiting = ops.departure(first + 1, 1, 16.4)
  assert(waiting.seats.length)
  ops.close(uphill.at - 2)
  assert.strictEqual(ops.departure(first, 1, 17), uphill)
  assert.equal(ops.departure(first + 1, 1, 17).seats.length, 0)
  ops.reset(resortClock())
})
test('queue waits include the walk and scan, and peak hours have more groups', () => {
  const st = cit.stations[0]
  for (let t = 0; t < cit.ops.spacing; t += 0.1) {
    const early = queueAt(st, t, 8),
      peak = queueAt(st, t, 10)
    assert(early.wait > release + 9)
    assert(peak.wait > early.wait)
    let last = -Infinity
    for (let dt = peak.wait; dt > release; dt -= 0.1) {
      const z = waitPosition(st, dt)
      assert(z >= last && z <= gateV)
      last = z
    }
    assert(Math.abs(last - gateV) < 0.001)
  }
})
test('every station has accessible entry and protects the low bench from walk-ins', () => {
  const solid = lanes.concat(buildings, footprints)
  for (const st of stations) {
    assert(!solid.some((box) => slideBox([...st.entrance], box, 0.33)), st.l.name)
    if (st.l.surface) continue
    for (const s of [1.5, 2.8, 4.1]) {
      const q = cable(st.l, st.dir === 1 ? s : st.l.len - s, st.dir)
      assert(
        st.blocks.some((box) => slideBox([q.x, q.z], box, 0.33)),
        st.l.name,
      )
    }
  }
  assert(!buildings.some((b) => distance(b, [146.9, 517.6]) < 0.1))
})
test('queue, chair, gondola and tram use the same pickup pose and assigned places', () => {
  for (const st of stations)
    for (const index of [17, 18]) {
      const l = st.l
      const r = l.ops.departure(index, st.dir, 9.9)
      const carrier = carrierAt(r, 0, cable)
      for (const lane of [-1, 0, 1]) {
        const q = approach(st, r, lane, 0)
        const target = occupant(carrier, r, lane)
        assert(xyz(q, target) < 0.001, l.name)
        assert(Math.abs(wrap(q.yaw - target.yaw)) < 0.001, l.name)
        if (!l.surface && lane) assert(xyz(target, occupant(carrier, r, 0)) > 0.6, l.name)
      }
      if (isChair(r.type)) {
        const before = carrierAt(
          l.ops.departure(index - (st.dir > 0 ? l.ops.slots * 2 : 0), -st.dir, 9.9),
          l.ops.half - 0.8,
          cable,
        )
        const pickup = approach(st, r, 0, -0.8)
        assert(
          (pickup.x - before.x) * Math.sin(pickup.yaw) + (pickup.z - before.z) * Math.cos(pickup.yaw) > 0.35,
          l.name,
        )
      }
    }
})
test('carrier stays on one loop and arrives continuously from the opposite platform', () => {
  for (const l of atlas.lifts) {
    const op = l.ops
    if (l.carpet) continue
    for (const dir of [1, -1])
      for (const seq of [4, 5]) {
        const r = op.departure(seq, dir, 10)
        const next = op.departure(op.number(r.at + op.half + 0.001, -dir), -dir, 10)
        assert.equal(next.type, r.type, l.name)
        assert(Math.abs(next.at - r.at - op.half) < 1e-6, l.name)
        const end = carrierAt(r, op.half - 1e-5, cable)
        const beginning = carrierAt(next, 0, cable)
        assert(xyz(end, beginning) < 0.002, l.name)
        if (!l.tram) assert(Math.abs(wrap(end.yaw - beginning.yaw)) < 0.001, l.name)
        if (l.tram) assert.equal(op.spacing, op.half * 2)
      }
  }
})
