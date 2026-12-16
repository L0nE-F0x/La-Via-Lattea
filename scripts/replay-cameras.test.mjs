import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three/webgpu'
import { V, clamp } from '../src/geometry.js'
import { loadClip } from '../src/replay-clip.js'
import { cameras, freeCamera, guard, snowLift, soften } from '../src/replay-cameras.js'
import { director, slowMotion } from '../src/replay-director.js'
import { createRecorder } from '../src/replay-recorder.js'
import { createReplay } from '../src/replay.js'
import { at, nearest } from '../src/routes.js'
import { atlas, beside, jumpAt, markers, piste, ride, snowHeight, standIn } from './replay-ride.mjs'

const moving = ['chase', 'front', 'side', 'orbit', 'drone']
const pistes = ['Kandahar Agnelli', 'Kandahar Nasi bis', '1', '2', 'Standard', '3', '4', 'Baby dx']

function film(name, pilot = jumpAt(5, { flip: -1, grab: 1 }), seconds = 12) {
  const line = piste(name)
  const view = standIn()
  const replay = createReplay({ view })
  ride(view, { line, s: Math.min(60, line.len * 0.3), seconds, pilot })
  replay.open({ last: seconds })
  return loadClip(replay.save())
}
const footage = new Map()
const film2 = (name) => footage.get(name) ?? footage.set(name, film(name)).get(name)
const body = (f) => V(f.p.x, f.p.y + 0.95 - 0.5 * (f.fall?.tilt ?? 0), f.p.z)

// Measure the line from the lens to the rider against every trunk and the snow.
function sight(clip, eye, centre) {
  const dx = eye.x - centre.x,
    dz = eye.z - centre.z
  let trunk = Infinity,
    snow = Infinity
  for (const [x, z, r] of clip.trees) {
    const u = clamp(((x - centre.x) * dx + (z - centre.z) * dz) / (dx * dx + dz * dz))
    trunk = Math.min(trunk, Math.hypot(centre.x + dx * u - x, centre.z + dz * u - z) - (r - 0.42))
  }
  for (let i = 1; i <= 30; i++) {
    const q = centre.clone().lerp(eye, i / 30)
    snow = Math.min(snow, q.y - snowHeight(q.x, q.z))
  }
  return { trunk, snow }
}

// Frame the rider with the same lens maths as the renderer.
function framing(shot, centre, aspect = 16 / 9) {
  const camera = new PerspectiveCamera(shot.fov, aspect, 0.1, 500)
  camera.position.copy(shot.eye)
  camera.lookAt(shot.aim)
  camera.updateMatrixWorld()
  const q = centre.clone().project(camera)
  return Math.max(Math.abs(q.x), Math.abs(q.y))
}

function assertClear(clip, name) {
  const direct = director(clip, { height: snowHeight })
  for (const camera of [...moving, 'planted', 'auto']) {
    for (let t = 0; t <= clip.duration; t += 1 / 40) {
      const shot = direct.view(camera, t)
      const centre = body(clip.sample(t))
      const label = `${name} ${camera} ${t.toFixed(2)}`
      const { trunk, snow } = sight(clip, shot.eye, centre)
      assert(trunk > 0.1, 'trunk in the way ' + label)
      assert(snow > 0.2, 'snow in the way ' + label)
      assert(shot.eye.y - snowHeight(shot.eye.x, shot.eye.z) > 0.5, 'buried ' + label)
      assert(shot.eye.distanceTo(centre) > 2.5, 'too close ' + label)
      assert(framing(shot, centre) < 0.5, 'out of frame ' + label)
      assert(shot.fov > 14 && shot.fov < 56)
    }
  }
}

test('every camera keeps the rider in clear view and in frame down eight Sestriere pistes', () => {
  for (const name of pistes) assertClear(film2(name), name)
})

// How near a piste marker comes in front of the lens, for the points of it
// that are in the picture. The game dissolves one from 2.2 m.
function nearestPost({ eye, aim, fov }, posts) {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.11, 500)
  camera.position.copy(eye)
  camera.lookAt(aim)
  camera.updateMatrixWorld()
  let near = Infinity
  for (const [x, z] of posts) {
    if (Math.hypot(x - eye.x, z - eye.z) > 6) continue
    for (let up = 0.1; up <= 2.3; up += 0.2) {
      const q = V(x, snowHeight(x, z) + up, z).applyMatrix4(camera.matrixWorldInverse)
      const depth = -q.z
      q.applyMatrix4(camera.projectionMatrix)
      if (depth > 0.11 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1) near = Math.min(near, depth)
    }
  }
  return near
}

// The first finished section: lower Standard, 70 to 280 m from its start,
// and then the runout. Ride the middle and both edges.
test('the cameras pass the Phase 1 checks on lower Standard and its runout', () => {
  const line = atlas.runs[55]
  assert.equal(line.name, 'Standard')
  for (const [s, x, z] of [
    [70, 512, 624],
    [280, 353, 487],
  ])
    assert(Math.hypot(at(line, s)[0] - x, at(line, s)[1] - z) < 1)
  const posts = markers(line)
  assert.deepEqual([...new Set(posts.map((post) => post[2]))].slice(1, 5), [104, 156, 208, 260])
  for (const lane of [0, 4.5, -4.5]) {
    const view = standIn()
    const replay = createReplay({ view, markers: () => posts })
    const pilot = (t, m) => jumpAt(t < 8 ? 4 : 11, { flip: t < 8 ? -1 : 1, grab: 1 })(t, m)
    ride(view, { line: beside(line, lane), s: 66, seconds: 26, pilot })
    replay.open({ last: Infinity })
    const clip = loadClip(replay.save())
    const along = (t) => {
      const { p } = clip.sample(t)
      return nearest(line, [p.x, p.z]).s
    }
    assert(along(0) < 70 && along(clip.duration) > 385, `${along(0)} to ${along(clip.duration)}`)
    const jumps = clip.moments.filter((m) => m.type === 'jump' && m.flip)
    assert.equal(jumps.length, 2)
    for (const { at, until } of jumps) assert(along(at) > 70 && along(until) < 280)
    assertClear(clip, 'lane ' + lane)
    const direct = director(clip, { height: snowHeight })
    for (const camera of [...moving, 'planted', 'auto'])
      for (let t = 0; t <= clip.duration; t += 1 / 60) {
        const shot = direct.view(camera, t)
        const label = `lane ${lane} ${camera} at ${along(t).toFixed(0)} m`
        assert(sight(clip, shot.eye, body(clip.sample(t))).snow > 0.42, 'close to the snow, ' + label)
        if (camera === 'auto' || camera === 'planted')
          assert(nearestPost(shot, posts) > 2.3, 'a marker flickers, ' + label)
      }
  }
})

// Two tabletops in a row on an even slope, down +z. Each has a ramp to a lip,
// a deck and a landing that drops away behind it, like the big park kickers.
function tabletops({ spin = 0, size = 1 } = {}) {
  const lips = [60, 118]
  const table = (u) => {
    if (u < -8 || u > 40) return 0
    if (u <= 0) return 2.4 * ((u + 8) / 8) ** 1.6
    return u < 14 ? 2.2 + 0.12 * u : 3.88 * (1 - (u - 14) / 26)
  }
  const ground = (x, z) => {
    const side = clamp(1 - (Math.abs(x) - 4.5) / 4)
    return 2000 - 0.24 * z + size * side * lips.reduce((sum, lip) => sum + table(z - lip), 0)
  }
  const recorder = createRecorder()
  let z = 0,
    y = ground(0, 0),
    rise = 0,
    flying = false
  for (let time = 0; time < 12; time += 1 / 120) {
    const pace = 17
    const before = y
    z += pace / 120
    if (!flying && lips.some((lip) => z >= lip && z < lip + 0.5)) flying = true
    if (flying) {
      rise -= 9.81 / 120
      y += rise / 120
      if (y <= ground(0, z)) flying = false
    }
    if (!flying) {
      y = ground(0, z)
      rise = Math.max(1.5, (y - before) * 120)
    }
    recorder.frame({
      time,
      p: V(0, y, z),
      aim: V(0, y + 1, z + 5),
      cam: V(0, y + 2, z - 5),
      kind: 'board',
      rot: 0,
      spin,
      carve: { clearance: y - ground(0, z), flip: 0 },
    })
  }
  return { ground, clip: recorder.capture(0, 12) }
}

test('each of two kickers in a row gets its own shot, and the table never hides the landing', () => {
  const { ground, clip } = tabletops()
  const jumps = clip.moments.filter((m) => m.type === 'jump')
  assert.equal(jumps.length, 2)
  assert(jumps.every((m) => m.airtime > 1.2))
  assert(jumps[1].at - jumps[0].until < 1.8, 'close enough to run into each other')
  const direct = director(clip, { height: ground })
  for (const camera of ['planted', 'auto']) {
    const shots = direct.plan(camera)
    const holds = jumps.map((m) => shots.findIndex((s) => s.from <= m.at && s.to >= m.until))
    assert(holds[0] >= 0 && holds[1] > holds[0], camera + ' shares one shot')
  }
  for (const { id } of cameras.filter((c) => !['ridden', 'free'].includes(c.id)))
    for (let t = 0; t <= clip.duration; t += 1 / 60) {
      const { eye } = direct.view(id, t)
      const centre = body(clip.sample(t))
      for (let i = 1; i <= 40; i++) {
        const q = centre.clone().lerp(eye, i / 40)
        assert(q.y - ground(q.x, q.z) > 0.42, `${id} at ${t.toFixed(2)} loses the rider`)
      }
    }
})

test('trackside films the front of the rider, with no flag in the way', () => {
  // The ride goes towards +z, so the left of the piste is +x.
  const spots = (spin, markers = []) => {
    const { ground, clip } = tabletops({ spin })
    const direct = director(loadClip({ ...clip.save(), markers }), { height: ground })
    const jumps = clip.moments.filter((m) => m.type === 'jump')
    return { ground, clip, direct, jumps, eyes: jumps.map((m) => direct.view('planted', m.at).eye.clone()) }
  }
  const free = spots(0)
  assert(free.eyes.every((eye) => eye.x > 3))
  assert(
    spots(Math.PI).eyes.every((eye) => eye.x < -3),
    'riding switch turns the chest to the other side',
  )
  // Plant a flag near each takeoff, in front of the rider but far from the lens.
  const flags = free.jumps.map((m, i) => {
    const centre = body(free.clip.sample(m.at + 0.15 * (m.until - m.at)))
    const q = centre.clone().lerp(free.eyes[i], 0.25)
    assert(q.distanceTo(free.eyes[i]) > 6)
    return [q.x, q.z, 0.75, q.y + 1 - free.ground(q.x, q.z)]
  })
  const { ground, clip, direct, jumps } = spots(0, flags)
  for (const m of jumps)
    for (let t = m.at; t <= m.until; t += 1 / 60) {
      const centre = body(clip.sample(t)),
        { eye } = direct.view('planted', t)
      for (const [x, z, half, tall] of flags)
        for (let i = 1; i < 100; i++) {
          const q = centre.clone().lerp(eye, i / 100)
          if (q.y - ground(x, z) < tall) assert(Math.hypot(q.x - x, q.z - z) > half, 'a flag hides the rider')
        }
    }
})

test('trackside rises to see over the lip of a bigger kicker', () => {
  const { ground, clip } = tabletops({ size: 1.1 })
  const direct = director(clip, { height: ground })
  for (let t = 0; t <= clip.duration; t += 1 / 60) {
    const { eye } = direct.view('planted', t)
    const centre = body(clip.sample(t))
    for (let i = 1; i <= 40; i++) {
      const q = centre.clone().lerp(eye, i / 40)
      assert(q.y - ground(q.x, q.z) > 0.42, `the lip hides the rider at ${t.toFixed(2)}`)
    }
  }
})

// draw() centres the sun's shadow box and the lamps on this position.
test('a replay draws around the recorded rider, wherever the live one is', () => {
  const view = standIn()
  const replay = createReplay({ view })
  const { log } = ride(view, { line: atlas.runs[55], s: 66, seconds: 14 })
  const [x, , z] = log.at(-1).p3
  replay.open({ last: Infinity })
  replay.pause()
  for (const { id } of cameras)
    for (const u of [0, 0.5]) {
      replay.camera(id)
      replay.seek(u * replay.clip.duration)
      replay.frame(1 / 60)
      const [drawn] = view.calls.at(-1)
      const { p } = replay.clip.sample(u * replay.clip.duration)
      assert.deepEqual({ ...drawn }, { ...p })
      assert(Math.hypot(drawn.x - x, drawn.z - z) > 68, 'further off than the shadow box reaches')
    }
})

test('a ride through the trees pulls the moving cameras in but never loses the rider', () => {
  let close = 0
  for (const name of ['Kandahar Agnelli', '1 tris', '4']) {
    const clip = film(name, (t) => (t > 1 && t < 2.2 ? { steer: 0.6 } : t < 9 ? { steer: 0 } : {}))
    const direct = director(clip, { height: snowHeight })
    for (const camera of moving)
      for (let t = 0; t <= clip.duration; t += 1 / 60) {
        const shot = direct.view(camera, t)
        const centre = body(clip.sample(t))
        const { trunk, snow } = sight(clip, shot.eye, centre)
        assert(trunk > 0.05 && snow > 0.05, `${name} ${camera} ${t.toFixed(2)} ${trunk} ${snow}`)
        assert(framing(shot, centre) < 1, `${name} ${camera} ${t.toFixed(2)} left the frame`)
        if (shot.eye.distanceTo(centre) < 3) close++
      }
  }
  assert(close > 500, 'these rides are tight enough to test')
})

test('a tripod stands clear of branches and piste markers', () => {
  const gap = (eye, posts, reach) =>
    Math.min(Infinity, ...posts.map((post) => Math.hypot(post[0] - eye.x, post[1] - eye.z) - reach(post)))
  for (const name of pistes) {
    const clip = film2(name)
    for (const shot of director(clip, { height: snowHeight }).plan('planted')) {
      const eye = V(...shot.eye)
      const trees = clip.trees.filter((t) => t[3] === 'tree')
      assert(gap(eye, trees, (t) => 10.4 * (t[2] - 0.42)) > 1, name + ' has a branch on the lens')
    }
  }
  // Put a marker right where it stood. The next plan steps away from it.
  const saved = film2('2').save()
  const plan = (markers) =>
    director(loadClip({ ...saved, markers }), { height: snowHeight }).plan('planted')[0].eye
  const before = plan([])
  const post = [before[0] + 0.5, before[2]]
  const after = plan([post])
  assert(Math.hypot(after[0] - post[0], after[2] - post[1]) > 4)
  // A moving camera takes the other side of the rider instead, at the same
  // distance. One post further out changes nothing.
  const clip = loadClip(saved)
  const chase = (markers) =>
    director(loadClip({ ...saved, markers }), { height: snowHeight }).view('chase', 3).eye
  const eye = chase([])
  const rider = body(clip.sample(3))
  const other = chase([[eye.x, eye.z]])
  assert(other.distanceTo(eye) > 1.2)
  assert(Math.abs(other.distanceTo(rider) - eye.distanceTo(rider)) < 0.6)
  assert.deepEqual(chase([[eye.x + 30, eye.z]]), eye)
})

test('a shot glides: no steps in position, aim or zoom within it', () => {
  for (const name of pistes) {
    const clip = film2(name)
    const direct = director(clip, { height: snowHeight })
    for (const camera of [...moving, 'auto', 'planted']) {
      const dt = 1 / 120
      let last, velocity
      for (let t = 0; t <= clip.duration; t += dt) {
        const { eye, aim, fov, shot } = direct.view(camera, t)
        const now = { eye: eye.clone(), aim: aim.clone(), fov, shot }
        if (last && last.shot === shot) {
          const v = now.eye.clone().sub(last.eye).divideScalar(dt)
          const a = now.aim.clone().sub(last.aim).divideScalar(dt)
          if (velocity) {
            const label = `${name} ${camera} ${t.toFixed(2)}`
            assert(v.distanceTo(velocity.v) / dt < 40, 'lens jolt ' + label)
            assert(a.distanceTo(velocity.a) / dt < 60, 'aim jolt ' + label)
          }
          assert(Math.abs(fov - last.fov) / dt < 45, 'zoom jolt')
          velocity = { v, a }
        } else velocity = null
        last = now
      }
    }
  }
})

test('a view depends only on the clip time, so scrubbing matches playback', () => {
  const clip = film2('2')
  const a = director(clip, { height: snowHeight })
  const b = director(clip, { height: snowHeight })
  const times = Array.from({ length: 60 }, (_, i) => (i * 7.37) % clip.duration)
  const forward = new Map([...times].sort((x, y) => x - y).map((t) => [t, a.view('auto', t)]))
  for (const t of times) assert.deepEqual(b.view('auto', t), forward.get(t))
})

test('the director covers the ride, cuts between moments and holds each jump in one shot', () => {
  const rides = [
    ...pistes.map(film2),
    film('2', (t, m) => ({ ...jumpAt(t < 5 ? 2.5 : t < 9 ? 7 : 11, { flip: 1 })(t, m) }), 15),
    film('1', (t) => ({ crash: t > 6 && t < 6.02 })),
    film('1', undefined, 2),
    film('2', () => ({}), 20),
  ]
  for (const clip of rides) {
    const direct = director(clip, { height: snowHeight })
    const shots = direct.plan('auto')
    assert.equal(shots[0].from, 0)
    assert.equal(shots.at(-1).to, clip.duration)
    for (const [i, shot] of shots.entries()) {
      if (i) {
        assert.equal(shot.from, shots[i - 1].to)
        assert.notEqual(shot.camera, shots[i - 1].camera)
      }
      if (shots.length > 1) assert(shot.to - shot.from >= 1.4, 'a flash of ' + (shot.to - shot.from))
    }
    for (const camera of ['auto', 'planted'])
      for (const m of clip.moments.filter((m) => m.type === 'jump' && m.airtime >= 0.45))
        for (const shot of direct.plan(camera))
          assert(shot.from <= m.at || shot.from >= m.until, camera + ' cut in mid-air')
    // Both sides of a cut look at the rider from clearly different places.
    for (const shot of shots.slice(1)) {
      const centre = body(clip.sample(shot.from))
      const [a, b] = [shot.from - 1e-6, shot.from].map((t) => direct.view('auto', t).eye.clone().sub(centre))
      const angle = a.angleTo(b)
      const size = Math.max(a.length() / b.length(), b.length() / a.length())
      assert(angle > Math.PI / 6 || size > 1.6, `jump cut of ${((angle * 180) / Math.PI).toFixed(0)}°`)
    }
  }
  assert(rides[8].moments.filter((m) => m.type === 'jump').length >= 2)
  assert(rides[9].moments.some((m) => m.type === 'crash'))
  assert.equal(director(rides[10], { height: snowHeight }).plan('auto').length, 1)
})

test('slow motion opens around a real jump and reduced motion leaves it out', () => {
  const clip = film2('2')
  const jump = clip.moments.find((m) => m.type === 'jump')
  const pace = slowMotion(clip.moments)
  assert(Math.abs(pace((jump.at + jump.until) / 2) - 0.35) < 1e-9)
  assert.equal(pace(jump.at - 0.4), 1)
  assert.equal(pace(jump.until + 0.6), 1)
  for (let t = 0; t < clip.duration; t += 0.01) assert(Math.abs(pace(t + 0.01) - pace(t)) < 0.05)
  const calm = director(clip, { height: snowHeight, calm: true })
  assert.equal(calm.pace('auto', (jump.at + jump.until) / 2), 1)
  assert(calm.plan('auto').every((shot) => shot.camera !== 'orbit'))
  const tiny = [{ type: 'jump', airtime: 0.35, at: 1, until: 1.35 }]
  assert.equal(slowMotion(tiny)(1.2), 1)
})

test('softening has no lag and a guarded limit is never crossed', () => {
  const line = Float64Array.from({ length: 90 }, (_, i) => 3 + 0.4 * i)
  soften(line, 0.4).forEach((v, i) => assert(Math.abs(v - line[i]) < 1e-9))
  let seed = 7
  const noise = Float64Array.from({ length: 300 }, () => (seed = (seed * 16807) % 2147483647) / 2147483647)
  guard(noise, 0.2).forEach((v, i) => assert(v <= noise[i]))
  guard(noise, 0.2, Math.max).forEach((v, i) => assert(v >= noise[i]))
})

test('the lens clears a bank between it and the rider', () => {
  const bank = (x, z) => 1.6 * Math.exp(-((z + 3) ** 2))
  const raise = snowLift(bank, 0, 0.95, 0, 0, 1.2, -6)
  assert(raise > 1)
  for (let s = 0.05; s <= 1; s += 0.01) assert(0.95 + (1.2 + raise - 0.95) * s > bank(0, -6 * s) + 0.1)
  assert.equal(
    snowLift(() => 0, 0, 0.95, 0, 0, 1.2, -6),
    0,
  )
})

test('the free camera picks up the current view, obeys the viewer and stays out of trunks', () => {
  const free = freeCamera()
  const centre = V(0, 1, 0)
  const open = { trees: [], boxes: [] }
  const eye = V(3, 2.5, -4)
  free.take(eye, centre)
  const first = free.view(centre, 1 / 60, open, () => 0)
  assert(first.eye.distanceTo(eye) < 1e-9)
  free.look(Math.PI / 2, 0)
  assert(Math.abs(free.view(centre, 1 / 60, open, () => 0).eye.distanceTo(eye)) > 5)
  for (let i = 0; i < 50; i++) free.look(0.1, -0.2)
  const low = free.view(centre, 1 / 60, open, () => 0)
  assert(low.eye.y > 0.4, 'the lens stays above the snow')
  for (let i = 0; i < 50; i++) free.zoom(1.4)
  assert(free.view(centre, 1 / 60, open, () => 0).eye.distanceTo(centre) < 17)
  free.take(V(0, 1.5, -6), centre)
  const behind = { trees: [[0, -3, 0.8, 'tree', 12]], boxes: [] }
  assert(free.view(centre, 1 / 60, behind, () => 0).eye.z > -2.7)
  const released = free.view(centre, 1 / 60, open, () => 0).eye.z
  assert(released > -3.5, 'it eases back out')
})

test('every listed camera has a label and a plan or a live view', () => {
  assert.equal(new Set(cameras.map((c) => c.id)).size, cameras.length)
  const clip = film2('1')
  const direct = director(clip, { height: snowHeight })
  for (const { id, label } of cameras) {
    assert(label)
    if (id !== 'ridden' && id !== 'free') assert(direct.view(id, 1).eye.length() > 0)
  }
})
