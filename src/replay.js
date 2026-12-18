import { V, clamp } from './geometry.js'
import { crashPlayback, crashSeconds } from './crash-playback.js'
import { loadClip } from './replay-clip.js'
import { cameras, freeCamera } from './replay-cameras.js'
import { director } from './replay-director.js'
import { drawArguments, drawInputs, emptyFrame } from './replay-frames.js'
import { replayEngine } from './replay-engine.js'
import { createRecorder } from './replay-recorder.js'

// The public face of the replay system. It sits between the game and
// view.draw(): live frames are recorded on their way through, and a replay
// sends the recorded ones back down the same path with a new camera.
//
//   const replay = createReplay({ view, prefs, boxes, posts })
//   const fx = replay.effects(effects(...))      record the snow and guests too
//   if (replay.active) return replay.frame(dt)   in the frame loop
//
// docs/replay/README.md has the wiring and the contract for the interface.
export function createReplay({
  view,
  prefs = {},
  // Walls the cameras keep out of, and round posts such as lift towers.
  boxes = () => [],
  posts = () => [],
  // Things a rider brushes past but a camera must not film through: a piste
  // marker as scenery.js has it, or [x, z, half the width, height] for a flag.
  markers = () => [],
  // Bring the pistes and buildings around a point into the scene, as [x, z].
  // They are built near the rider, and a long replay starts well uphill.
  surround = () => {},
  // Where the snowpark announces its landings.
  events = globalThis.window,
  meta = (into = {}) => into,
  calm = () => false,
  seconds = 45,
}) {
  const recorder = createRecorder({ seconds })
  const draw = view.draw
  const terrain = view.terrain ?? {}
  // Read these on use. The game replaces them once the terrace is in place.
  const height = (x, z) => (terrain.snowHeight ?? terrain.walkHeight ?? terrain.height)(x, z)
  const listeners = new Set()
  const frame = emptyFrame()
  const shot = { eye: V(), aim: V(), fov: 50, shot: 0, camera: 'ridden' }
  const centre = V()
  const runBuf = {
    yaw: 0,
    mode: '',
    speed: 0,
    edge: 0,
    air: 0,
    slip: 0,
    groomed: false,
    open: false,
    hour: 0,
    surface: null,
  }
  const drawIn = { first: false, fov: 50, effects: null, time: 0, visitors: null }
  const location = { route: '', area: '' }
  const homePos = [0, 0]
  let run = null,
    scene = null

  let clip = null,
    debris = null,
    direct = null,
    free = null,
    camera = 'auto',
    t = 0,
    speed = 1,
    loop = false,
    range = null,
    playing = false,
    ended = false,
    lens = 0,
    shown = -1,
    home = null

  const surroundings = (p) => ({
    trees: [
      ...(view.trunks ?? []),
      ...posts().filter((post) => Math.hypot(post[0] - p.x, post[1] - p.z) < 60),
    ],
    boxes: [...boxes()],
    markers: [...markers()],
  })

  view.draw = (...args) => {
    drawIn.first = prefs.camera === 'First person'
    drawIn.fov = view.camera.fov
    drawIn.effects = run
    for (let i = 0; i < drawInputs.length; i++) drawIn[drawInputs[i]] = args[i]
    // Only the player's own time orders the tape. A conversation redraws the
    // scene with a frozen clock, which overwrites nothing worth keeping.
    drawIn.time = drawIn.clock
    drawIn.visitors = scene?.visitors
    if (drawIn.kind !== 'none' && Number.isFinite(drawIn.time)) {
      // A fast rider can already be on the next piste by the time they
      // press replay. Remember the names at the actual point of the shot.
      const here = meta(location)
      drawIn.route = here.route
      drawIn.area = here.area
      drawIn.race = here.race
      recorder.frame(drawIn, surroundings)
    }
    run = null
    if (drawIn.p) {
      homePos[0] = drawIn.p.x
      homePos[1] = drawIn.p.z
      home = homePos
    }
    return draw(...args)
  }

  events?.addEventListener('vialattea:landing', ({ detail }) => recorder.mark('landing', detail))

  // effects() from effects.js, with every call noted for the replay. The
  // landing and the burst of a crash are one-off impulses, so they go on the
  // tape as cues and play once as the replay passes them.
  function effects(fx) {
    scene = fx
    const tapped = (...args) => {
      const [, yaw, mode, , pace, edge, air, slip, groomed, open, hour, surface, landing] = args
      runBuf.yaw = yaw
      runBuf.mode = mode
      runBuf.speed = pace
      runBuf.edge = edge
      runBuf.air = air
      runBuf.slip = slip
      runBuf.groomed = groomed
      runBuf.open = open
      runBuf.hour = hour
      runBuf.surface = surface
      run = runBuf
      if (landing) recorder.cue('landing', { ...landing, p: [...landing.p] })
      return fx(...args)
    }
    Object.assign(tapped, fx)
    if (fx.wipeout)
      tapped.wipeout = {
        ...fx.wipeout,
        burst(...args) {
          const [p, yaw, pace, kind, surface, air] = args
          const burst = fx.wipeout.burst(...args)
          recorder.cue('burst', burst ?? [[...p], yaw, pace, kind, { ...surface }, air], crashSeconds)
          return burst
        },
      }
    return tapped
  }

  // Put the snow and the people back to the recorded moment. Their own
  // clocks clear stale particles when a seek goes backwards.
  function stage(previous) {
    const run = frame.effects
    if (!scene || !run) return
    if (scene.primeSpray && (previous < 0 || t < previous || t - previous >= 0.25))
      previous = scene.primeSpray(clip, t)
    const dt = t - previous
    const runs = dt >= 0 && dt < 0.25
    const passed = runs ? clip.cues.filter((cue) => cue.at > previous && cue.at <= t) : []
    const landing = passed.findLast((cue) => cue.type === 'landing')?.data ?? null
    const p = [frame.p.x, frame.p.z]
    scene(
      ...[p, run.yaw, run.mode, frame.time, run.speed, run.edge, run.air, run.slip, run.groomed],
      ...[run.open, run.hour, run.surface, landing, frame.fall],
      clip.guestsAt(t, p),
    )
    debris?.show(t)
  }

  function look(dt) {
    if (camera === 'ridden') {
      shot.eye.copy(frame.cam)
      shot.aim.copy(frame.aim)
      shot.fov = frame.fov
      shot.shot = 0
      shot.camera = 'ridden'
      return
    }
    if (camera === 'free') {
      const { track } = direct
      const u = clamp(t * 30, 0, track.n - 1)
      const i = Math.min(track.n - 2, Math.floor(u))
      for (const [key, list] of [
        ['x', track.ax],
        ['y', track.ay],
        ['z', track.az],
      ])
        centre[key] = list[i] + (list[i + 1] - list[i]) * (u - i)
      free.view(centre, dt, clip, height, shot)
      shot.shot = 0
      shot.camera = 'free'
      return
    }
    direct.view(camera, t, shot)
    // Planned shots are framed for a wide screen. Open up on a tall one.
    const widen = clamp(1.45 / (view.camera.aspect || 1.78), 1, 1.6)
    shot.fov = (Math.atan(Math.tan((shot.fov * Math.PI) / 360) * widen) * 360) / Math.PI
  }

  function visit(p, frameTime, race) {
    surround(p, frameTime, race)
    view.moveTrees?.(...p)
  }

  function present(dt) {
    const previous = shown
    clip.sample(t, frame)
    look(dt)
    shown = t
    const cam = view.camera
    cam.position.copy(shot.eye)
    cam.lookAt(shot.aim)
    if (Math.abs(cam.fov - shot.fov) > 0.001) {
      cam.fov = shot.fov
      cam.updateProjectionMatrix()
    }
    if (frame.effects) view.setHour?.(frame.effects.hour)
    visit([frame.p.x, frame.p.z], frame.time, frame.race)
    stage(previous)
    // draw() hides the rider when the player chose first person. Show them
    // again unless this is the very view that was recorded.
    const chosen = prefs.camera
    prefs.camera = camera === 'ridden' && frame.first ? 'First person' : 'Chase'
    try {
      draw(...drawArguments(frame, shot.eye, shot.aim))
    } finally {
      prefs.camera = chosen
    }
  }

  function state() {
    if (!clip)
      return {
        open: false,
        playing: false,
        time: 0,
        duration: 0,
        camera,
        speed,
        loop,
        shots: [],
        moments: [],
      }
    const planned = camera === 'ridden' || camera === 'free' ? null : direct.plan(camera)
    const run = frame.effects
    return {
      open: true,
      playing,
      ended,
      time: t,
      duration: clip.duration,
      speed,
      // What the clock is really doing, with the director's slow motion.
      rate: playing ? speed * direct.pace(camera, t) : 0,
      loop,
      range,
      camera,
      shot: { index: shot.shot, camera: shot.camera },
      shots: planned
        ? planned.map(({ from, to, camera }) => ({ from, to, camera }))
        : [{ from: 0, to: clip.duration, camera }],
      moments: clip.moments,
      rider: {
        mode: run?.mode ?? frame.kind,
        speed: run?.speed ?? 0,
        altitude: frame.p.y,
        air: run?.air ?? 0,
        hour: run?.hour,
      },
      meta: clip.meta,
    }
  }
  function publish() {
    if (!listeners.size) return
    const now = state()
    for (const listener of listeners) listener(now)
  }

  // Redraw on the next frame even while paused. `shown` stays, so a seek
  // reads as a jump to the snow and the guests.
  function seek(seconds) {
    if (!clip || !Number.isFinite(seconds)) return
    t = clamp(seconds, 0, clip.duration)
    ended = false
    publish()
  }

  function start(next) {
    if (!next) return null
    if (!clip) lens = view.camera.fov
    debris?.close()
    clip = next
    debris = scene?.wipeout ? crashPlayback(scene.wipeout, clip) : null
    direct = director(clip, { height, calm: calm() })
    free = null
    if (camera === 'free') camera = 'auto'
    range = null
    t = 0
    shown = -1
    ended = false
    playing = true
    clip.sample(0, frame)
    look(0)
    publish()
    return state()
  }

  function advance(dt) {
    // Short steps follow the ease in and out of slow motion equally well at
    // any frame rate.
    for (let left = dt; left > 0; left -= 1 / 240)
      t += Math.min(left, 1 / 240) * speed * direct.pace(camera, t)
    const last = range?.to ?? clip.duration
    if (t < last) return
    if (loop) t = range?.from ?? 0
    else {
      t = last
      playing = false
      ended = true
    }
  }

  const replay = {
    effects,
    rememberCamera() {
      const original = clip
      const angle = camera
      const orbit = free?.clone()
      return () => {
        if (!original || clip !== original) return
        camera = angle
        free = orbit
        publish()
      }
    },
    async captureFrame() {
      if (!clip || playing) throw Error('Pause the replay before taking a photo')
      const original = clip
      const selected = camera
      const time = t
      // The viewer can cancel or close the replay during GPU readback.
      const redraw = () => {
        if (clip !== original || camera !== selected || time !== t || playing)
          throw Error('The selected frame changed')
        present(0)
      }
      redraw()
      return view.captureFrame(redraw)
    },
    // True while a replay has the screen. Hold the simulation and the input.
    get active() {
      return !!clip
    },
    frame(dt) {
      if (!clip) return false
      if (playing) advance(dt)
      present(dt)
      publish()
      return true
    },

    get available() {
      return recorder.available
    },
    get now() {
      return recorder.now
    },
    get clip() {
      return clip
    },
    get sample() {
      return clip && frame
    },
    ground: height,
    moments: recorder.moments,
    mark: recorder.mark,
    cameras,

    open({ moment, time, last, before = 4, after = 3 } = {}) {
      let from, to, anchor
      if (moment !== undefined) {
        const found = recorder.moments().find((m) => m.id === moment)
        if (!found) return null
        from = found.time - before
        to = found.end + after
        anchor = found.time
      } else if (time !== undefined) {
        from = time - before
        to = time + after
        anchor = time
      } else {
        to = anchor = recorder.now
        from = to - (last ?? 12)
      }
      return start(recorder.capture(from, to, anchor, meta()))
    },
    close() {
      if (!clip) return
      clip = direct = free = null
      // The next thing to run is a physics step, so have the trunks and
      // walls around the live rider back before it.
      if (home) visit(home)
      playing = ended = false
      scene?.restoreGuests?.()
      debris?.close()
      debris = null
      view.camera.fov = lens
      view.camera.updateProjectionMatrix()
      publish()
    },

    play() {
      if (!clip) return
      if (ended) t = range?.from ?? 0
      ended = false
      playing = true
      publish()
    },
    pause() {
      playing = false
      publish()
    },
    toggle() {
      if (playing) replay.pause()
      else replay.play()
    },
    seek,
    // Walk through the frames that were really drawn, one at a time.
    step(frames = 1) {
      if (!clip) return
      playing = false
      const i = clip.indexAt(t)
      const back = frames < 0 && clip.frameTime(i) < t ? 1 : 0
      seek(clip.frameTime(i + Math.trunc(frames) + back))
    },
    speed(value) {
      if (value > 0) speed = clamp(value, 0.1, 2)
      publish()
    },
    loop(on = !loop) {
      loop = !!on
      publish()
    },
    // Play between two marks. Call it with nothing to use the whole clip.
    range(from, to) {
      if (!clip) return
      const a = clamp(Math.min(from, to), 0, clip.duration),
        b = clamp(Math.max(from, to), 0, clip.duration)
      range = b - a >= 0.2 ? { from: a, to: b } : null
      if (range && (t < a || t > b)) t = a
      ended = false
      publish()
    },
    camera(id) {
      if (!cameras.some((c) => c.id === id)) return
      if (id === 'free' && clip) {
        free = freeCamera()
        free.take(shot.eye, shot.aim)
      }
      camera = id
      publish()
    },
    look(dx, dy) {
      free?.look(dx, dy)
    },
    zoom(factor) {
      free?.zoom(factor)
    },

    state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    trace: (name, points) => clip?.trace(name, points) ?? new Float32Array(points ?? 120),
    // Keep a favourite beyond the recorder's memory.
    save: () => clip?.save() ?? null,
    load: (saved) => start(loadClip(saved)),
  }
  replay.engine = replayEngine(replay)
  return replay
}
