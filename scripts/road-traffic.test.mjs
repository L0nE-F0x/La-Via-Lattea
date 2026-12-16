import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { clamp, mix, random } from '../src/geometry.js'
import { at, bearing, distance, nearest, point, wrap } from '../src/routes.js'
import { mountainRoad, tunnelDepth, tunnels } from '../src/road.js'
import { clearance, createRoadTraffic, trafficModel, trafficRing, vehiclePose } from '../src/road-traffic.js'
import { builders, kinds } from '../src/traffic-vehicles.js'
import { height } from './height.mjs'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const road = mountainRoad(atlas.road, height)
const ring = trafficRing(road)
const noon = { hour: 12 }

function resort(options) {
  const camera = new T.PerspectiveCamera()
  const view = { scene: new T.Scene(), camera, terrain: { height: road.terrain } }
  return { view, camera, traffic: createRoadTraffic(view, atlas, { road }, options) }
}
// The drive from game.js, with its chase camera and the keepRight hook.
function* drive(
  game,
  dir,
  { from = 11, throttle = () => 0, steer = () => 0, start = 0, until = 1e9, fps = 60, behind = false } = {},
) {
  const { traffic, camera } = game
  const tick = 1 / 120
  let s = dir > 0 ? from : road.len - from,
    speed = 10,
    offset = -1.85,
    turn = 0,
    time = start,
    next = start
  let yaw = bearing(at(road, s), at(road, s + dir * 10))
  while (time - start < until) {
    turn = mix(turn, steer(time - start), 1 - Math.exp(-9 * tick))
    speed = clamp(speed + throttle(time - start) * tick, 0, 42)
    const bend = wrap(bearing(at(road, s + dir * 7), at(road, s + dir * 25)) - yaw)
    speed = mix(speed, Math.min(speed, Math.max(8, 42 - 31 * Math.abs(bend))), tick * 4)
    s = clamp(s + speed * tick * dir, 0, road.len)
    if (s === 0 || s === road.len) return
    offset = clamp(offset + turn * tick * 4, -2.9, 2.9)
    offset = traffic.keepRight(offset, tick, { s, dir, speed })
    yaw += wrap(bearing(at(road, s - 3 * dir), at(road, s + 7 * dir)) - yaw) * tick * 9
    const p = point(at(road, s), yaw + Math.PI / 2, offset)
    time += tick
    if (time < next) continue
    next += 1 / fps
    const y = road.asphalt(...p)
    const eye = point(p, yaw, behind ? 7.8 : -7.8)
    camera.position.set(eye[0], y + 3.65, eye[1])
    camera.lookAt(p[0], y + 1.7, p[1])
    traffic.update(p, time, noon, 'drive', { s, dir, offset, speed, yaw })
    yield { p, s, dir, speed, offset, yaw, time }
  }
}
const box = (c, pose) => [...pose.p, pose.yaw, c.kind.half, c.kind.front, c.kind.rear]

test('one closed circuit keeps right in both directions and turns at either village', () => {
  assert(Math.abs(ring.len - 2 * road.len) < 80)
  let last = ring.place(ring.len - ring.step),
    heading = null
  for (let i = 0; i <= ring.n; i++) {
    const p = ring.place(i * ring.step)
    const step = distance(last, p)
    assert(step > 0.85 && step < 1.05, 'even spacing at ' + i)
    const yaw = bearing(last, p)
    if (heading !== null) assert(Math.abs(wrap(yaw - heading)) < 0.5, 'no kink at ' + ring.s[i % ring.n])
    heading = yaw
    last = p
  }
  for (const dir of [1, -1])
    for (let s = 60; s < road.len - 60; s += 7) {
      const p = ring.place(ring.find(dir, s))
      const centre = nearest(road, p)
      const yaw = bearing(at(road, centre.s - 4), at(road, centre.s + 4)) + (dir > 0 ? 0 : Math.PI)
      const c = at(road, centre.s)
      // Positive to the driver's right.
      const right = -(p[0] - c[0]) * Math.cos(yaw) + (p[1] - c[1]) * Math.sin(yaw)
      assert(right > 0.15 && right < 3.1, `lane ${dir} at ${s}: ${right}`)
    }
  const turns = Array.from(ring.side).filter((v) => v === 0).length
  assert(turns > 25 && turns < 60, 'two short turning circles')
})

test('the widest vehicle clears every marker post, even hugging the verge', () => {
  // Placed by scenery.js every 35 m, 5.13 m either side of the centre line.
  const posts = []
  for (let d = 0; d < road.len; d += 35) {
    if (tunnelDepth(d) > -2) continue
    const yaw = bearing(at(road, d), at(road, d + 2))
    for (const side of [-1, 1])
      posts.push([...point(at(road, d), yaw + 1.57, 5.13 * side), yaw, 0.06, 0.08, 0.08])
  }
  for (const kind of Object.values(kinds)) {
    // Drivers only move over in a lane, never on the turning circles.
    for (const shift of [0, 4.3 - 2.05 - kind.half])
      for (const post of posts)
        for (const { q } of ring.near(post[0], post[1], 7))
          for (let d = -5; d <= 5; d += 0.5) {
            const pose = vehiclePose(ring, road, kind, q + d, shift)
            if (shift && (pose.s < 60 || pose.s > road.len - 60)) continue
            assert(clearance(box({ kind }, pose), post) > 0.08, `post at ${pose.s | 0}, shift ${shift}`)
          }
  }
})

test('every tyre meets the asphalt through hairpins, over both grades and inside both tunnels', () => {
  for (const [type, kind] of Object.entries(kinds))
    for (let q = 3; q < ring.len; q += 19) {
      const pose = vehiclePose(ring, road, kind, q)
      const matrix = new T.Matrix4().makeRotationFromEuler(
        new T.Euler(pose.pitch, pose.yaw, pose.roll, 'YXZ'),
      )
      ;[kind.wheelbase / 2, -kind.wheelbase / 2]
        .flatMap((z) => [kind.track, -kind.track].map((x) => new T.Vector3(x, 0, z)))
        .forEach((v, i) => {
          v.applyMatrix4(matrix)
          const x = pose.p[0] + v.x,
            z = pose.p[1] + v.z
          assert(Math.abs(pose.y + v.y - road.asphalt(x, z)) < 0.1, `${type} wheel ${i} at ${pose.s | 0}`)
          assert(nearest({ ...road }, [x, z]).d < 7.1, 'inside the graded width')
        })
    }
})

test('drives in both directions meet traffic early and often without touching it', () => {
  const game = resort()
  let time = 0
  for (const dir of [1, -1]) {
    let first = null
    for (const { p, s, yaw, time: now } of drive(game, dir, { start: time, throttle: () => 12 })) {
      const begun = time
      const { vehicles, encounters } = game.traffic.status()
      if (first === null && encounters.length) first = now - begun
      for (const v of vehicles) {
        // Nothing to drive into from behind.
        if (v.lane === dir) assert((v.s - s) * dir < -4, 'the lane ahead is clear at ' + s)
        if (v.distance > 14) continue
        const k = kinds[v.type]
        const gap = clearance([...p, yaw, 1.035, 2.2, 2.2], [...v.p, v.yaw, k.half, k.front, k.rear])
        assert(gap > 0.5, `${v.type} passes ${gap.toFixed(2)} m away at ${s | 0}`)
      }
    }
    const { encounters } = game.traffic.status()
    assert(first < 9, 'first vehicle after ' + first)
    assert(encounters.length > 55 && encounters.length < 110, encounters.length + ' vehicles met')
    const gaps = encounters.slice(1).map((e, i) => e.time - encounters[i].time)
    assert(Math.max(...gaps) < 32, 'no empty half of the pass')
    assert.equal(new Set(encounters.map((e) => e.type)).size, 4, 'the whole fleet takes part')
    time = encounters.at(-1).time + 60
    game.traffic.update(at(road, dir > 0 ? road.len : 0), time, noon, 'walk')
    assert.equal(game.traffic.status().mode, 'ambient')
  }
})

test('crossing the dashes makes oncoming drivers brake, move over and flash', () => {
  const game = resort()
  let flashed = 0,
    braked = 0,
    closest = Infinity,
    widest = -3
  for (const dir of [1, -1]) {
    const start = dir > 0 ? 0 : 2000
    for (const { p, yaw, offset } of drive(game, dir, {
      start,
      throttle: () => 12,
      steer: (t) => (Math.sin(t * 0.7) > 0 ? 1 : -1),
    })) {
      widest = Math.max(widest, offset)
      for (const v of game.traffic.status().vehicles) {
        if (v.distance > 60) break
        flashed += v.flash
        braked += v.braking > 0.5
        if (v.distance > 14) continue
        const k = kinds[v.type]
        closest = Math.min(
          closest,
          clearance([...p, yaw, 1.035, 2.2, 2.2], [...v.p, v.yaw, k.half, k.front, k.rear]),
        )
      }
    }
    game.traffic.update([0, 0], start + 1500, noon, 'walk')
  }
  assert(widest > 2.8, 'the empty road keeps its full width')
  assert(flashed > 30 && braked > 30)
  assert(closest > 0.2, 'closest pass ' + closest)
})

test('a driver waits for a car stopped across the lane, then both get away cleanly', () => {
  for (const dir of [1, -1]) {
    const game = resort()
    let waiting = 0,
      nearestWait = Infinity,
      passed = 0
    const steer = (t) => (t < 4 ? 1 : 0)
    const throttle = (t) => (t < 2 ? 0 : t < 45 ? -24 : 6)
    for (const { p, yaw, speed, offset, time } of drive(game, dir, { steer, throttle, until: 75 })) {
      for (const v of game.traffic.status().vehicles) {
        if (v.distance > 25) break
        const k = kinds[v.type]
        const gap = clearance([...p, yaw, 1.035, 2.2, 2.2], [...v.p, v.yaw, k.half, k.front, k.rear])
        assert(gap > 0.2, `${gap.toFixed(2)} m from a ${v.type} after ${time.toFixed(1)} s`)
        if (speed < 0.1 && offset > 1 && v.speed < 0.1 && v.lane === -dir) {
          waiting++
          nearestWait = Math.min(nearestWait, gap)
          assert.equal(v.braking, 1)
        }
      }
      if (time > 46) passed = game.traffic.status().encounters.length
    }
    assert(waiting > 600, 'waits for as long as the lane is blocked')
    assert(nearestWait > 4, 'leaves room to pull back across')
    assert(passed > 0, 'and carries on afterwards')
  }
})

test('the assist leaves steering alone in the right-hand lane and on a clear road', () => {
  const { traffic } = resort()
  traffic.update(at(road, 11), 0, noon, 'drive', { s: 11, dir: 1, offset: -1.85, speed: 10, yaw: 0 })
  const next = traffic.status().next
  assert(next.ahead > 150)
  for (const offset of [-2.9, -1.85, 0, 2.9])
    assert.equal(traffic.keepRight(offset, 1 / 60, { s: 11, dir: 1, speed: 10 }), offset)
  const s = next.s - 14
  for (const offset of [-2.9, -1.85, -0.6])
    assert.equal(traffic.keepRight(offset, 1 / 60, { s, dir: 1, speed: 20 }), offset)
  // Approach at 72 km/h from well inside the other lane, pulling the wheel
  // further over all the way. Nobody should notice a snap.
  let offset = 2.9
  for (let d = 90; d > 8; d -= 20 / 120) {
    const eased = traffic.keepRight(Math.min(2.9, offset + 4 / 120), 1 / 120, {
      s: next.s - d,
      dir: 1,
      speed: 20,
    })
    assert(Math.abs(eased - offset) < 0.07, `${((offset - eased) * 120).toFixed(1)} m/s sideways at ${d} m`)
    offset = eased
  }
  assert(offset < 1, 'back on the right side of the dashes in time')
  // Nothing slides sideways at a standstill.
  assert.equal(traffic.keepRight(2.9, 1 / 60, { s, dir: 1, speed: 0 }), 2.9)
})

test('erratic steering, braking and stopping in the wrong lane never ends in a collision', () => {
  const game = resort()
  const rng = random(77)
  let start = 0,
    met = 0
  for (let run = 0; run < 8; run++) {
    const dir = run % 2 ? -1 : 1
    let next = -1,
      wheel = 0,
      pedal = 0
    const choose = (t) => {
      if (t < next) return
      next = t + 0.3 + 3 * rng()
      wheel = [-1, 0, 1, 1][Math.floor(4 * rng())]
      pedal = [12, 12, 0, -24][Math.floor(4 * rng())]
    }
    const inputs = {
      steer: (t) => (choose(t), wheel),
      throttle: (t) => (choose(t), pedal),
    }
    for (const { p, yaw } of drive(game, dir, { start, until: 1200, fps: 30, ...inputs })) {
      for (const v of game.traffic.status().vehicles) {
        if (v.distance > 14) break
        const k = kinds[v.type]
        const gap = clearance([...p, yaw, 1.035, 2.2, 2.2], [...v.p, v.yaw, k.half, k.front, k.rear])
        assert(gap > 0.05, `${gap.toFixed(2)} m from a ${v.type} at ${v.s | 0}, run ${run}`)
      }
    }
    met += game.traffic.status().encounters.length
    start += 1300
    game.traffic.update([0, 0], start - 1, noon, 'walk')
  }
  assert(met > 550)
})

test('traffic keeps its distance for a quarter of an hour on the open circuit', () => {
  const model = trafficModel(road)
  model.seed()
  const speeds = []
  let queue = 0
  for (let i = 0; i < 15 * 60 * 30; i++) {
    model.step(1 / 30)
    const { order } = model
    for (let k = 0; k < order.length; k++) {
      const c = order[k],
        o = order[(k + 1) % order.length]
      const gap = model.ring.wrap(o.q - c.q) - o.kind.rear - c.kind.front
      assert(gap > 1.2, `${gap} m behind a ${o.type} at ${i / 30}`)
      assert(c.a >= -7.6 && c.v < 22)
      if (c.v < 0.1) queue++
    }
    if (i % 900) continue
    const poses = order.map((c) => [c, vehiclePose(model.ring, road, c.kind, c.q, c.shift)])
    speeds.push(...order.map((c) => c.v))
    for (const [a, pa] of poses)
      for (const [b, pb] of poses) {
        if (a.id >= b.id || distance(pa.p, pb.p) > 14) continue
        assert(clearance(box(a, pa), box(b, pb)) > 0, `${a.type} and ${b.type} at ${pa.s | 0}`)
      }
  }
  assert.equal(queue, 0, 'nobody stops without a reason')
  speeds.sort((a, b) => a - b)
  const middle = speeds[speeds.length >> 1]
  assert(middle > 9 && middle < 17, 'a believable mountain pace: ' + middle)
})

test('the same road whatever the display rate, and no leap after a pause', () => {
  const state = (fps) => {
    const { traffic } = resort()
    const p = at(road, 3000)
    for (let i = 0; i <= 40 * fps; i++) traffic.update(p, i / fps, noon, 'lift')
    return traffic.model.order.map((c) => [c.id, c.q])
  }
  const slow = state(30)
  for (const fps of [60, 144]) {
    const fast = state(fps)
    assert.equal(fast.length, slow.length)
    fast.forEach(([id, q], i) => {
      assert.equal(id, slow[i][0])
      // A tick either side of the sample is a rounding matter.
      assert(Math.abs(ring.ahead(q, slow[i][1])) < 0.75, fps + ' fps')
    })
  }
  const { traffic } = resort()
  traffic.update([0, 0], 0, noon, 'walk')
  traffic.update([0, 0], 1 / 60, noon, 'walk')
  const before = traffic.model.order.map((c) => c.q)
  traffic.update([0, 0], 600, noon, 'walk')
  traffic.model.order.forEach((c, i) => assert(Math.abs(ring.ahead(before[i], c.q)) < 11))
})

test('a stopped player never jams the turning circle, and a restart begins afresh', () => {
  for (const dir of [1, -1]) {
    const game = resort()
    let standing = 0
    const state = { s: 0, time: 0 }
    for (const step of drive(game, dir, { throttle: () => -24, until: 240 })) {
      Object.assign(state, step)
      standing = Math.max(standing, game.traffic.model.order.filter((c) => c.v < 0.1).length)
      for (const v of game.traffic.status().vehicles) {
        if (v.distance > 14) break
        const k = kinds[v.type]
        assert(
          clearance([...step.p, step.yaw, 1.035, 2.2, 2.2], [...v.p, v.yaw, k.half, k.front, k.rear]) > 0.5,
        )
      }
    }
    assert(standing <= 1, standing + ' vehicles at a stand')
    assert(game.traffic.status().encounters.length > 5, 'traffic still passes')
    const { encounters } = game.traffic.status()
    assert(encounters.every((e) => e.clearance > 0.5))
    // R, or getting back in the car at the same village.
    const s = dir > 0 ? 11 : road.len - 11
    game.traffic.update([0, 0], state.time + 0.1, noon, 'walk')
    game.traffic.update(at(road, s), state.time + 0.2, noon, 'drive', {
      s,
      dir,
      offset: -1.85,
      speed: 10,
      yaw: 0,
    })
    const fresh = game.traffic.status()
    assert.equal(fresh.encounters.length, 0)
    assert(fresh.next.ahead > 180 && fresh.next.ahead < 280)
  }
})

test('a follower holds back from the rear bumper and the chase camera', () => {
  const game = resort()
  // Look back down the road so that nobody is released from sight.
  const { order } = game.traffic.model
  let tightest = Infinity,
    seen = 0
  const stopAndGo = (t) => (t < 12 ? 0 : t < 90 ? -24 : 0.6)
  for (const { s, dir } of drive(game, 1, { throttle: stopAndGo, until: 130, behind: true })) {
    for (const c of order) {
      if (ring.side[ring.index(c.q)] !== dir) continue
      const gap = ring.ahead(c.q, ring.find(dir, s)) - 2.2 - c.kind.front
      if (gap < -5) continue
      seen++
      tightest = Math.min(tightest, gap)
    }
  }
  assert(seen > 100, 'a vehicle turned and followed')
  assert(tightest > 11, 'closest follower ' + tightest)
})

test('walkers and crossing skiers stop the traffic, and have a body to lean on', () => {
  const { traffic } = resort()
  const s = 900,
    p = at(road, s)
  let halted = 0
  for (let i = 0; i < 90 * 60; i++) {
    traffic.update(p, i / 60, noon, 'walk')
    if (i < 600) continue
    for (const v of traffic.status().vehicles) {
      if (v.distance > 12) break
      const k = kinds[v.type]
      const gap = clearance([...p, 0, 0.42, 0.42, 0.42], [...v.p, v.yaw, k.half, k.front, k.rear])
      assert(gap > 0, 'the road is blocked by a person')
      halted += v.speed < 0.1 && v.braking === 1
    }
  }
  assert(halted > 600, 'drivers wait with their brakes on')
  const solid = traffic.boxes(p)
  assert(solid.length >= 1)
  for (const [x, z, w, d, yaw] of solid) assert([x, z, w, d, yaw].every(Number.isFinite) && w < d)
  // Someone else on the road counts just the same, walking out of the trees.
  const other = resort().traffic
  const guest = { x: p[0], z: p[1], vx: 0, vz: 0 }
  for (let i = 0; i < 60 * 60; i++) other.update(point(p, 0, 60), i / 60, noon, 'walk', null, [guest])
  assert(other.model.order.some((c) => c.v < 0.1 && distance(ring.place(c.q), p) < 14))
})

test('a replay shows the recorded traffic and leaves the live road where it was', () => {
  const { traffic } = resort()
  const p = at(road, 1400)
  const tape = new Map()
  for (let i = 0; i <= 50 * 60; i++) {
    traffic.update(p, i / 60, noon, 'ride')
    if (i % 150 === 0) tape.set(i / 60, traffic.status().vehicles)
  }
  const live = traffic.model.order.map((c) => c.q)
  let compared = 0
  for (const [time, was] of [...tape].filter(([t]) => t > 6 && t < 49)) {
    traffic.update(p, time, noon, 'ride')
    assert.equal(traffic.status().mode, 'replay')
    assert.deepEqual(traffic.boxes(p), [])
    const now = new Map(traffic.status().vehicles.map((v) => [v.id, v]))
    for (const v of was) {
      if (v.distance > 600) continue
      assert(distance(v.p, now.get(v.id).p) < 0.5)
      compared++
    }
  }
  assert(compared > 10)
  assert.deepEqual(
    traffic.model.order.map((c) => c.q),
    live,
  )
  traffic.update(p, 50 + 1 / 60, noon, 'ride')
  assert.equal(traffic.status().mode, 'ambient')
})

test('cabin light gives way to the bore over the length of a portal, both ways', () => {
  for (const [a, b] of tunnels)
    for (const dir of [1, -1]) {
      let previous = null
      const [enter, leave] = dir > 0 ? [a, b] : [b, a]
      for (let d = -40; d < 40; d += 0.5) {
        const { cover } = vehiclePose(ring, road, kinds.bus, ring.find(dir, enter + d * dir))
        if (previous !== null) assert(cover >= previous - 1e-6 && cover - previous < 0.16)
        previous = cover
      }
      assert.equal(previous, 1)
      assert.equal(vehiclePose(ring, road, kinds.bus, ring.find(dir, leave + 30 * dir)).cover, 0)
    }
})

test('original models fit their contact boxes and stay within the drawing budget', () => {
  for (const type of Object.keys(kinds)) {
    const kind = kinds[type]
    for (const fine of [true, false]) {
      const g = builders[type](fine)
      const { position, normal, coat } = g.attributes
      for (const a of [position, normal, coat]) assert(a.array.every(Number.isFinite))
      const { min, max } = g.boundingBox
      assert(Math.abs(max.z - kind.front) < 0.08 && Math.abs(min.z + kind.rear) < 0.16, type)
      // Mirrors may overhang. The body clears the ground and the arches.
      assert(max.x < kind.half + 0.32 && min.y > 0.18)
      assert(position.count / 3 < (fine ? 15000 : 9000))
    }
  }
  const { traffic } = resort()
  let most = 0,
    triangles = 0
  for (let s = 100; s < road.len; s += 1500) {
    traffic.update(at(road, s), s, noon, 'walk')
    const { visible, draws } = traffic.status()
    most = Math.max(most, visible)
    triangles = Math.max(triangles, draws.triangles)
    assert(draws.calls <= 15)
  }
  assert(most < 32, most + ' vehicles in range')
  assert(triangles < 320000, triangles + ' triangles')
})
