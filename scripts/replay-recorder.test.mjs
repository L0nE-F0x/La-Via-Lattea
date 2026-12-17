import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D } from 'three/webgpu'
import { groundFall } from '../src/board-fall.js'
import { V } from '../src/geometry.js'
import { delayJourney, publishBody } from '../src/guest-contacts.js'
import { recoverGuest } from '../src/guest-fall.js'
import { person } from '../src/people.js'
import { loadClip } from '../src/replay-clip.js'
import { blend, channels, drawArguments, drawInputs, recorded } from '../src/replay-frames.js'
import { createRecorder } from '../src/replay-recorder.js'
import { pitchFlip } from '../src/riding.js'
import { createReplay } from '../src/replay.js'
import { jumpAt, piste, ride, snowHeight, standIn } from './replay-ride.mjs'

const basic = (time, x = 0, extra = {}) => ({
  time,
  p: V(x, 0, time * 10),
  aim: V(x, 1, time * 10 + 5),
  cam: V(x, 2, time * 10 - 4),
  kind: 'board',
  rot: 0,
  clock: time,
  spin: 0,
  fov: 56,
  ...extra,
})

// Pose the real skeleton the way render.js does and list every joint.
function joints(actor, args) {
  const frame = Object.fromEntries(drawInputs.map((name, i) => [name, args[i]]))
  const { p, rot, tilt, roll, spin, carve, fall } = frame
  actor.root.position.copy(p)
  actor.root.rotation.set(tilt, rot, roll, 'YXZ')
  const flip = carve?.flip
  if (flip) pitchFlip(actor.root, flip, carve.clearance, spin)
  if (spin) actor.root.rotateY(spin)
  if (carve?.pop) actor.root.rotateX(carve.pop)
  const lead = fall?.lead ?? Math.cos(spin)
  actor.pose(
    ...[-frame.edge * 0.7 * lead, frame.t, frame.pace, frame.grab, frame.slip, frame.compression],
    ...[frame.clock, frame.lift, undefined, false, frame.stand, frame.scan, frame.glide, frame.jump],
    ...[frame.landing, lead, frame.skating, carve],
  )
  if (fall) groundFall(actor, fall, snowHeight)
  actor.root.updateMatrixWorld(true)
  const list = []
  actor.root.traverse((node) => node instanceof Object3D && list.push(...node.matrixWorld.elements))
  return list
}

// The recorder keeps the argument objects it is given, so copy what was drawn.
const copy = (args) => args.map((a) => (a?.isVector3 ? a.clone() : a && typeof a === 'object' ? { ...a } : a))

test('a replay hands back every drawn value and every joint of a backflip, a grab and a crash', () => {
  for (const [name, pilot] of [
    ['Kandahar Nasi bis', jumpAt(2, { flip: -1, grab: 1 })],
    ['2', jumpAt(2, { spin: 1, grab: -1 })],
    ['Kandahar Agnelli', (t) => ({ crash: t > 2 && t < 2.02 })],
  ]) {
    const view = standIn()
    const live = []
    const draw = view.draw
    view.draw = (...args) => {
      live.push(copy(args))
      draw(...args)
    }
    const replay = createReplay({ view })
    ride(view, { line: piste(name), s: 60, seconds: 5, fps: 60, pilot })
    replay.camera('ridden')
    replay.open({ last: 60 })
    replay.pause()
    const recordedFrames = live.length
    replay.seek(0)
    replay.frame(0)
    for (let i = 1; i < recordedFrames; i++) {
      replay.step(1)
      replay.frame(0)
    }
    const again = live.slice(recordedFrames)
    assert.equal(again.length, recordedFrames)
    const a = person('board'),
      b = person('board')
    let falls = 0
    for (let i = 0; i < recordedFrames; i++) {
      for (const [k, name] of drawInputs.entries()) {
        const was = live[i][k],
          is = again[i][k]
        if (name === 'carve' && was) assert.deepEqual(is, was)
        else if (name === 'fall' && was) {
          falls++
          for (const key of recorded.fall)
            if (key !== 'id' && was[key] != null) assert.equal(is[key], was[key], key)
        } else if (was?.isVector3) assert.deepEqual(is.toArray(), was.toArray())
        else assert.equal(is ?? null, was ?? null, name)
      }
      assert.deepEqual(joints(b, again[i]), joints(a, live[i]))
    }
    if (name === 'Kandahar Agnelli') assert(falls > 60)
  }
})

test('slow motion moves between frames without ever turning the long way round', () => {
  for (const [a, b] of [
    [3.1, -3.1],
    [6.2, 0.05],
    [3 * Math.PI + 0.2, Math.PI + 0.25],
  ]) {
    const middle = blend(a, b, 0.5, 'angle')
    assert(Math.abs(middle - a) < 0.1)
    assert.equal(blend(a, b, 0, 'angle'), a)
  }
  assert(Math.abs(blend(0.98, 0.02, 0.5, 'cycle')) < 1e-9)
  assert.equal(blend(NaN, 1, 0.5, 'lin') === blend(NaN, 1, 0.5, 'lin'), false)
  assert.equal(blend(2, NaN, 0.5, 'lin'), 2)

  const view = standIn()
  const replay = createReplay({ view })
  ride(view, { line: piste('2'), s: 60, seconds: 4, fps: 40, pilot: jumpAt(1.5, { flip: 1, spin: 1 }) })
  replay.camera('ridden')
  replay.open({ last: 60 })
  replay.speed(0.1)
  view.calls.length = 0
  let last
  while (replay.state().playing) {
    replay.frame(1 / 60)
    const [p, , , , rot, , , , , spin] = view.calls.at(-1)
    const carve = view.calls.at(-1).at(-1)
    if (last) {
      assert(p.distanceTo(last.p) < 0.1, 'the rider glides between frames')
      for (const key of ['rot', 'spin', 'flip']) {
        const now = { rot, spin, flip: carve.flip }[key]
        assert(Math.abs(Math.sin((now - last[key]) / 2)) < 0.02, key)
      }
    }
    last = { p: p.clone(), rot, spin, flip: carve.flip }
  }
  assert(view.calls.length > 2000)
})

test('the recorder keeps at least its length of time at any frame rate', () => {
  for (const fps of [24, 60, 120]) {
    const recorder = createRecorder({ seconds: 2 })
    for (let i = 0; i <= fps * 7; i++) recorder.frame(basic(i / fps))
    assert(recorder.available >= 1.95, fps + ' fps kept ' + recorder.available)
    assert(recorder.available <= 2 + 1e-8)
    const clip = recorder.capture(5.2, 6.8)
    assert(Math.abs(clip.from - 5.2) <= 1 / fps + 1e-9)
    assert(Math.abs(clip.duration - 1.6) <= 2 / fps + 1e-9)
    assert(Math.abs(clip.sample(0.8).p.z - (clip.from + 0.8) * 10) < 1e-9)
  }
  // A display can redraw one simulation tick. It must not add a frame.
  const recorder = createRecorder({ seconds: 2 })
  for (let i = 0; i < 100; i++) recorder.frame(basic(Math.floor(i / 2) / 120, (i % 2) / 10))
  assert.equal(recorder.frames, 50)
  assert.equal(recorder.capture(0, 1).sample(0.1).p.x, 0.1)
})

test('footage never runs across a fast travel, a pause indoors or a new game', () => {
  const recorder = createRecorder({ seconds: 10 })
  let time = 0
  const play = (n, x, extra) => {
    for (let i = 0; i < n; i++) recorder.frame(basic((time += 1 / 60), x, extra))
  }
  play(120, 0)
  play(120, 800)
  assert(Math.abs(recorder.available - 119 / 60) < 1e-9)
  const after = recorder.capture(0, 99)
  assert(Math.abs(after.duration - 119 / 60) < 1e-9)
  assert.equal(after.sample(0).p.x, 800)
  const before = recorder.capture(0, 99, 1)
  assert(Math.abs(before.duration - 119 / 60) < 1e-9)
  assert.equal(before.sample(99).p.x, 0)
  time += 4
  play(60, 800)
  assert(recorder.available < 1)
  // Changing from boots to the board in one spot is the same shot.
  play(60, 800, { kind: 'walk' })
  assert(recorder.available > 1.9)
  time = 0
  play(5, 0)
  assert.equal(recorder.frames, 5)
})

test('jumps are read from the tape with their turns, grab and outcome', () => {
  const cases = [
    [
      { flip: -1, grab: 1 },
      { flip: -1, grab: 'Indy', spin: 0 },
    ],
    [{ flip: 1 }, { flip: 1, grab: null, spin: 0 }],
    [
      { spin: 1, grab: -1 },
      { flip: 0, grab: 'Melon' },
    ],
  ]
  for (const fps of [30, 60, 144])
    for (const [trick, expected] of cases) {
      const view = standIn({ trees: false })
      const replay = createReplay({ view })
      const { log } = ride(view, { line: piste('2'), s: 60, seconds: 5, fps, pilot: jumpAt(2, trick) })
      const jump = replay.moments().find((m) => m.type === 'jump')
      for (const [key, value] of Object.entries(expected)) assert.equal(jump[key], value, key)
      if (trick.spin) assert(jump.spin >= 180 && jump.spin % 180 === 0)
      // Leave out any natural hop off a crest before or after it.
      const flying = log.filter((f) => f.lifted > 0 && f.time > jump.time && f.time < jump.end)
      const next = log.findIndex((f) => f.time === jump.end)
      assert.equal(log[next].lifted, 0)
      assert.equal(log.find((f) => f.time === jump.time).lifted, 0)
      assert(flying.length > 10 && flying.every((f, i) => !i || f.lifted > 0))
      assert(Math.abs(jump.height - Math.max(...flying.map((f) => f.lifted))) < 1e-9)
      assert(jump.speed > 5 && jump.distance > 5)
    }
})

test('a paid trick joins its jump, a crash is marked and old moments expire', () => {
  const view = standIn({ trees: false })
  const replay = createReplay({ view, seconds: 8 })
  const line = piste('2')
  const takeoff = jumpAt(1.5, { flip: -1 })
  let paid = false
  const pilot = (t, m) => {
    if (m.landing?.settled && m.landing.points && !paid) {
      paid = true
      replay.mark('trick', { name: 'Backflip', points: m.landing.points })
    }
    return { ...takeoff(t, m), crash: t > 5 && t < 5.02 }
  }
  ride(view, { line, s: 60, seconds: 8, pilot })
  replay.mark('gate', { name: 'Kicker 1' })
  replay.mark('trick', { name: 'Press' })
  ride(view, { line, s: 60, seconds: 0.1 })
  const moments = replay.moments()
  const jump = moments.find((m) => m.type === 'jump')
  assert(paid)
  assert.equal(jump.trick.name, 'Backflip')
  assert.equal(jump.landed, true)
  // Nothing was landed just before this one, so it stands alone.
  assert.deepEqual(
    moments.filter((m) => m.type === 'trick').map((m) => m.name),
    ['Press'],
  )
  assert.equal(moments.find((m) => m.type === 'gate').name, 'Kicker 1')
  const crash = moments.find((m) => m.type === 'crash')
  assert.equal(crash.kind, 'tree')
  assert(crash.end - crash.time > 1)
  assert.equal(new Set(moments.map((m) => m.id)).size, moments.length)
  // At 60 frames a second the same memory lasts twice as long.
  for (let i = 0; i < 3; i++)
    ride(view, { line, s: 60, seconds: 6, speed: 4, pilot: () => ({ brake: true }) })
  assert.deepEqual(replay.moments(), [])
  assert.equal(replay.open({ moment: jump.id }), null)
})

test('the piste and area stay with each replay frame across a fast link', () => {
  const view = standIn()
  let route = 'Kandahar Agnelli', area = 'Sestriere'
  const replay = createReplay({ view, meta: (out = {}) => Object.assign(out, { route, area }) })
  for (let i = 0; i < 90; i++) {
    if (i === 30) route = 'Baby sx'
    if (i === 60) {
      route = ''
      area = 'Borgata'
    }
    view.draw(...drawArguments(basic(i / 60)))
  }
  replay.open({ last: 2 })
  const clip = loadClip(structuredClone(replay.save()))
  assert.equal(clip.sample(0.499).route, 'Kandahar Agnelli')
  assert.equal(clip.sample(0.51).route, 'Baby sx')
  assert.equal(clip.sample(0.9).area, 'Sestriere')
  assert.equal(clip.sample(1.1).area, 'Borgata')
  assert.equal(clip.sample(1.1).route, '')
})

test('a saved clip survives cloning and a change of channels', () => {
  const view = standIn()
  const replay = createReplay({ view, meta: () => ({ piste: '2' }) })
  ride(view, { line: piste('2'), s: 60, seconds: 4, pilot: jumpAt(2, { flip: 1 }) })
  replay.open({ last: 4 })
  const saved = structuredClone(replay.save())
  const clip = loadClip(saved)
  assert.equal(clip.meta.piste, '2')
  assert.equal(clip.moments[0].flip, 1)
  const original = drawArguments(loadClip(replay.save()).sample(2.345))
  assert.deepEqual(drawArguments(clip.sample(2.345)), original)

  // Reverse the columns and drop one, as if another build had written it.
  const order = channels.map((_, i) => i).filter((i) => channels[i] !== 'carve.save')
  order.reverse()
  const width = channels.length
  const data = new Float64Array((saved.data.length / width) * order.length)
  for (let i = 0; i < saved.data.length / width; i++)
    for (const [k, from] of order.entries()) data[i * order.length + k] = saved.data[i * width + from]
  const moved = loadClip({ ...saved, channels: order.map((i) => channels[i]), data })
  const frame = moved.sample(2.345)
  assert.equal(frame.carve.save, undefined)
  assert.equal(frame.carve.flip, clip.sample(2.345).carve.flip)
  assert.deepEqual(frame.p, clip.sample(2.345).p)
  assert.throws(() => loadClip({ ...saved, format: 99 }))
  assert.throws(() => loadClip(null))
})

test('popping off the end of a slide keeps the flight on tape without adding a jump marker', () => {
  const recorder = createRecorder()
  for (let i = 0; i <= 60; i++) {
    const clearance = i > 0 && i < 30 ? Math.sin((Math.PI * i) / 30) * 0.4 : 0
    recorder.frame(basic(i / 60, 0, { carve: { clearance, boxExit: clearance > 0 } }))
  }
  assert.deepEqual(recorder.moments(), [])
  assert.equal(recorder.capture(0, 1).sample(0.25).carve.clearance, 0.4)
})

test('a kicker names its jump and lends it the measured numbers', () => {
  const view = standIn()
  const recorder = createRecorder()
  const jump = {
    ...{ id: 2, at: 4.1, park: 'Snowpark Sestriere', caught: false },
    name: 'Red kicker',
    size: 'M',
    distance: 14.2,
    time: 1.1,
    peak: 2.3,
    speed: 16,
    zone: 'landing',
  }
  const { log } = ride(view, { line: piste('2'), s: 60, seconds: 9, pilot: jumpAt(2, {}) })
  const drawn = (i) => {
    const input = { first: false, fov: 50, effects: null }
    drawInputs.forEach((name, k) => (input[name] = view.calls[i][k]))
    return { ...input, time: input.clock }
  }
  const down = view.calls.findIndex(
    (call, i) => i && !drawn(i).carve?.clearance && drawn(i - 1).carve?.clearance && log[i].time > 2.4,
  )
  for (let i = 0; i < view.calls.length; i++) {
    // The physics step lands before the frame that shows it. One sent later,
    // with no jump ending there, changes nothing.
    if (i === down) recorder.mark('landing', jump)
    if (i === down + 60) recorder.mark('landing', { ...jump, name: 'Black kicker' })
    recorder.frame(drawn(i))
  }
  const jumps = recorder.moments().filter((m) => m.type === 'jump')
  const park = jumps.filter((m) => m.feature)
  assert.equal(park.length, 1)
  assert.equal(park[0].feature, 'Red kicker')
  assert.deepEqual(
    [park[0].size, park[0].zone, park[0].distance, park[0].height],
    ['M', 'landing', 14.2, 2.3],
  )
  assert(recorder.moments().every((m) => m.type !== 'landing'))
})

test('a mid-burst clip retains the original game clock but never carries debris across travel', () => {
  const recorder = createRecorder({ seconds: 1 })
  for (let i = 0; i < 180; i++) {
    if (i === 12) recorder.cue('burst', { seed: 72 }, 3)
    recorder.frame(basic(i / 120))
  }
  const clip = recorder.capture(1, 1.4)
  assert(clip.from > 0.9)
  assert.equal(clip.cues.length, 1)
  assert.equal(clip.cues[0].time, 0.1)
  assert.equal(clip.cues[0].at, 0)
  assert.equal(clip.cues[0].data.seed, 72)
  for (let i = 180; i < 240; i++) recorder.frame(basic(i / 120, 600))
  assert.deepEqual(recorder.capture(0, 2).cues, [])
})

test('a skier hit at age zero stays upright but records the motion used on the next frame', () => {
  const recorder = createRecorder()
  const actor = person('ski', 3)
  const guest = { kind: 'ski', outfit: 3, started: 0 }
  const q = { x: 0, z: 0, yaw: 0, speed: 8, turn: 0, step: 0 }
  publishBody(guest, q, 10).hit(-9, 13, 0.33)
  for (const t of [10, 10.1, 10.2, 10.3]) {
    delayJourney(guest, t)
    actor.pose(0, 0.2, 0.67, 0, 0, 0, t)
    recoverGuest(actor, 'ski', guest.fall, 0, 0)
    assert.equal(actor.limbs[0].shoe.children[0].visible, t === 10)
    recorder.frame(basic(t, 0, { visitors: [{ g: guest, q }] }))
  }
  const expected = { ...guest.fall.motion }
  assert.equal(Object.keys(expected).length, 7)
  guest.fall.motion.sweep = 99
  const clip = loadClip(structuredClone(recorder.capture(10, 10.3).save()))
  for (const t of [0.15, 0, 0.05]) {
    const { fall } = clip.guestsAt(t, [0, 0])[0].g
    assert.deepEqual(fall.motion, expected)
    assert(Math.abs(fall.age - t) < 1e-8)
    fall.motion.sweep = 77
  }
})

test('a saved clip missing the first pose finds the same skier and never borrows a later fall', () => {
  const recorder = createRecorder()
  const guest = { kind: 'ski', outfit: 3 }
  const other = { kind: 'ski', outfit: 3 }
  const q = { x: 0, z: 0, yaw: 0, speed: 8, turn: 0, step: 0 }
  for (let i = 0; i <= 6; i++) {
    const at = i < 3 ? 0 : i < 5 ? 0.3 : 0.5
    const motion = i === 2 ? { sweep: 0.6 } : i >= 5 ? { sweep: 0.9 } : undefined
    guest.fall = { at, age: i / 10 - at, tilt: 0.5, motion }
    other.fall = { at, age: 0.2, tilt: 0.2, motion: { sweep: 1.1 } }
    const visitors = [
      { g: guest, q },
      { g: other, q: { ...q, x: 5 } },
    ]
    if (i === 2) visitors.reverse()
    recorder.frame(basic(i / 10, 0, { visitors }))
  }
  const clip = loadClip(structuredClone(recorder.capture(0, 0.6).save()))
  const sample = (t) => clip.guestsAt(t, [0, 0]).find((v) => v.q.x === 0).g.fall
  assert.equal(sample(0.05).motion.sweep, 0.6)
  assert.equal(sample(0.25).age, 0.2)
  const missing = sample(0.35).motion
  assert.equal(Object.keys(missing).length, 7)
  assert.equal(sample(0.55).motion.sweep, 0.9)
  assert.deepEqual(sample(0.45).motion, missing)
})

test('seeking restores the guest who fell, independent of the live actor and other guests', () => {
  const recorder = createRecorder({ seconds: 2 })
  const guest = { kind: 'ski', scale: 0.8, outfit: 5, variant: 2, body: { hit() {} } }
  const neighbour = { kind: 'board', outfit: 1 }
  const visitor = (g, x) => ({ g, q: { x, z: 1, yaw: 0, speed: 8, turn: 0, step: 0 } })
  for (let i = 0; i < 240; i++) {
    if (i === 150) {
      guest.fall = { at: i / 60, motion: { sweep: 1.2 } }
      recorder.cue('burst', {}, 3)
    }
    if (guest.fall) guest.fall.age = guest.fall.tilt = (i - 150) / 60
    const visitors = [visitor(guest, i / 6), visitor(neighbour, -1)]
    if (i % 4 === 0) visitors.reverse()
    recorder.frame(basic(i / 60, 0, { visitors }))
  }
  const saved = structuredClone(recorder.capture(2.3, 3.9).save())
  assert(saved.guests.length < 22)
  const clip = loadClip(saved)
  const sample = (time) => clip.guestsAt(time - clip.from, [0, 1]).find((v) => v.g.kind === 'ski')
  const impact = sample(2.55)
  assert.equal(impact.g.fall.motion.sweep, 1.2)
  assert.equal(impact.g.body, undefined)
  assert(Math.abs(impact.q.x - 25.5) < 0.0001)
  assert(Math.abs(impact.g.fall.age - 0.05) < 0.0001)
  guest.fall.motion.sweep = 5
  guest.fall = null
  sample(3.7).g.full = false
  assert.equal(sample(2.4).g.fall, undefined)
  assert.deepEqual(sample(2.55), impact)
})
