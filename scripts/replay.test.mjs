import assert from 'node:assert/strict'
import test from 'node:test'
import { drawInputs } from '../src/replay-frames.js'
import { describe } from '../src/replay-engine.js'
import { createReplay } from '../src/replay.js'
import { jumpAt, piste, ride, standIn } from './replay-ride.mjs'

// Stand in for effects.js and log what the snow and the guests receive.
function snowpack() {
  const calls = [],
    bursts = [],
    updates = []
  const fx = (...args) => void calls.push(args)
  fx.locals = []
  fx.bodies = []
  fx.footfall = () => {}
  fx.wipeout = {
    cleared: 0,
    burst: (...args) => void bursts.push(args),
    update: (...args) => void updates.push(args),
    clear() {
      fx.wipeout.cleared++
    },
  }
  return { fx, calls, bursts, updates }
}

function session({
  pilot = jumpAt(3, { flip: -1 }),
  seconds = 7,
  prefs = { camera: 'Chase' },
  ...options
} = {}) {
  const view = standIn()
  const snow = snowpack()
  const replay = createReplay({ view, prefs, ...options })
  const fx = replay.effects(snow.fx)
  const { log } = ride(view, { line: piste('2'), s: 60, seconds, pilot, fx })
  return { view, replay, snow, log, prefs, fx }
}
const arg = (call, name) => call[drawInputs.indexOf(name)]

test('recording passes every live call through untouched', () => {
  const { view, snow, log, fx } = session()
  assert.equal(view.calls.length, log.length)
  assert.equal(snow.calls.length, log.length)
  assert.equal(arg(view.calls[40], 'carve'), log[40].carve)
  assert.equal(fx.bodies, snow.fx.bodies)
  assert.equal(fx.footfall, snow.fx.footfall)
})

test('transport: play, pause, seek, step, speed, loop and the end of the clip', () => {
  const { replay, view } = session()
  const states = []
  const stop = replay.subscribe((s) => states.push(s))
  assert.equal(replay.active, false)
  assert.equal(replay.frame(1 / 60), false)
  assert.equal(replay.state().open, false)

  const opened = replay.open({ last: 5 })
  assert(replay.active && opened.playing && opened.time === 0)
  assert(Math.abs(opened.duration - 5) < 0.05)
  replay.camera('chase')
  for (let i = 0; i < 60; i++) assert(replay.frame(1 / 60))
  assert(Math.abs(replay.state().time - 1) < 1e-6)
  replay.speed(0.25)
  for (let i = 0; i < 60; i++) replay.frame(1 / 60)
  assert(Math.abs(replay.state().time - 1.25) < 1e-6)
  assert.equal(replay.state().rate, 0.25)
  replay.pause()
  replay.frame(1 / 60)
  assert(Math.abs(replay.state().time - 1.25) < 1e-6)
  assert.equal(replay.state().rate, 0)

  // Steps land on frames that were really drawn.
  replay.step(1)
  const a = replay.state().time
  replay.step(1)
  const b = replay.state().time
  assert(Math.abs(b - a - 1 / 60) < 0.01)
  replay.step(-1)
  assert.equal(replay.state().time, a)
  replay.seek(a + 0.001)
  replay.step(-1)
  assert.equal(replay.state().time, a)
  replay.step(-10000)
  assert.equal(replay.state().time, 0)
  replay.seek(99)
  assert.equal(replay.state().time, opened.duration)
  replay.seek(NaN)
  assert.equal(replay.state().time, opened.duration)

  replay.speed(50)
  assert.equal(replay.state().speed, 2)
  replay.seek(opened.duration - 0.05)
  replay.play()
  replay.frame(0.1)
  assert(replay.state().ended && !replay.state().playing)
  replay.toggle()
  assert(replay.state().playing && replay.state().time === 0)
  replay.loop(true)
  replay.seek(opened.duration - 0.05)
  replay.frame(0.1)
  assert(replay.state().playing && replay.state().time < 0.2)

  const frames = states.length
  assert(frames > 100)
  stop()
  replay.frame(1 / 60)
  assert.equal(states.length, frames)
  replay.close()
  assert.equal(replay.active, false)
  const drawn = view.calls.length
  assert.equal(replay.frame(1 / 60), false)
  assert.equal(view.calls.length, drawn)
})

test('slow motion takes the same screen time at 30 and 144 frames a second', () => {
  const { replay } = session()
  const jump = replay.moments().find((m) => m.type === 'jump')
  const took = [30, 60, 144].map((fps) => {
    replay.open({ moment: jump.id, before: 2, after: 2 })
    replay.camera('auto')
    let frames = 0,
      slowest = 1
    while (replay.state().playing) {
      replay.frame(1 / fps)
      frames++
      slowest = Math.min(slowest, replay.state().rate || 1)
    }
    assert(Math.abs(slowest - 0.35) < 1e-6)
    return frames / fps
  })
  assert(Math.max(...took) - Math.min(...took) < 0.06)
  assert(took[0] > replay.state().duration + 1)
})

test('a moment opens with its lead in, and lists itself in clip time', () => {
  const { replay } = session()
  const jump = replay.moments().find((m) => m.type === 'jump')
  const state = replay.open({ moment: jump.id, before: 1.5, after: 1 })
  const listed = state.moments.find((m) => m.id === jump.id)
  assert(Math.abs(listed.at - 1.5) < 0.02)
  assert(Math.abs(listed.until - listed.at - jump.airtime) < 1e-9)
  assert(Math.abs(state.duration - (2.5 + jump.airtime)) < 0.04)
  assert.equal(replay.open({ moment: 'nothing' }), null)
  const at = replay.open({ time: jump.time, before: 1, after: 1 })
  assert(Math.abs(at.duration - 2) < 0.04)
  assert.deepEqual(createReplay({ view: standIn() }).open({ last: 5 }), null)
})

test('the snow, the guests and the hour are replayed, and impulses fire exactly once', () => {
  const { replay, snow, log, view } = session({
    pilot: (t, m) => ({ ...jumpAt(2, {})(t, m), crash: t > 5 && t < 5.02 }),
  })
  assert.equal(snow.bursts.length, 1)
  const landings = log.filter((f) => f.landing)
  const live = snow.calls.length
  replay.open({ last: 60 })
  replay.camera('ridden')
  const falls = new Set()
  while (replay.state().playing) {
    replay.frame(1 / 60)
    const fall = arg(view.calls.at(-1), 'fall')
    if (fall) falls.add(fall)
  }
  const again = snow.calls.slice(live)
  const landed = again.filter((call) => call[12])
  assert.equal(landed.length, landings.length)
  assert.equal(landed[0][12].impact, landings[0].landing.impact)
  assert.equal(snow.bursts.length, 2)
  assert.deepEqual(snow.bursts[1].slice(0, 4), snow.bursts[0].slice(0, 4))
  assert.equal(falls.size, 1, 'the tumble marks follow one fall by identity')
  for (const [p, , mode, time, speed, , , , , , hour, surface] of again) {
    assert(p.length === 2 && mode === 'ride' && speed >= 0 && hour === 10)
    assert(time >= log[0].time && time <= log.at(-1).time + 1e-9)
    assert(surface.grip > 0.3)
  }
  assert.equal(view.hour, 10)

  // Scrubbing back over the landing must not throw the snow again.
  const before = snow.calls.length
  replay.pause()
  for (const t of [6, 1, 5.9, 0.5]) {
    replay.seek(t)
    replay.frame(1 / 60)
  }
  assert(snow.calls.slice(before).every((call) => !call[12]))
  assert.equal(snow.bursts.length, 2)
  assert(snow.fx.wipeout.cleared >= 4)
})

test('a replay shows the rider in first person settings and gives everything back', () => {
  const prefs = { camera: 'First person' }
  const { replay, view, snow } = session({ prefs })
  const seen = []
  const { moveTrees } = view
  view.moveTrees = (...p) => {
    seen.push(prefs.camera)
    moveTrees(...p)
  }
  view.camera.fov = 61
  replay.open({ last: 4 })
  replay.camera('side')
  replay.frame(1 / 60)
  assert(Math.abs(view.camera.fov - 61) > 5)
  assert.equal(prefs.camera, 'First person')
  const frames = replay.state().moments.length
  assert(frames > 0)
  replay.close()
  assert.equal(view.camera.fov, 61)
  // Live play goes on and the tape keeps running from here.
  const available = replay.available
  ride(view, { line: piste('2'), s: 60, seconds: 1, fx: replay.effects(snow.fx) })
  assert(available > 0 && replay.available > 0.9)
})

test('the rider is drawn for outside cameras and hidden again in the recorded first person view', () => {
  const prefs = { camera: 'First person' }
  const view = standIn()
  const during = []
  const draw = view.draw
  view.draw = (...args) => {
    during.push(prefs.camera)
    draw(...args)
  }
  const replay = createReplay({ view, prefs })
  ride(view, { line: piste('2'), s: 60, seconds: 2 })
  during.length = 0
  replay.open({ last: 2 })
  for (const [camera, expected] of [
    ['auto', 'Chase'],
    ['ridden', 'First person'],
    ['free', 'Chase'],
  ]) {
    replay.camera(camera)
    replay.frame(1 / 60)
    assert.equal(during.at(-1), expected, camera)
  }
})

test('a replay can be saved, reopened elsewhere and graphed', () => {
  const { replay } = session({ meta: () => ({ piste: 'Piste 2' }) })
  replay.open({ last: 5 })
  const speed = replay.trace('speed', 50)
  assert.equal(speed.length, 50)
  assert(speed.every((v) => v > 1 && v < 40))
  const altitude = replay.trace('altitude', 50)
  assert(altitude[0] > altitude[49] + 5, 'the ride goes downhill')
  const saved = structuredClone(replay.save())
  const other = createReplay({ view: standIn() })
  const state = other.load(saved)
  assert.equal(state.meta.piste, 'Piste 2')
  assert.equal(state.duration, replay.state().duration)
  assert(other.frame(1 / 60))
  assert.equal(createReplay({ view: standIn() }).save(), null)
})

test('a tall phone screen opens the lens without moving the camera', () => {
  const { replay, view } = session()
  replay.open({ last: 4 })
  replay.camera('side')
  replay.pause()
  replay.frame(0)
  const wide = view.camera.fov
  view.camera.aspect = 9 / 19
  replay.frame(0)
  assert(view.camera.fov > wide * 1.3 && view.camera.fov < 75)
})

test('an A to B range plays, loops and stops between its marks', () => {
  const { replay } = session()
  replay.open({ last: 5 })
  replay.camera('chase')
  replay.range(3, 2)
  assert.deepEqual(replay.state().range, { from: 2, to: 3 })
  assert.equal(replay.state().time, 2)
  replay.loop(true)
  let wraps = 0,
    last = 0
  for (let i = 0; i < 200; i++) {
    replay.frame(1 / 60)
    const { time } = replay.state()
    assert(time >= 2 && time <= 3)
    if (time < last) wraps++
    last = time
  }
  assert.equal(wraps, 3)
  replay.loop(false)
  for (let i = 0; i < 100; i++) replay.frame(1 / 60)
  assert(replay.state().ended && replay.state().time === 3)
  replay.play()
  assert.equal(replay.state().time, 2)
  replay.range()
  assert.equal(replay.state().range, null)
})

test('the engine speaks game time, like the trick history', () => {
  const { replay, log } = session({ pilot: jumpAt(3, {}) })
  const { engine } = replay
  const idle = engine.getState()
  assert(!idle.active && idle.canReplay)
  assert(Math.abs(idle.startTime - log[0].time) < 1e-9)
  assert(Math.abs(idle.endTime - log.at(-1).time) < 1e-9)
  assert.equal(idle.telemetry, null)
  const [air] = engine.getMarkers()
  assert.equal(air.kind, 'highlight')
  assert.match(air.label, /^Air \d\.\d s$/)

  assert(engine.enter({ time: air.time }))
  let state = engine.getState()
  assert(state.active && state.playing)
  assert(Math.abs(state.currentTime - air.time) < 1e-9)
  assert.equal(state.startTime, idle.startTime)
  assert.equal(state.endTime, idle.endTime)
  engine.setCamera('side')
  engine.setSpeed(0.5)
  replay.frame(0.1)
  state = engine.getState()
  assert(Math.abs(state.currentTime - air.time - 0.05) < 1e-9)
  assert.equal(state.camera, 'side')
  const live = log.find((f) => f.time >= state.currentTime)
  assert(Math.abs(state.telemetry.speed - live.speed) < 0.2)
  assert(state.telemetry.pitch > 2 && state.telemetry.height > 1900)
  engine.setLoopRange(air.time, air.time + 1)
  assert(Math.abs(engine.getState().loopEnd - air.time - 1) < 1e-9)
  engine.setLoopRange(null, null)
  assert.equal(engine.getState().loopStart, null)
  engine.exit()
  assert.equal(engine.getState().active, false)
  assert.equal(createReplay({ view: standIn() }).engine.enter(), false)
  assert.equal(engine.getCameras().length, 9)
  assert.equal(engine.source, replay)
  assert(engine.getCameras().every((c) => c.id && c.label && c.hint))
})

test('the scenery follows the replay and is back around the rider when it closes', () => {
  const visits = []
  // scenery.js keeps its markers as boxes: place, half sizes and rotation.
  const post = [3, 4, 0.104, 0.104, 0.6]
  const flag = [5, 6, 0.75, 3.75]
  const { replay, log } = session({ surround: (p) => visits.push(p), markers: () => [post, flag] })
  assert.equal(visits.length, 0)
  replay.open({ last: 6 })
  assert.deepEqual(replay.save().markers, [[3, 4], flag])
  replay.pause()
  replay.seek(0)
  replay.frame(1 / 60)
  const here = replay.clip.sample(0).p
  assert.deepEqual(visits.at(-1), [here.x, here.z])
  const [x, , z] = log.at(-1).p3
  assert(Math.hypot(here.x - x, here.z - z) > 30)
  replay.close()
  const back = visits.at(-1)
  assert(Math.hypot(back[0] - x, back[1] - z) < 1e-9)
})

test('the tape hears a landing in the snowpark from its window event', () => {
  const events = new EventTarget()
  const view = standIn()
  const replay = createReplay({ view, events })
  const detail = { name: 'Blue kicker', size: 'S', zone: 'landing', distance: 18.4, time: 1.4, peak: 2.4 }
  // Send it from the physics step that lands, just before the frame is drawn.
  const { draw } = view
  let air = 0,
    sent = 0
  view.draw = (...args) => {
    const clear = arg(args, 'carve')?.clearance ?? 0
    if (air && !clear && arg(args, 'clock') > 3.3 && !sent++)
      events.dispatchEvent(new CustomEvent('vialattea:landing', { detail }))
    air = clear
    draw(...args)
  }
  ride(view, { line: piste('2'), s: 60, seconds: 7, pilot: jumpAt(3, {}) })
  const [jump, ...rest] = replay.moments().filter((m) => m.feature)
  assert.equal(rest.length, 0)
  assert.deepEqual([jump.feature, jump.size, jump.zone, jump.height], ['Blue kicker', 'S', 'landing', 2.4])
  // Its own time in the air is left alone. `time` means something else here.
  assert(Math.abs(jump.airtime - (jump.end - jump.time)) < 1e-9)
})

test('jumps are named the way the game announces them', () => {
  const jump = { type: 'jump', flip: 0, spin: 0, grab: null, airtime: 0.84 }
  assert.equal(describe(jump), 'Air 0.8 s')
  assert.equal(describe({ ...jump, flip: -1, grab: 'Indy', spin: -180 }), 'Backflip · Indy · 180°')
  assert.equal(describe({ ...jump, flip: 2 }), 'Double Frontflip')
  assert.equal(describe({ ...jump, feature: 'Red kicker' }), 'Red kicker · Air 0.8 s')
  assert.equal(describe({ type: 'crash' }), 'Wipeout')
  assert.equal(describe({ type: 'gate', name: 'Kicker 1' }), 'Kicker 1')
})

test('a still redraws a paused seek and the exact Free angle can be restored', async () => {
  const { view, replay } = session()
  view.captureFrame = () => view.camera.position.clone()
  await assert.rejects(replay.captureFrame(), /Pause/)
  replay.open()
  await assert.rejects(replay.captureFrame(), /Pause/)
  replay.pause()
  replay.seek(2)
  replay.frame(0)
  replay.camera('free')
  replay.look(0.45, 0.24)
  replay.zoom(0.79)
  const original = await replay.captureFrame()
  const restore = replay.rememberCamera()
  replay.look(-0.8, 0)
  assert(original.distanceTo(await replay.captureFrame()) > 0.5)
  replay.camera('side')
  replay.seek(4)
  const liveClock = replay.now
  const count = view.calls.length
  await replay.captureFrame()
  assert.equal(view.calls.length, count + 1)
  assert.equal(replay.state().time, 4)
  assert.equal(replay.now, liveClock)
  replay.seek(2)
  restore()
  assert.equal(replay.state().camera, 'free')
  assert(original.distanceTo(await replay.captureFrame()) < 1e-6)
  view.captureFrame = () => { throw Error('encode failed') }
  await assert.rejects(replay.captureFrame(), /encode failed/)
  assert.equal(replay.state().playing, false)
  replay.close()
  replay.open()
  restore()
  assert.equal(replay.state().camera, 'auto')
})
