import { readFileSync } from 'node:fs'
import { height } from './height.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { liftLines } from '../src/lift-lines.js'
import { slideBox } from '../src/contacts.js'
import { bearing, distance, point, wrap } from '../src/routes.js'
import { fallLine, motion, rideStep, tick, walkStep } from '../src/motion.js'
import { createSnowSurface, deepSnow } from '../src/snow-surface.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))

const { landing, cable, footprints, buildings, liftClear, lanes } = liftLines(atlas, height)
const solids = footprints.concat(buildings, lanes)

test('both ends of every lift have a clear walkable exit near the terminal', () => {
  for (const l of atlas.lifts)
    for (const top of [false, true]) {
      const p = landing(l, top)
      assert(distance(p, l.p.at(top ? -1 : 0)) < 13, l.name)
      assert(liftClear(...p), l.name)
      assert(!solids.some((box) => slideBox([...p], box, 1)), l.name)
    }
})

test('summit exits near a café have a straight walk to its terrace without crossing the terminal', () => {
  let checked = 0
  for (const l of atlas.lifts) {
    const hut = atlas.huts.find((h) => distance(h.p, l.p.at(-1)) <= 40)
    if (!hut) continue
    const p = landing(l),
      yaw = bearing(p, hut.p),
      walker = motion(yaw)
    const uphill = fallLine(height, hut.p, 5).yaw + Math.PI
    assert(Math.abs(wrap(bearing(hut.p, p) - uphill)) <= 0.91, l.name)
    const near = solids.filter((b) => distance(hut.p, b) < 56 + Math.hypot(b[2], b[3]) * 0.5)
    for (let i = 0; i < 25 / tick && distance(p, hut.p) > 4; i++) {
      walkStep(walker, tick, yaw, 0, 1, true, fallLine(height, p))
      p[0] += walker.vx * tick
      p[1] += walker.vz * tick
      assert(!near.some((b) => slideBox(p.slice(), b, 1)), l.name)
    }
    assert(distance(p, hut.p) <= 4, l.name)
    checked++
  }
  assert(checked > 0)
})

test('automatic downhill starts at summit exits clear solid buildings and supports', () => {
  const snow = createSnowSurface(atlas.runs)
  for (const l of atlas.lifts) {
    const start = landing(l)
    const near = solids.filter((b) => distance(start, b) < 20 + Math.hypot(b[2], b[3]) / 2)
    for (const hour of ['packed', 'deep', 8, 12, 15, 17]) {
      const p = [...start]
      const rider = motion(fallLine(height, p).yaw)
      for (let i = 0; i < 8 / tick && distance(p, start) < 16; i++) {
        const surface = hour === 'packed' ? false : hour === 'deep' ? deepSnow : snow.sample(p, hour)
        rideStep(rider, tick, fallLine(height, p), 0, false, false, surface)
        p[0] += rider.vx * tick
        p[1] += rider.vz * tick
        assert(!near.some((b) => slideBox([...p], b, 1.1)), l.name + ' · ' + hour)
      }
      assert(distance(p, start) > 1, l.name + ' · ' + hour)
    }
  }
})

test('lift track stays above the DEM and reverses heading on the return cable', () => {
  for (const l of atlas.lifts) {
    const n = Math.ceil(l.len * 2)
    for (let i = 0; i <= n; i++) {
      const s = (l.len * i) / n
      const up = cable(l, s)
      assert(up.y > height(up.x, up.z), l.name)
      if (l.surface) continue
      const down = cable(l, s, -1)
      assert(down.y > height(down.x, down.z), l.name)
      assert(Math.abs(wrap(down.yaw - up.yaw - Math.PI)) < 1e-6, l.name)
      const gap = Math.hypot(down.x - up.x, down.z - up.z)
      assert(Math.abs(gap - 2 * l.gauge) < 0.1, l.name)
      if (l.type !== 'chair_lift') {
        const [w, d, drop] = l.tram ? [1.58, 3.79, 0.21] : [1.28, 1.03, 0.282]
        for (const q of [up, down])
          for (const u of [-w, w])
            for (const v of [-d, d]) {
              const corner = point(point([q.x, q.z], q.yaw, v), q.yaw + Math.PI / 2, u)
              assert(q.y - drop > height(...corner), l.name)
            }
      }
    }
  }
})
