import { grabLabel } from './rider-stats.js'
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
  const lastA = { time: 0, x: 0, z: 0, speed: 0, spin: 0, flip: 0 }
  const lastB = { time: 0, x: 0, z: 0, speed: 0, spin: 0, flip: 0 }
  let flipSlot = false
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
        distance: Math.hypot(from.x - p.x, from.z - p.z),
        speed: from.speed,
        spin: Math.round(jump.spin / Math.PI) * 180,
        flip,
        grab: Math.abs(jump.grab) >= 0.15 ? grabLabel(Math.sign(jump.grab), jump.skis) : null,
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
      const moved = last ? Math.hypot(p.x - last.x, p.z - last.z) / (time - last.time) : 0
      const speed = effects?.speed ?? moved
      const here = (flipSlot = !flipSlot) ? lastA : lastB
      here.time = time
      here.x = p.x
      here.z = p.z
      here.speed = speed
      here.spin = spin
      here.flip = carve?.flip ?? 0
      // A pop off the end is still part of the slide. Preserve its real
      // pose on tape but leave the marker to the settled box result.
      const air = kind === 'board' && !fall && !carve?.boxExit ? (carve?.clearance ?? 0) : 0
      if (air > 0 && !jump) {
        const src = last ?? here
        jump = {
          from: { time: src.time, x: src.x, z: src.z, speed: src.speed },
          spin: 0,
          flip: 0,
          grab: 0,
          skis: effects?.mode === 'ski',
          height: 0,
        }
      }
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
    cueHead = 0,
    scenery = [],
    sceneryHead = 0,
    pending = []
  const row = (i) => (head + i) % capacity
  const time = (i) => data[row(i) * stride + T]
  const starts = (i) => data[row(i) * stride + CUT] === 1
  const prevRec = { time: 0, x: 0, z: 0, kind: '', cut: false }
  const frameScratch = {}
  const fallScratch = {}
  let hasPrev = false

  function emit(type, values) {
    const moment = { ...values, id: ++ids, type }
    moments.push(moment)
    return moment
  }
  let watch = airWatch(emit)

  // A fast travel or a visit indoors moves the rider or the clock further
  // than anyone can ride. Lifts cover more ground when fast forwarding.
  function teleported({ time: now, p, kind }) {
    if (!hasPrev) return true
    const dt = now - prevRec.time
    const limit = 0.6 + dt * (kind === 'seat' || prevRec.kind === 'seat' ? 120 : 45)
    return dt > 0.25 || Math.hypot(p.x - prevRec.x, p.z - prevRec.z) > limit
  }

  function forget() {
    const oldest = count ? time(0) : Infinity
    while (cues.length > cueHead && (cues[cueHead].end ?? cues[cueHead].time) < oldest) cueHead++
    if (cueHead > 32 && cueHead * 2 >= cues.length) {
      cues.splice(0, cueHead)
      cueHead = 0
    }
    if (moments.length) {
      let hasStale = false
      for (let i = 0; i < moments.length; i++) {
        const m = moments[i]
        if ((m.end ?? m.time) < oldest) {
          hasStale = true
          break
        }
      }
      if (hasStale) {
        let w = 0
        for (let i = 0; i < moments.length; i++) {
          const m = moments[i]
          if ((m.end ?? m.time) >= oldest) moments[w++] = m
        }
        moments.length = w
      }
    }
    // Keep the last note before the oldest frame, it still applies there.
    while (scenery.length - sceneryHead > 1 && scenery[sceneryHead + 1].time < oldest) sceneryHead++
    if (sceneryHead > 32 && sceneryHead * 2 >= scenery.length) {
      scenery.splice(0, sceneryHead)
      sceneryHead = 0
    }
  }

  function clear() {
    head = count = 0
    guests.clear()
    moments.length = 0
    cues.length = 0
    cueHead = 0
    scenery.length = 0
    sceneryHead = 0
    pending.length = 0
    hasPrev = false
    lastFall = null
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
      if (hasPrev && input.time < prevRec.time) clear()
      // A fast display draws one simulation tick twice. Keep the later one.
      const again = hasPrev && input.time === prevRec.time
      const cut = again ? prevRec.cut : teleported(input)
      // A burst can outlast its impact, but cannot follow a fast travel.
      if (cut && hasPrev && !again) {
        for (let i = cueHead; i < cues.length; i++) {
          const cue = cues[i]
          if (cue.end > prevRec.time) cue.end = prevRec.time
        }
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
      let fall = null
      if (input.fall) {
        for (const k in fallScratch) delete fallScratch[k]
        Object.assign(fallScratch, input.fall)
        fallScratch.id = falls
        fall = fallScratch
      }
      for (const k in frameScratch) delete frameScratch[k]
      Object.assign(frameScratch, input)
      frameScratch.fall = fall
      frameScratch.cut = cut
      writeFrame(data, row(count - 1), frameScratch, strings)
      hasPrev = true
      prevRec.time = input.time
      prevRec.x = input.p.x
      prevRec.z = input.p.z
      prevRec.kind = input.kind
      prevRec.cut = cut
      if (!again) {
        let hasBurst = false
        for (let i = 0; i < pending.length; i++) {
          if (pending[i].type === 'burst') {
            hasBurst = true
            break
          }
        }
        guests.record(input.visitors, input.time, cut, hasBurst, time(0))
        watch.push(input, cut)
        const note = scenery.length > sceneryHead ? scenery[scenery.length - 1] : null
        if (surroundings && (cut || !note || Math.hypot(note.p[0] - input.p.x, note.p[1] - input.p.z) > 12))
          scenery.push({ time: input.time, p: [input.p.x, input.p.z], ...surroundings(input.p) })
        forget()
      }
      if (pending.length) {
        for (let i = 0; i < pending.length; i++) {
          const { type, data: payload, cue, lifetime } = pending[i]
          if (cue) cues.push({ type, time: input.time, end: input.time + lifetime, data: payload })
          else if (type === 'landing') watch.touch(payload, input.time)
          else if (type !== 'trick' || !watch.award(payload, input.time))
            emit(type, { ...payload, time: input.time, end: input.time })
        }
        pending.length = 0
      }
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
      let first = sceneryHead
      for (let i = scenery.length - 1; i >= sceneryHead; i--) {
        if (scenery[i].time <= start) {
          first = i
          break
        }
      }
      for (let i = first; i < scenery.length; i++) {
        const note = scenery[i]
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
        cues: cues.slice(cueHead).filter(inside),
        guests: guests.capture(start, end),
        trees: [...trees.values()],
        boxes: [...boxes],
        markers: [...markers.values()],
        meta,
      })
    },
  }
}
