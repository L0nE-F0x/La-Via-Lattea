import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { at, bearing, point } from '../src/routes.js'
import { mountainRoad, openPortals, tunnelDepth, tunnels } from '../src/road.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const road = mountainRoad(atlas.road, height)
const across = (s, d) => point(at(road, s), bearing(at(road, s - 7), at(road, s + 7)) + Math.PI / 2, d)

test('headlight edges behind each tunnel wall stay on the road grade below the ridge', () => {
  for (const [start, end] of tunnels) {
    for (let s = start + 55; s < end - 55; s += 5) {
      const centre = road.asphalt(...at(road, s))
      for (const offset of [-26, -14, -9, 9, 14, 26]) {
        const p = across(s, offset)
        assert(Math.abs(road.asphalt(...p) - centre) < 0.6, 'headlight at ' + s + ' m')
      }
    }
  }
})

test('the pass stays graded through hairpins, in both lanes and under both ridges', () => {
  assert(Math.abs(road.len - 20949.69) < 0.02)
  for (let s = 1; s < road.len - 1; s++) {
    const yaw = bearing(at(road, s - 7), at(road, s + 7))
    for (const lateral of [-2.9, -1.85, 0, 1.85, 2.9]) {
      const p = across(s, lateral)
      const grade = (a) => Math.abs(road.asphalt(...point(p, a, 1)) - road.asphalt(...point(p, a, -1))) / 2
      assert(grade(yaw) < (lateral ? 0.18 : 0.12), 'longitudinal slope at ' + s)
      assert(grade(yaw + Math.PI / 2) < 0.05, 'side slope at ' + s)
      const gap = road.terrain(...p) - road.asphalt(...p)
      if (tunnelDepth(s) < 0) assert(Math.abs(gap + 0.161) < 1e-6, 'pavement at ' + s)
      if (tunnelDepth(s) > 13) assert(gap > 9, 'ceiling at ' + s)
    }
  }
  for (const [start, end] of tunnels) {
    const p = at(road, (start + end) / 2)
    assert.equal(road.terrain(...p), height(...p), 'the mountain continues above the vault')
  }
  for (const [x, z] of [...atlas.areas.map((a) => a.p), ...atlas.runs[55].p]) {
    assert.equal(road.terrain(x, z), height(x, z), 'village spawns and Standard stay on the survey')
  }
})

test('the Claviere exit clears the two ski crossings and the chalet above the road', () => {
  for (const s of [18707, 18747, 18828]) {
    for (const d of [-4, 0, 4]) {
      const p = across(s, d)
      assert.equal(road.terrain(...p), height(...p))
      assert(height(...p) - road.asphalt(...p) > 10)
    }
  }
  const [x, z, w, d, yaw] = atlas.houses.find(([x, z]) => x === -10595.1 && z === 2581)
  for (const u of [-w / 2, w / 2])
    for (const v of [-d / 2, d / 2]) {
      const corner = point(point([x, z], yaw, v), yaw + Math.PI / 2, u)
      assert(road.terrain(x, z) - road.terrain(...corner) < 6.24, 'basement reaches the snow')
    }
})

// Use the same row order, world grid alignment and diagonals as terrain.patch.
// A wall across either triangle would intersect a ray down from the chase eye.
test('terrain leaves all four portals open and restores its indices after recentering', () => {
  for (const step of [1.5, 2]) {
    const n = 41
    const geometry = new T.BufferGeometry()
    const pos = new T.Float32BufferAttribute(new Float32Array(n * n * 3), 3)
    geometry.setAttribute('position', pos)
    const original = []
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < n - 1; j++) {
        const k = i * n + j
        original.push(k, k + n, k + 1, k + 1, k + n, k + n + 1)
      }
    geometry.setIndex(original)
    const changed = []
    for (const [x, z] of road.portals) {
      const x0 = (Math.round(x / step) - 20) * step
      const z0 = (Math.round(z / step) - 20) * step
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const X = x0 + j * step,
            Z = z0 + i * step
          pos.setXYZ(i * n + j, X, road.terrain(X, Z), Z)
        }
      openPortals(road.portals, geometry, step, n, changed)
      assert(changed.length > 0 && changed.length < 50)
      const array = geometry.index.array
      for (let k = 0; k < array.length; k += 3) {
        const a = array[k],
          b = array[k + 1],
          c = array[k + 2]
        if (a === b) continue
        const X = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
        const Z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3
        if (Math.hypot(X - x, Z - z) > 6) continue
        const ys = [pos.getY(a), pos.getY(b), pos.getY(c)]
        const pavement = road.asphalt(X, Z)
        assert(
          Math.max(...ys) < pavement + 0.2 || Math.min(...ys) > pavement + 7,
          'clear portal at ' + [x, z],
        )
      }
      openPortals([], geometry, step, n, changed)
      assert.deepEqual([...geometry.index.array], original)
    }
  }
})
