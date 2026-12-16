import { guestRecorder } from './replay-guests.js'
import { createClip } from './replay-clip.js'
import { column, stride, stringTable, writeFrame } from './replay-frames.js'
import { distance, wrap } from './routes.js'

const tau = 2 * Math.PI
// The simulation ticks 120 times a second, so there can never be more
// distinct frames than this, whatever the display does.
const rate = 120
const T = column('time'),
  CUT = column('cut')

// Follow the rider's board from the last contact to the landing. Rotation
// is summed frame by frame, because the pose folds a full turn back to zero.
function airWatch(emit) {
  let jump = null,
    last = null,
    crash = null,
    landed = null
  function close(time, p, clean) {
    const { from } = jump
    const flip = Math.round(jump.flip / tau)
    const airtime = time - from.time
    if (airtime >= 0.3 && jump.height >= 0.25) {
      landed = emit('jump', {
        time: from.time,
        end: time,
        airtime,
        height: jump.height,
        distance: distance([from.x, from.z], [p.x, p.z]),
        speed: from.speed,
        spin: Math.round(jump.spin / Math.PI) * 180,
        flip,
        grab: Math.abs(jump.grab) >= 0.15 ? (jump.grab > 0 ? 'Indy' : 'Melon') : null,
        landed: clean,
        trick: null,
        // Filled in by a jump from a kicker.
        ...{ feature: null, size: null, zone: null },
      })
    }
    jump = null
  }
  return {
    // The snowpark measures from its own lip. Show the same numbers as the
    // trick history instead of a second opinion.
    touch({ name, size, zone, distance, peak }, time) {
      if (landed?.end === time) Object.assign(landed, { feature: name, size, zone, distance, height: peak })
    },
    // The game pays for a trick once the board has settled on the snow.
    award(trick, time) {
      if (!landed || time - landed.end > 1.5) return false
      landed.trick = trick
      return true
    },
    push({ time, p, kind, spin, grab, fall, carve, effects }, cut) {
      if (cut) {
        jump = last = landed = null
        crash = null
      }
      const moved = last ? distance([p.x, p.z], [last.x, last.z]) / (time - last.time) : 0
      const speed = effects?.speed ?? moved
      const here = { time, x: p.x, z: p.z, speed, spin, flip: carve?.flip ?? 0 }
      // A pop off the end is still part of the slide. Preserve its real
      // pose on tape but leave the marker to the settled box result.
      const air = kind === 'board' && !fall && !carve?.boxExit ? (carve?.clearance ?? 0) : 0
      if (air > 0) jump ??= { from: last ?? here, spin: 0, flip: 0, grab: 0, height: 0 }
      if (jump && last) {
        const flip = carve?.flip ?? last.flip
        jump.spin += wrap(spin - last.spin)
        jump.flip += wrap(flip - last.flip)
        jump.grab += (grab || 0) * (time - last.time)
        jump.height = Math.max(jump.height, air)
        if (!air) close(time, p, !fall)
      }
      if (fall && !crash) {
        if (landed && time - landed.end < 0.6) landed.landed = false
        crash = emit('crash', { time, end: time, kind: fall.kind, impact: fall.impact })
      }
      if (crash) crash.end = time
      if (!fall) crash = null
      last = here
    },
  }
}

export function createRecorder({ seconds = 45 } = {}) {
  const capacity = Math.ceil(seconds * rate)
  const data = new Float64Array(capacity * stride)
  const strings = stringTable()
  const guests = guestRecorder()
  // Index of the oldest frame and how many follow it, modulo capacity.
  let head = 0,
    count = 0,
    ids = 0,
    falls = 0,
    lastFall = null
  let moments = [],
    cues = [],
    scenery = [],
    pending = []
  const row = (i) => (head + i) % capacity
  const time = (i) => data[row(i) * stride + T]
  const starts = (i) => data[row(i) * stride + CUT] === 1
  let previous = null

  function emit(type, values) {
    const moment = { ...values, id: ++ids, type }
    moments.push(moment)
    return moment
  }
  let watch = airWatch(emit)

  // A fast travel or a visit indoors moves the rider or the clock further
  // than anyone can ride. Lifts cover more ground when fast forwarding.
  function teleported({ time: now, p, kind }) {
    if (!previous) return true
    const dt = now - previous.time
    const limit = 0.6 + dt * (kind === 'seat' || previous.kind === 'seat' ? 120 : 45)
    return dt > 0.25 || distance([p.x, p.z], [previous.x, previous.z]) > limit
  }

  function forget() {
    const oldest = count ? time(0) : Infinity
    const stale = (item) => (item.end ?? item.time) < oldest
    while (cues.length && stale(cues[0])) cues.shift()
    if (moments.some(stale)) moments = moments.filter((m) => !stale(m))
    // Keep the last note before the oldest frame, it still applies there.
    while (scenery.length > 1 && scenery[1].time < oldest) scenery.shift()
  }

  function clear() {
    head = count = 0
    guests.clear()
    moments = []
    cues = []
    scenery = []
    pending = []
    previous = lastFall = null
    watch = airWatch(emit)
  }

  // First frame at or after a moment.
  function search(when) {
    let lo = 0,
      hi = count
    while (lo < hi) {
      const k = (lo + hi) >> 1
      if (time(k) < when) lo = k + 1
      else hi = k
    }
    return lo
  }

  return {
    clear,
    get available() {
      if (count < 2) return 0
      let i = count - 1
      while (i > 0 && !starts(i)) i--
      return time(count - 1) - time(i)
    },
    get frames() {
      return count
    },
    get now() {
      return count ? time(count - 1) : 0
    },
    moments: () => moments.map((m) => ({ ...m })),

    // `surroundings` hands over the live lists of trunks and walls. Their
    // entries are replaced rather than edited as the rider moves, so it is
    // enough to note the references every few metres.
    frame(input, surroundings) {
      if (previous && input.time < previous.time) clear()
      // A fast display draws one simulation tick twice. Keep the later one.
      const again = previous && input.time === previous.time
      const cut = again ? previous.cut : teleported(input)
      // A burst can outlast its impact, but cannot follow a fast travel.
      if (cut && previous && !again) {
        for (const cue of cues) if (cue.end > previous.time) cue.end = previous.time
      }
      if (input.fall && input.fall !== lastFall) falls++
      lastFall = input.fall ?? null
      if (!again) {
        // At 30 or 60 Hz the frame capacity alone would retain several
        // minutes of guest samples. Expire by simulation time as well.
        while (count && (count === capacity || time(0) < input.time - seconds - 1e-8)) {
          head = (head + 1) % capacity
          count--
        }
        count++
      }
      const fall = input.fall && { ...input.fall, id: falls }
      writeFrame(data, row(count - 1), { ...input, fall, cut }, strings)
      previous = { time: input.time, x: input.p.x, z: input.p.z, kind: input.kind, cut }
      if (!again) {
        guests.record(
          input.visitors,
          input.time,
          cut,
          pending.some((p) => p.type === 'burst'),
          time(0),
        )
        watch.push(input, cut)
        const note = scenery.at(-1)
        if (surroundings && (cut || !note || distance(note.p, [input.p.x, input.p.z]) > 12))
          scenery.push({ time: input.time, p: [input.p.x, input.p.z], ...surroundings(input.p) })
        forget()
      }
      for (const { type, data, cue, lifetime } of pending) {
        if (cue) cues.push({ type, time: input.time, end: input.time + lifetime, data })
        else if (type === 'landing') watch.touch(data, input.time)
        else if (type !== 'trick' || !watch.award(data, input.time))
          emit(type, { ...data, time: input.time, end: input.time })
      }
      pending.length = 0
    },

    // 'trick' and 'landing' describe the jump that has just ended. Any other
    // type becomes a moment of its own.
    // Marks are stamped with the frame that shows them. The simulation runs
    // just before the draw, so that is always the next one.
    mark(type, data = {}) {
      pending.push({ type, data })
    },
    cue(type, data, lifetime = 0) {
      pending.push({ type, data, lifetime, cue: true })
    },

    // Copy a stretch of footage around `anchor`, never across a teleport.
    capture(from, to, anchor = to, meta = {}) {
      if (count < 2) return null
      let a = Math.min(count - 1, search(anchor))
      let b = a
      while (a > 0 && !starts(a) && time(a) > from) a--
      while (b < count - 1 && !starts(b + 1) && time(b) < to) b++
      const start = time(a),
        end = time(b)
      if (end - start < 0.2) return null
      const frames = new Float64Array((b - a + 1) * stride)
      for (let i = a; i <= b; i++)
        frames.set(data.subarray(row(i) * stride, (row(i) + 1) * stride), (i - a) * stride)
      frames[CUT] = 1
      const inside = (m) => m.time <= end && (m.end ?? m.time) >= start
      const trees = new Map(),
        markers = new Map(),
        boxes = new Set()
      const first = scenery.findLastIndex((note) => note.time <= start)
      for (const note of scenery.slice(Math.max(0, first))) {
        if (note.time > end) break
        for (const tree of note.trees ?? []) trees.set(tree[0] + ' ' + tree[1] + ' ' + tree[2], tree)
        // Thin poles need only a place. The game sends them as solid boxes with five
        // numbers. A flag has exactly four, with half its width and its height.
        for (const post of note.markers ?? [])
          markers.set(post[0] + ' ' + post[1], post.slice(0, post.length === 4 ? 4 : 2))
        for (const box of note.boxes ?? []) boxes.add(box)
      }
      return createClip({
        data: frames,
        strings: [...strings.list],
        moments: moments.filter(inside).map((m) => ({ ...m })),
        cues: cues.filter(inside),
        guests: guests.capture(start, end),
        trees: [...trees.values()],
        boxes: [...boxes],
        markers: [...markers.values()],
        meta,
      })
    },
  }
}
