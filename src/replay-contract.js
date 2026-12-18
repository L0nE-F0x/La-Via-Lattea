/**
 * Replay consumer contract & adapter for Via Lattea.
 *
 * Consumes the Replay Recording & Cinematic Camera engine (Claude #2) when attached
 * via `game.replay`, `game.replayController`, `ui.onReplayReady(engine)`, or
 * `window.viaLattea.replay.attach(engine)`.
 *
 * When no 3D replay engine is attached yet, falls back cleanly to a rolling
 * telemetry timeline buffer so the Replay UI, markers, transport controls,
 * A-B looping, camera selector, and trick-history jumps remain fully functional
 * and testable in isolation.
 *
 * Expected live engine interface (any subset supported):
 *   enter(opts?) / open(opts?) / startReplay(opts?)
 *   exit() / close() / stopReplay()
 *   play() / pause() / togglePlay()
 *   seek(seconds) / seekTo(seconds) / setTime(seconds)
 *   stepFrame(delta) / step(delta)
 *   setSpeed(rate) / setPlaybackRate(rate)
 *   setCamera(id) / setCameraMode(id)
 *   cycleCamera(dir?)
 *   setLoop(enabled) / setLoopRange(startSec, endSec)
 *   getState() -> ReplayState
 *   getMarkers?() -> ReplayMarker[]
 *   getCameras?() -> Array<string | { id, label, hint? }>
 *   subscribe?(fn) -> unsubscribe
 */

export const REPLAY_SPEEDS = [0.25, 0.5, 1, 2]

export const DEFAULT_REPLAY_CAMERAS = [
  { id: 'chase', label: 'Chase', hint: 'Dynamic follow behind the rider' },
  { id: 'orbit', label: 'Orbit', hint: 'Sweeping 360° cinematic arc' },
  { id: 'trackside', label: 'Trackside', hint: 'Broadcast camera panning from the piste edge' },
  { id: 'drone', label: 'Drone', hint: 'High alpine aerial tracking shot' },
  { id: 'board', label: 'Board cam', hint: 'Low-angle snow-level action view' },
  { id: 'free', label: 'Free', hint: 'Manual look and framing' },
]

const MAX_BUFFER_SECONDS = 90
const MIN_SAMPLE_INTERVAL = 1 / 25
const DEFAULT_FPS = 60

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

function niceCameraLabel(id) {
  const s = String(id || 'chase').replace(/[-_]+/g, ' ').trim()
  if (!s) return 'Chase'
  return s.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function normalizeCameras(raw) {
  if (!Array.isArray(raw) || !raw.length) return DEFAULT_REPLAY_CAMERAS.map((c) => ({ ...c }))
  const out = []
  const seen = new Set()
  for (const item of raw) {
    const id = typeof item === 'string' ? item : String(item?.id || item?.key || item?.name || '')
    if (!id || seen.has(id)) continue
    seen.add(id)
    const fallback = DEFAULT_REPLAY_CAMERAS.find((c) => c.id === id.toLowerCase())
    out.push({
      id,
      label: typeof item === 'object' && item.label ? String(item.label) : fallback?.label || niceCameraLabel(id),
      hint: typeof item === 'object' && item.hint ? String(item.hint) : fallback?.hint || '',
    })
  }
  return out.length ? out : DEFAULT_REPLAY_CAMERAS.map((c) => ({ ...c }))
}

export function normalizeMarker(raw, fallbackIndex = 0) {
  if (!raw || typeof raw !== 'object') return null
  const time = Number(raw.time ?? raw.t ?? raw.timestamp)
  if (!Number.isFinite(time)) return null
  const kind = ['highlight', 'trick', 'wipeout', 'run', 'bookmark'].includes(raw.kind) ? raw.kind : 'trick'
  return {
    id: String(raw.id || raw.trickId || `mk-${fallbackIndex}-${Math.round(time * 100)}`),
    time,
    kind,
    label: String(raw.label || raw.name || 'Moment').slice(0, 96),
    points: Math.max(0, Math.round(Number(raw.points) || 0)),
    outcome: raw.outcome || (kind === 'wipeout' ? 'wipeout' : 'clean'),
    route: String(raw.route || '').slice(0, 64),
    area: String(raw.area || '').slice(0, 48),
    trickId: raw.trickId ? String(raw.trickId) : '',
  }
}

export function normalizeSpeed(rate) {
  const r = Number(rate)
  if (!Number.isFinite(r) || r <= 0) return 1
  return clamp(r, 0.1, 2)
}

export function normalizeReplayState(raw = {}, extras = {}) {
  const startTime = Number.isFinite(Number(raw.startTime)) ? Number(raw.startTime) : 0
  const rawEnd = Number.isFinite(Number(raw.endTime))
    ? Number(raw.endTime)
    : Number.isFinite(Number(raw.duration))
      ? startTime + Math.max(0, Number(raw.duration))
      : startTime
  const endTime = Math.max(startTime, rawEnd)
  const duration = Math.max(0, endTime - startTime)
  const currentTime = clamp(
    Number.isFinite(Number(raw.currentTime ?? raw.time)) ? Number(raw.currentTime ?? raw.time) : endTime,
    startTime,
    endTime,
  )
  const cameras = normalizeCameras(raw.cameras ?? extras.cameras)
  const cameraId = String(raw.camera ?? raw.cameraMode ?? cameras[0].id)
  const camera = cameras.some((c) => c.id === cameraId) ? cameraId : cameras[0].id
  const fps = Math.max(15, Math.min(240, Math.round(Number(raw.fps) || DEFAULT_FPS)))
  const loopStart = Number.isFinite(Number(raw.loopStart))
    ? clamp(Number(raw.loopStart), startTime, endTime)
    : null
  const loopEnd = Number.isFinite(Number(raw.loopEnd))
    ? clamp(Number(raw.loopEnd), startTime, endTime)
    : null
  const validLoopRange = loopStart !== null && loopEnd !== null && loopEnd - loopStart >= 0.2

  const combinedMarkers = mergeMarkers(raw.markers, extras.markers, startTime, endTime)

  return {
    active: Boolean(raw.active),
    playing: Boolean(raw.playing),
    isLiveEngine: Boolean(raw.isLiveEngine ?? extras.isLiveEngine),
    engineName: String(raw.engineName || extras.engineName || (extras.isLiveEngine ? 'Cinematic engine' : 'Telemetry timeline')),
    canReplay: Boolean(raw.canReplay ?? duration > 0.05),
    startTime,
    endTime,
    duration,
    currentTime,
    progress: duration > 0 ? clamp((currentTime - startTime) / duration, 0, 1) : 0,
    speed: normalizeSpeed(raw.speed ?? raw.playbackRate ?? 1),
    camera,
    cameras,
    loop: raw.loop !== undefined ? Boolean(raw.loop) : true,
    loopStart: validLoopRange ? loopStart : null,
    loopEnd: validLoopRange ? loopEnd : null,
    fps,
    hasFixedFps: Number.isFinite(Number(raw.fps)) && Number(raw.fps) > 0,
    frameCount: Math.max(0, Math.round(Number(raw.frameCount) || duration * fps)),
    telemetry: raw.telemetry ? { ...raw.telemetry } : null,
    markers: combinedMarkers,
  }
}

function mergeMarkers(primary, secondary, startTime, endTime) {
  const list = []
  const seen = new Set()
  const addAll = (arr) => {
    if (!Array.isArray(arr)) return
    for (let i = 0; i < arr.length; i++) {
      const m = normalizeMarker(arr[i], list.length + i)
      if (!m) continue
      if (endTime > startTime && (m.time < startTime - 0.5 || m.time > endTime + 0.5)) continue
      const dedupeKey = `${Math.round(m.time * 5)}:${m.kind}:${m.label}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      list.push(m)
    }
  }
  addAll(primary)
  addAll(secondary)
  list.sort((a, b) => a.time - b.time)
  return list
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * Lightweight rolling telemetry replay buffer.
 * Records timestamped rider snapshots and event markers while playing so the
 * Replay UI can scrub, step, play/pause, loop, and jump to trick highlights
 * even before Claude #2's 3D replay renderer is wired in.
 */
export function createTelemetryReplayBuffer({ maxDuration = MAX_BUFFER_SECONDS } = {}) {
  const frames = []
  let frameHead = 0
  const markers = []
  let markerHead = 0
  let active = false
  let playing = false
  let currentTime = 0
  let speed = 1
  let camera = DEFAULT_REPLAY_CAMERAS[0].id
  let loop = true
  let loopStart = null
  let loopEnd = null
  const listeners = new Set()

  function notify() {
    const state = getState()
    for (const fn of listeners) fn(state)
  }

  function trimToWindow(latestTime) {
    const cutoff = latestTime - maxDuration
    while (frames.length - frameHead > 2 && frames[frameHead].time < cutoff) frameHead++
    if (frameHead > 64 && frameHead * 2 >= frames.length) {
      frames.splice(0, frameHead)
      frameHead = 0
    }
    const firstTime = frames.length > frameHead ? frames[frameHead].time : cutoff
    while (markers.length > markerHead && markers[markerHead].time < firstTime - 0.5) markerHead++
    if (markerHead > 32 && markerHead * 2 >= markers.length) {
      markers.splice(0, markerHead)
      markerHead = 0
    }
  }

  function recordFrame(sample) {
    if (active || !sample || !Number.isFinite(Number(sample.time))) return
    const t = Number(sample.time)
    if (frames.length > frameHead) {
      const last = frames[frames.length - 1]
      if (t < last.time - 0.05) {
        // Simulation reset
        frames.length = 0
        frameHead = 0
        markers.length = 0
        markerHead = 0
        loopStart = loopEnd = null
      } else if (t - last.time < MIN_SAMPLE_INTERVAL) {
        return
      }
    }
    frames.push({
      time: t,
      p: Array.isArray(sample.p) ? [Number(sample.p[0]) || 0, Number(sample.p[1]) || 0] : [0, 0],
      height: Number(sample.height) || 0,
      air: Number(sample.air) || 0,
      speed: Number(sample.speed) || 0,
      pitch: Number(sample.pitch) || 0,
      rot: Number(sample.rot) || 0,
      camYaw: Number(sample.camYaw) || 0,
      mode: String(sample.mode || 'walk'),
      route: String(sample.route || 'On piste'),
      area: String(sample.area || 'Sestriere'),
      surface: String(sample.surface || 'groomed'),
      switch: Boolean(sample.switch),
      wipeout: Boolean(sample.wipeout),
      score: Number(sample.score) || 0,
      hour: Number.isFinite(Number(sample.hour)) ? Number(sample.hour) : 9,
    })
    trimToWindow(t)
    currentTime = t
  }

  function addMarker(raw) {
    const count = markers.length - markerHead
    const m = normalizeMarker(raw, count)
    if (!m) return null
    markers.push(m)
    if (markers.length - markerHead > 60) {
      markerHead++
      if (markerHead > 32 && markerHead * 2 >= markers.length) {
        markers.splice(0, markerHead)
        markerHead = 0
      }
    }
    if (active) notify()
    return m
  }

  function sampleAt(timeSec) {
    const count = frames.length - frameHead
    if (!count) return null
    if (count === 1 || timeSec <= frames[frameHead].time) return { ...frames[frameHead] }
    const last = frames[frames.length - 1]
    if (timeSec >= last.time) return { ...last }
    let lo = frameHead
    let hi = frames.length - 1
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (frames[mid].time <= timeSec) lo = mid
      else hi = mid
    }
    const a = frames[lo]
    const b = frames[hi]
    const span = Math.max(1e-5, b.time - a.time)
    const u = clamp((timeSec - a.time) / span, 0, 1)
    return {
      ...a,
      time: timeSec,
      p: [lerp(a.p[0], b.p[0], u), lerp(a.p[1], b.p[1], u)],
      height: lerp(a.height, b.height, u),
      air: lerp(a.air, b.air, u),
      speed: lerp(a.speed, b.speed, u),
      pitch: Math.round(lerp(a.pitch, b.pitch, u)),
    }
  }

  function bounds() {
    if (frames.length <= frameHead) return { startTime: 0, endTime: 0 }
    return { startTime: frames[frameHead].time, endTime: frames[frames.length - 1].time }
  }

  function getState() {
    const { startTime, endTime } = bounds()
    const t = clamp(currentTime, startTime, endTime)
    const frameCount = frames.length - frameHead
    return normalizeReplayState(
      {
        active,
        playing,
        isLiveEngine: false,
        engineName: 'Telemetry timeline',
        canReplay: frameCount >= 2 && endTime - startTime >= 0.05,
        startTime,
        endTime,
        currentTime: t,
        speed,
        camera,
        cameras: DEFAULT_REPLAY_CAMERAS,
        loop,
        loopStart,
        loopEnd,
        fps: DEFAULT_FPS,
        frameCount,
        telemetry: sampleAt(t),
        markers: markerHead ? markers.slice(markerHead) : markers,
      },
      { isLiveEngine: false },
    )
  }

  function seek(timeSec) {
    const { startTime, endTime } = bounds()
    currentTime = clamp(Number(timeSec) || 0, startTime, endTime)
    notify()
    return currentTime
  }

  function enter(opts = {}) {
    const { startTime, endTime } = bounds()
    active = true
    const target = Number.isFinite(Number(opts.time))
      ? clamp(Number(opts.time), startTime, endTime)
      : Math.max(startTime, endTime - Math.min(8, endTime - startTime))
    currentTime = target
    playing = opts.autoplay !== false && endTime > startTime
    notify()
    return true
  }

  function exit() {
    active = false
    playing = false
    notify()
  }

  function play() {
    const { startTime, endTime } = bounds()
    if (endTime <= startTime) return
    const lo = loopStart !== null && loopEnd !== null ? loopStart : startTime
    const hi = loopStart !== null && loopEnd !== null ? loopEnd : endTime
    if (currentTime >= hi - 0.02) currentTime = lo
    playing = true
    notify()
  }

  function pause() {
    playing = false
    notify()
  }

  function togglePlay() {
    if (playing) pause()
    else play()
  }

  function stepFrame(delta = 1) {
    playing = false
    seek(currentTime + (Number(delta) || 0) / DEFAULT_FPS)
  }

  function setSpeed(rate) {
    speed = normalizeSpeed(rate)
    notify()
  }

  function setCamera(id) {
    if (DEFAULT_REPLAY_CAMERAS.some((c) => c.id === id)) {
      camera = id
      notify()
    }
  }

  function cycleCamera(dir = 1) {
    const idx = DEFAULT_REPLAY_CAMERAS.findIndex((c) => c.id === camera)
    const next = (idx + (dir >= 0 ? 1 : -1) + DEFAULT_REPLAY_CAMERAS.length) % DEFAULT_REPLAY_CAMERAS.length
    camera = DEFAULT_REPLAY_CAMERAS[next].id
    notify()
  }

  function setLoop(enabled) {
    loop = Boolean(enabled)
    notify()
  }

  function setLoopRange(startSec, endSec) {
    if (startSec === null || endSec === null) {
      loopStart = loopEnd = null
      notify()
      return
    }
    const { startTime, endTime } = bounds()
    const a = clamp(Number(startSec), startTime, endTime)
    const b = clamp(Number(endSec), startTime, endTime)
    if (b - a >= 0.2) {
      loopStart = a
      loopEnd = b
      if (currentTime < a || currentTime > b) currentTime = a
    } else {
      loopStart = loopEnd = null
    }
    notify()
  }

  function tick(dtSec) {
    if (!active || !playing) return
    const dt = clamp(Number(dtSec) || 0, 0, 0.25)
    if (!dt) return
    const { startTime, endTime } = bounds()
    if (endTime <= startTime) {
      playing = false
      notify()
      return
    }
    const lo = loopStart !== null && loopEnd !== null ? loopStart : startTime
    const hi = loopStart !== null && loopEnd !== null ? loopEnd : endTime
    let next = currentTime + dt * speed
    if (next >= hi) {
      if (loop) next = lo + ((next - hi) % Math.max(0.05, hi - lo))
      else {
        next = hi
        playing = false
      }
    }
    currentTime = clamp(next, startTime, endTime)
    notify()
  }

  function clear() {
    frames.length = 0
    frameHead = 0
    markers.length = 0
    markerHead = 0
    loopStart = loopEnd = null
    active = playing = false
    currentTime = 0
    notify()
  }

  return {
    recordFrame,
    addMarker,
    isActive: () => active,
    getState,
    getMarkers: () => markers.slice(markerHead).map((m) => ({ ...m })),
    getCameras: () => DEFAULT_REPLAY_CAMERAS.map((c) => ({ ...c })),
    enter,
    exit,
    play,
    pause,
    togglePlay,
    seek,
    stepFrame,
    setSpeed,
    setCamera,
    cycleCamera,
    setLoop,
    setLoopRange,
    tick,
    clear,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}

/**
 * Uniform adapter that wraps either Claude #2's live Replay & Cinematic Camera
 * engine OR our standalone telemetry fallback, exposing one clean contract to
 * the Replay UI.
 */
export function createReplayAdapter({ engine = null, fallback = null } = {}) {
  let live = engine || null
  let unsubLive = null
  let unsubFallback = null
  let localLoopStart = null
  let localLoopEnd = null
  const listeners = new Set()

  function readRaw(target) {
    if (!target) return {}
    if (typeof target.getState === 'function') return target.getState() || {}
    if (target.state && typeof target.state === 'object') return target.state
    return target
  }

  function getState() {
    const fbState = fallback ? readRaw(fallback) : {}
    if (!live) {
      return normalizeReplayState(fbState, { isLiveEngine: false })
    }
    const raw = readRaw(live)
    const cameras = typeof live.getCameras === 'function' ? live.getCameras() : raw.cameras
    const liveMarkers = typeof live.getMarkers === 'function' ? live.getMarkers() : raw.markers
    const merged = normalizeReplayState(
      {
        ...raw,
        loopStart: raw.loopStart ?? localLoopStart,
        loopEnd: raw.loopEnd ?? localLoopEnd,
        telemetry: raw.telemetry ?? fbState.telemetry ?? null,
        markers: liveMarkers,
      },
      {
        isLiveEngine: true,
        engineName: raw.engineName || live.name || 'Cinematic engine',
        cameras,
        markers: fbState.markers,
      },
    )
    return merged
  }

  function notify() {
    const s = getState()
    for (const fn of listeners) fn(s)
  }

  function bindSources() {
    unsubLive?.()
    unsubLive = null
    unsubFallback?.()
    unsubFallback = null
    if (live) {
      const sub = live.subscribe || live.onChange
      if (typeof sub === 'function') unsubLive = sub.call(live, notify) || null
    }
    if (fallback && typeof fallback.subscribe === 'function') {
      unsubFallback = fallback.subscribe(() => {
        if (!live) notify()
      })
    }
  }

  bindSources()

  function target() {
    return live || fallback
  }

  function call(names, ...args) {
    const t = target()
    if (!t) return undefined
    for (const name of names) {
      if (typeof t[name] === 'function') {
        const res = t[name](...args)
        notify()
        return res
      }
    }
    return undefined
  }

  function attachEngine(nextEngine) {
    live = nextEngine || null
    localLoopStart = null
    localLoopEnd = null
    bindSources()
    notify()
  }

  function enter(opts = {}) {
    return call(['enter', 'open', 'startReplay', 'start'], opts)
  }

  function exit() {
    return call(['exit', 'close', 'stopReplay', 'stop'])
  }

  function play() {
    return call(['play', 'resume'])
  }

  function pause() {
    return call(['pause'])
  }

  function togglePlay() {
    const t = target()
    if (!t) return
    if (typeof t.togglePlay === 'function') {
      t.togglePlay()
      notify()
      return
    }
    const s = getState()
    if (s.playing) pause()
    else play()
  }

  function seek(timeSec) {
    const s = getState()
    const clamped = clamp(Number(timeSec) || 0, s.startTime, s.endTime)
    const t = target()
    if (!t) return clamped
    if (typeof t.seek === 'function') t.seek(clamped)
    else if (typeof t.seekTo === 'function') t.seekTo(clamped)
    else if (typeof t.setTime === 'function') t.setTime(clamped)
    else if (typeof t.seekProgress === 'function' && s.duration > 0) {
      t.seekProgress((clamped - s.startTime) / s.duration)
    }
    notify()
    return clamped
  }

  function seekProgress(u) {
    const s = getState()
    return seek(s.startTime + clamp(Number(u) || 0, 0, 1) * s.duration)
  }

  function stepFrame(delta = 1) {
    const t = target()
    if (!t) return
    if (typeof t.stepFrame === 'function') {
      t.stepFrame(delta)
      notify()
      return
    }
    if (typeof t.step === 'function') {
      t.step(delta)
      notify()
      return
    }
    const s = getState()
    pause()
    seek(s.currentTime + (Number(delta) || 0) / s.fps)
  }

  function setSpeed(rate) {
    const clean = normalizeSpeed(rate)
    call(['setSpeed', 'setPlaybackRate', 'setRate'], clean)
  }

  function setCamera(id) {
    call(['setCamera', 'setCameraMode', 'selectCamera'], id)
  }

  function cycleCamera(dir = 1) {
    const t = target()
    if (!t) return
    if (typeof t.cycleCamera === 'function') {
      t.cycleCamera(dir)
      notify()
      return
    }
    if (dir >= 0 && typeof t.nextCamera === 'function') {
      t.nextCamera()
      notify()
      return
    }
    const s = getState()
    const idx = s.cameras.findIndex((c) => c.id === s.camera)
    const next = (idx + (dir >= 0 ? 1 : -1) + s.cameras.length) % s.cameras.length
    setCamera(s.cameras[next].id)
  }

  function setLoop(enabled) {
    call(['setLoop'], Boolean(enabled))
  }

  function look(dx, dy) {
    const t = target()
    if (!t) return
    const x = Number(dx) || 0
    const y = Number(dy) || 0
    if (!x && !y) return
    if (typeof t.source?.look === 'function') t.source.look(x, y)
    else if (typeof t.look === 'function') t.look(x, y)
  }

  function zoom(factor) {
    const t = target()
    const f = Number(factor)
    if (!t || !Number.isFinite(f) || f <= 0) return
    if (typeof t.source?.zoom === 'function') t.source.zoom(f)
    else if (typeof t.zoom === 'function') t.zoom(f)
  }

  function setLoopRange(startSec, endSec) {
    const t = target()
    if (t && typeof t.setLoopRange === 'function') {
      t.setLoopRange(startSec, endSec)
    } else if (startSec === null || endSec === null) {
      localLoopStart = localLoopEnd = null
    } else {
      const s = getState()
      const a = clamp(Number(startSec), s.startTime, s.endTime)
      const b = clamp(Number(endSec), s.startTime, s.endTime)
      if (b - a >= 0.2) {
        localLoopStart = a
        localLoopEnd = b
      }
    }
    notify()
  }

  function jumpToMarker(markerOrIndex, leadInSec = 1.2) {
    const s = getState()
    const marker =
      typeof markerOrIndex === 'number'
        ? s.markers[markerOrIndex]
        : typeof markerOrIndex === 'string'
          ? s.markers.find((m) => m.id === markerOrIndex || m.trickId === markerOrIndex)
          : markerOrIndex
    if (!marker) return null
    seek(Math.max(s.startTime, marker.time - Math.max(0, leadInSec)))
    return marker
  }

  function adjacentMarker(dir = 1, leadInSec = 1.2) {
    const s = getState()
    if (!s.markers.length) return null
    const t = s.currentTime
    const targetOf = (m) => Math.max(s.startTime, m.time - Math.max(0, leadInSec))
    if (dir > 0) {
      const next = s.markers.find((m) => targetOf(m) > t + 0.15) || s.markers[0]
      return jumpToMarker(next, leadInSec)
    }
    const prev = [...s.markers].reverse().find((m) => targetOf(m) < t - 0.15) || s.markers[s.markers.length - 1]
    return jumpToMarker(prev, leadInSec)
  }

  function isActive() {
    if (!live) {
      if (!fallback) return false
      if (typeof fallback.isActive === 'function') return Boolean(fallback.isActive())
      return Boolean(readRaw(fallback).active)
    }
    if (typeof live.isActive === 'function') return Boolean(live.isActive())
    if (live.source && typeof live.source.active === 'boolean') return live.source.active
    return Boolean(readRaw(live).active)
  }

  function tick(dtSec) {
    if (!live) {
      fallback?.tick?.(dtSec)
      return
    }
    if (typeof live.tick === 'function') {
      live.tick(dtSec)
    }
    // Enforce A-B loop range even if the live engine doesn't implement setLoopRange natively
    if (!live.setLoopRange && localLoopStart !== null && localLoopEnd !== null && isActive()) {
      const s = getState()
      if (s.active && s.playing && s.loopStart !== null && s.loopEnd !== null) {
        if (s.currentTime >= s.loopEnd) {
          if (s.loop) seek(s.loopStart)
          else pause()
        }
      }
    }
  }

  function blocksSimulation() {
    if (!isActive()) return false
    if (!live) return true
    if (typeof live.blocksSimulation === 'function') return Boolean(live.blocksSimulation())
    if (typeof live.blocksSimulation === 'boolean') return live.blocksSimulation
    // Live 3D replay engines render inside the main frame loop and handle simulation pausing internally.
    return false
  }

  return {
    attachEngine,
    get isLiveEngine() {
      return Boolean(live)
    },
    isActive,
    getState,
    enter,
    exit,
    play,
    pause,
    togglePlay,
    seek,
    seekProgress,
    stepFrame,
    setSpeed,
    setCamera,
    cycleCamera,
    setLoop,
    setLoopRange,
    look,
    zoom,
    jumpToMarker,
    adjacentMarker,
    tick,
    blocksSimulation,
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    dispose() {
      unsubLive?.()
      unsubFallback?.()
      listeners.clear()
    },
  }
}
