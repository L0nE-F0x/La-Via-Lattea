import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_REPLAY_CAMERAS,
  createReplayAdapter,
  createTelemetryReplayBuffer,
} from '../src/replay-contract.js'

test('telemetry replay buffer records rolling window, interpolates frames, steps and loops A-B cleanly', () => {
  const buf = createTelemetryReplayBuffer({ maxDuration: 10 })
  assert.equal(buf.getState().canReplay, false)

  for (let i = 0; i <= 120; i++) {
    const t = i * 0.1
    buf.recordFrame({
      time: t,
      p: [t * 5, t * 10],
      height: 2200 - t * 2,
      air: i === 100 ? 2.0 : 0,
      speed: 10 + t * 0.5,
      pitch: 15,
      route: 'Kandahar Agnelli',
      area: 'Sestriere',
      surface: 'groomed',
      switch: t >= 8,
    })
  }
  buf.addMarker({ time: 10.0, kind: 'highlight', label: 'Backflip · 360°', points: 810, route: 'Kandahar Agnelli' })

  const state = buf.getState()
  assert.equal(state.canReplay, true)
  assert(state.duration <= 10.1 && state.duration >= 9.8, 'rolling buffer trims to maxDuration')
  assert.equal(state.markers.length, 1)

  buf.enter({ time: 6.0, autoplay: false })
  assert.equal(buf.getState().active, true)
  assert.equal(buf.getState().playing, false)

  // Interpolated midpoint telemetry
  buf.seek(6.05)
  const mid = buf.getState().telemetry
  assert(Math.abs(mid.height - (2200 - 6.05 * 2)) < 0.05)

  // Frame stepping
  const beforeStep = buf.getState().currentTime
  buf.stepFrame(1)
  assert(Math.abs(buf.getState().currentTime - (beforeStep + 1 / 60)) < 1e-4)

  // A-B loop playback at 0.5x
  buf.setSpeed(0.5)
  buf.setLoop(true)
  buf.setLoopRange(8.0, 9.0)
  buf.play()
  buf.tick(0.25) // +0.125s -> 8.125
  assert(buf.getState().currentTime > 8.1 && buf.getState().currentTime < 8.2)
  // Step past B -> wraps cleanly inside [8.0, 9.0]
  for (let i = 0; i < 10; i++) buf.tick(0.25)
  const looped = buf.getState().currentTime
  assert(looped >= 8.0 && looped <= 9.0, `expected time inside [8, 9], got ${looped}`)

  // Camera cycling
  const firstCam = buf.getState().camera
  buf.cycleCamera(1)
  assert.notEqual(buf.getState().camera, firstCam)
  assert.equal(buf.getState().cameras.length, DEFAULT_REPLAY_CAMERAS.length)

  buf.exit()
  assert.equal(buf.getState().active, false)
})

test('replay adapter seamlessly consumes Claude #2 live replay & cinematic camera interface', () => {
  const fallback = createTelemetryReplayBuffer()
  fallback.recordFrame({ time: 1.0, p: [0, 0], height: 2100, speed: 8, route: 'Standard', area: 'Sestriere' })
  fallback.recordFrame({ time: 6.0, p: [0, 50], height: 2085, speed: 14, route: 'Standard', area: 'Sestriere' })
  fallback.addMarker({ id: 'tr-1', time: 4.5, kind: 'highlight', label: 'Frontflip · Indy', points: 600 })

  const adapter = createReplayAdapter({ fallback })
  assert.equal(adapter.isLiveEngine, false)
  adapter.enter()
  assert.equal(adapter.blocksSimulation(), true, 'standalone telemetry mode freezes live sim')
  adapter.exit()

  // Simulate Claude #2's live Replay Recording & Cinematic Camera engine using alternate method names
  const calls = []
  const subs = new Set()
  const liveState = {
    active: false,
    playing: false,
    startTime: 0,
    endTime: 12,
    currentTime: 12,
    playbackRate: 1,
    cameraMode: 'cinematic-orbit',
    loop: true,
    fps: 60,
    cameras: [
      { id: 'cinematic-orbit', label: 'Orbit', hint: 'Smooth 360° snowpark orbit' },
      { id: 'low-follow', label: 'Low Follow', hint: 'Close edge spray tracking' },
      { id: 'heli', label: 'Heli', hint: 'Wide alpine tracking shot' },
    ],
    markers: [{ id: 'cam-1', time: 8.2, kind: 'trick', label: 'Snowpark Kicker', points: 400 }],
    telemetry: { speed: 15, height: 2090, pitch: 18, air: 1.4, route: 'Sestriere Snowpark', area: 'Sestriere' },
  }
  const notifyLive = () => subs.forEach((fn) => fn())
  const mockLiveEngine = {
    name: 'Via Lattea Replay Camera',
    source: {
      look(dx, dy) {
        calls.push(['source.look', dx, dy])
      },
      zoom(factor) {
        calls.push(['source.zoom', factor])
      },
    },
    startReplay(opts) {
      calls.push(['startReplay', opts])
      liveState.active = true
      liveState.playing = true
      if (opts?.time !== undefined) liveState.currentTime = opts.time
      notifyLive()
    },
    stopReplay() {
      calls.push(['stopReplay'])
      liveState.active = false
      liveState.playing = false
      notifyLive()
    },
    play() {
      liveState.playing = true
      notifyLive()
    },
    pause() {
      liveState.playing = false
      notifyLive()
    },
    seekTo(t) {
      calls.push(['seekTo', t])
      liveState.currentTime = t
      notifyLive()
    },
    step(delta) {
      calls.push(['step', delta])
      liveState.playing = false
      liveState.currentTime += delta / 60
      notifyLive()
    },
    setPlaybackRate(rate) {
      calls.push(['setPlaybackRate', rate])
      liveState.playbackRate = rate
      notifyLive()
    },
    setCameraMode(id) {
      calls.push(['setCameraMode', id])
      liveState.cameraMode = id
      notifyLive()
    },
    setLoop(on) {
      liveState.loop = on
      notifyLive()
    },
    getState: () => ({ ...liveState }),
    onChange(fn) {
      subs.add(fn)
      return () => subs.delete(fn)
    },
  }

  let notifications = 0
  const unsub = adapter.subscribe(() => {
    notifications += 1
  })
  adapter.attachEngine(mockLiveEngine)
  assert.equal(adapter.isLiveEngine, true)
  assert(notifications >= 1)

  adapter.enter({ time: 3.0 })
  const s = adapter.getState()
  assert.equal(s.active, true)
  assert.equal(s.engineName, 'Via Lattea Replay Camera')
  assert.equal(s.cameras.length, 3)
  assert.equal(s.camera, 'cinematic-orbit')
  // Markers from BOTH Claude #2 and our stats observer are merged and sorted!
  assert.equal(s.markers.length, 2)
  assert.equal(s.markers[0].time, 4.5)
  assert.equal(s.markers[1].time, 8.2)
  // Live 3D engine renders in the main loop without hard-pausing render()
  assert.equal(adapter.blocksSimulation(), false)

  // Speed, camera cycling, marker jumping, frame step, and adapter-enforced A-B loop
  adapter.setSpeed(0.25)
  assert.equal(adapter.getState().speed, 0.25)
  adapter.cycleCamera(1)
  assert.equal(adapter.getState().camera, 'low-follow')

  adapter.jumpToMarker('tr-1', 1.2)
  assert(Math.abs(adapter.getState().currentTime - 3.3) < 1e-6)

  adapter.adjacentMarker(1)
  assert(Math.abs(adapter.getState().currentTime - 7.0) < 1e-6)

  adapter.adjacentMarker(-1)
  assert(Math.abs(adapter.getState().currentTime - 3.3) < 1e-6)

  adapter.stepFrame(1)
  assert(calls.some(([name, arg]) => name === 'step' && arg === 1))

  // Free camera drag (in radians) & wheel (>1 = further away) forwarded to engine.source.look / .zoom
  adapter.look(0.08, -0.04)
  adapter.zoom(1.12)
  assert(calls.some(([name, dx, dy]) => name === 'source.look' && dx === 0.08 && dy === -0.04))
  assert(calls.some(([name, factor]) => name === 'source.zoom' && factor === 1.12))

  // Adapter enforces A-B loop bounds even when live engine lacks setLoopRange
  adapter.setLoopRange(4.0, 6.0)
  adapter.play()
  liveState.currentTime = 6.2
  adapter.tick(0.016)
  assert.equal(adapter.getState().currentTime, 4.0)

  adapter.exit()
  assert.equal(adapter.getState().active, false)
  unsub()
  adapter.dispose()
})
