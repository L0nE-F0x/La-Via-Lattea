import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { liftLines } from '../src/lift-lines.js'
import {
  alignGlide,
  approach,
  carrierAt,
  gateV,
  isChair,
  occupant,
  place,
  slidesIn,
} from '../src/lift-system.js'
import { boardingView, belowRope, lineAngle, openSpan } from '../src/lift-view.js'
import { mix } from '../src/geometry.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { stations, cable } = liftLines(atlas, height)
const departures = stations.flatMap((st) =>
  (st.l.type === 'mixed_lift' ? [1, 2] : [1]).map((seq) => ({
    st,
    r: st.l.ops.departure(seq, st.dir, 10),
  })),
)

test('the boarding camera passes below each reader and sees the rider between the piers', () => {
  for (const { st, r } of departures) {
    const { l } = r
    const post = l.tram ? 3.4 : 5.05
    const posts = l.citRoc
      ? [[0, 3.8, 0.48, 0.84]]
      : [
          [post, -3.5, 0.34, 0.34],
          [post, 3.5, 0.34, 0.34],
        ]
    let passed = false
    for (let i = -168; i <= 0; i++) {
      const t = i / 20
      const q = approach(st, r, 0, t)
      if (slidesIn(r)) alignGlide(st, q, t)
      const shot = boardingView(st, r, t, q)
      const [x, z] = st.local([q.x, q.z])
      const u = x - shot.range * Math.sin(shot.angle)
      const v = z - shot.range * Math.cos(shot.angle)
      const label = l.name + ' / ' + r.dir + ' at ' + t
      if (Math.abs(v - gateV) < 0.35) {
        const eye = Math.max(q.y + shot.height, st.ground(u, v) + 1.24)
        assert(eye < st.header - 0.56, label)
        passed = true
      }
      if (l.surface) continue
      for (const [px, pz, w, d] of posts) {
        for (let n = 0; n <= 24; n++) {
          const dx = Math.max(0, Math.abs(mix(x, u, n / 24) - px) - w)
          const dz = Math.max(0, Math.abs(mix(z, v, n / 24) - pz) - d)
          assert(Math.hypot(dx, dz) > 0.32, label)
        }
      }
    }
    assert(passed, l.name)
  }
})

test('the board bridges the loading ramp without dipping below the snow on either approach', () => {
  for (const { st, r } of departures) {
    if (!isChair(r.type)) continue
    for (let i = -168; i <= 0; i++) {
      const t = i / 20
      const q = alignGlide(st, approach(st, r, 0, t), t)
      const pitch = q.pitch ?? 0,
        roll = q.roll ?? 0
      for (const d of [-0.52, 0.17, 0.88]) {
        const tip = place(
          q,
          -0.125 * Math.cos(roll),
          d * Math.cos(pitch) - 0.125 * Math.sin(roll) * Math.sin(pitch),
        )
        const y = q.y - d * Math.sin(pitch) - 0.125 * Math.sin(roll) * Math.cos(pitch)
        const deck = st.height(...st.local([tip.x, tip.z])) - 0.041
        assert(y >= Math.max(deck, height(tip.x, tip.z)), r.l.name + ' at ' + t)
      }
    }
  }
})

test('the chair swings behind the accelerating grip, ahead as it brakes and settles before pickup', () => {
  for (const { r } of departures) {
    if (!isChair(r.type)) continue
    const { l, dir } = r
    const { trip } = l.ops
    for (const t of [0, 1, 4.7, 7, trip - 5, trip - 2, trip - 1, trip]) {
      const q = carrierAt(r, t, cable)
      const grip = cable(l, q.s, dir)
      const fore = (q.x - grip.x) * Math.sin(q.yaw) + (q.z - grip.z) * Math.cos(q.yaw)
      assert(Math.abs(Math.hypot(fore, grip.h - q.y) - l.drop) < 1e-6, l.name)
      if (t === 4.7) assert(fore < -0.1, l.name)
      if (t === trip - 5) assert(fore > 0.03, l.name)
      if (t <= 1 || trip - t <= 2) {
        assert.equal(q.swing, 0)
        if (t <= 1 || trip - t <= 1) assert(Math.abs(q.pitch) < 1e-6, l.name)
      }
    }
    for (const p of l.poles.slice(1, -1)) {
      const before = cable(l, p.s - 0.01, dir)
      const after = cable(l, p.s + 0.01, dir)
      assert(Math.abs(before.pitch - after.pitch) < 0.04, l.name)
      assert(Math.abs((dir === 1 ? after : before).roller - 0.01) < 1e-6)
    }
  }
})

test('the camera clears the rope and passes under the guides on steep descents in both directions', () => {
  for (const { r } of departures) {
    const { l, dir } = r
    if (l.surface) continue
    const chair = isChair(r.type)
    for (let i = 0; i <= 80; i++) {
      for (const t of [i / 10, l.ops.trip - i / 10]) {
        const carrier = carrierAt(r, t, cable)
        const q = occupant(carrier, r, 0)
        const ride = { ...r, s: carrier.s }
        const span = openSpan(ride)
        const angle = lineAngle(r, span, t, false)
        const high = q.y + (l.tram ? 3.5 : chair ? 1.74 : 1.55)
        for (const wide of [0, 0.52]) {
          const range = (1 + wide * span) * (l.tram ? 14 : chair ? 5.84 : 7.4)
          const yaw = carrier.yaw + angle
          const x = q.x - range * Math.sin(yaw)
          const z = q.z - range * Math.cos(yaw)
          const y = Math.max(height(x, z) + 1.24, belowRope(ride, cable, range, angle, span, high))
          const s = ride.s - dir * range * Math.cos(angle)
          const near = cable(l, s, dir)
          const lateral = Math.hypot(x - near.x, z - near.z) - (l.tram ? 0.333 : 0)
          assert(Math.hypot(lateral, y - near.h) > 0.5, l.name + ' rope at ' + t)
          if (Math.min(s, l.len - s) < 5 && !span) assert(y < near.h - 0.55, l.name + ' roof at ' + t)
        }
      }
    }
  }
})

test('the tram stays between the camera and the lattice towers in both directions', () => {
  for (const { r } of departures) {
    if (!r.l.tram) continue
    for (const tower of r.l.poles.slice(1, -1)) {
      const span = openSpan({ ...r, s: tower.s })
      for (const panorama of [true, false]) {
        for (let t = 0; t < 62; t++) {
          const angle = lineAngle(r, span, t, panorama)
          const cameraSide = -Math.sin(angle) * r.dir
          assert(cameraSide * tower.offset < 0)
        }
      }
    }
  }
})
