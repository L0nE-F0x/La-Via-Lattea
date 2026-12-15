import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import assert from 'node:assert/strict'
import { liftLines } from '../src/lift-lines.js'
import { slideBox } from '../src/contacts.js'
import { distance, point, wrap } from '../src/routes.js'
import { mix } from '../src/geometry.js'
import { fallLine, motion, rideStep, tick } from '../src/motion.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
// Read the DEM independently of the renderer. The atlas is entirely
// inside the grid, so this sampler needs no boundary clamping.
const data = gunzipSync(readFileSync('public/height.vl'))
const grid = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
function height(x, z) {
  const u = (x + 32768) / 24,
    v = (z + 24576) / 24
  const i = Math.floor(u),
    j = Math.floor(v),
    k = i + j * 2048
  const sample = (start) => mix(grid[start], grid[start + 1], u - i)
  return mix(sample(k), sample(k + 2048), v - j) / 8
}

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

test('automatic downhill starts at summit exits clear solid buildings and supports', () => {
  for (const l of atlas.lifts) {
    const start = landing(l),
      p = [...start]
    const near = solids.filter((b) => distance(start, b) < 20 + Math.hypot(b[2], b[3]) / 2)
    const rider = motion(fallLine(height, p).yaw)
    for (let i = 0; i < 8 / tick && distance(p, start) < 16; i++) {
      rideStep(rider, tick, fallLine(height, p), 0, false, false, false)
      p[0] += rider.vx * tick
      p[1] += rider.vz * tick
      assert(!near.some((b) => slideBox([...p], b, 1.1)), l.name)
    }
    assert(distance(p, start) > 1, l.name)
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
