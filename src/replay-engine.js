import { fallLine } from './motion.js'
import { cameras } from './replay-cameras.js'

const hints = {
  auto: 'Cuts between cameras and slows down the jumps',
  ridden: 'The view you had while riding',
  chase: 'Behind the board, looking down the line',
  front: 'Ahead of the rider, looking back',
  side: 'Gliding alongside, low to the snow',
  planted: 'A tripod beside the piste',
  orbit: 'A slow turn around the rider',
  drone: 'High above and behind',
  free: 'Look around for yourself',
}
const turns = ['', '', 'Double ', 'Triple ']

// Name a jump the way the game announces it.
export function describe(moment) {
  if (moment.type === 'crash') return 'Wipeout'
  if (moment.type !== 'jump') return moment.name ?? moment.type
  const flips = Math.abs(moment.flip)
  const flip = flips && (turns[flips] ?? flips + '× ') + (moment.flip > 0 ? 'Frontflip' : 'Backflip')
  const spin = moment.spin && Math.abs(moment.spin) + '°'
  const trick = [flip, moment.grab, spin].filter(Boolean).join(' · ')
  return [moment.feature, trick || 'Air ' + moment.airtime.toFixed(1) + ' s'].filter(Boolean).join(' · ')
}

// The replay as a timeline in game time, which is the clock that the trick
// history uses. Entering opens all the footage there is. This is the shape
// that createReplayAdapter() in the replay interface attaches to.
export function replayEngine(replay) {
  const from = () => replay.clip?.from ?? replay.now - replay.available
  const to = () => from() + (replay.clip?.duration ?? replay.available)
  // The history already lists paid tricks and falls. Add the plain airs.
  const markers = () =>
    (replay.clip?.moments ?? replay.moments())
      .filter((m) => m.type === 'jump' && m.landed && !m.trick)
      .map((m) => ({ id: 'air-' + m.id, time: m.time, kind: 'highlight', label: describe(m) }))

  function telemetry() {
    const now = replay.sample
    if (!now) return null
    const run = now.effects
    const p = [now.p.x, now.p.z]
    return {
      time: now.time,
      route: now.route ?? replay.clip.meta.route,
      area: now.area ?? replay.clip.meta.area,
      p,
      height: now.p.y,
      mode: run?.mode ?? now.kind,
      speed: run?.speed ?? 0,
      air: run?.air ?? 0,
      hour: run?.hour,
      pitch: Math.round((Math.atan(fallLine(replay.ground, p).grade) * 180) / Math.PI),
      surface: run?.surface?.kind ?? 'groomed',
      switch: Math.cos(now.spin) < 0,
      wipeout: !!now.fall,
    }
  }

  return {
    name: 'Cinematic replay',
    // Everything else: single moments, free look, graphs, saving.
    source: replay,
    getCameras: () => cameras.map((c) => ({ ...c, hint: hints[c.id] })),
    getMarkers: markers,
    getState() {
      const state = replay.state()
      const start = from()
      return {
        active: state.open,
        playing: state.playing,
        canReplay: state.open || replay.available > 0.2,
        startTime: start,
        endTime: to(),
        currentTime: state.open ? start + state.time : to(),
        speed: state.speed,
        camera: state.camera,
        loop: state.loop,
        loopStart: state.range ? start + state.range.from : null,
        loopEnd: state.range ? start + state.range.to : null,
        telemetry: telemetry(),
      }
    },
    // Start a little before a chosen trick, or eight seconds from the end.
    enter({ time, autoplay = true } = {}) {
      const state = replay.active ? replay.state() : replay.open({ last: Infinity })
      if (!state) return false
      replay.seek(Number.isFinite(time) ? time - from() : state.duration - 8)
      if (!autoplay) replay.pause()
      return true
    },
    exit: replay.close,
    play: replay.play,
    pause: replay.pause,
    togglePlay: replay.toggle,
    seek: (time) => replay.seek(time - from()),
    stepFrame: replay.step,
    setSpeed: replay.speed,
    setCamera: replay.camera,
    setLoop: replay.loop,
    setLoopRange: (a, b) => (a == null || b == null ? replay.range() : replay.range(a - from(), b - from())),
    subscribe: replay.subscribe,
    // The frame loop holds the simulation itself while a replay is up.
    blocksSimulation: () => false,
  }
}
