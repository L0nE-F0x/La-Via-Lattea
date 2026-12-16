import { blend, channels, column, readFrame, stride } from './replay-frames.js'
import { sampleGuests } from './replay-guests.js'
import { clamp } from './geometry.js'

const format = 1
const T = column('time')

// A finished piece of footage. It owns its frames, the moments in it and the
// trees and walls beside it, so a camera can be planned without the live game.
// Every time in and out is in seconds from the first frame.
export function createClip(tape) {
  const {
    data,
    strings,
    moments = [],
    cues = [],
    guests = [],
    trees = [],
    boxes = [],
    markers = [],
    meta = {},
  } = tape
  const count = data.length / stride
  const from = data[T]
  const duration = data[(count - 1) * stride + T] - from
  const time = (i) => data[i * stride + T] - from
  let recent = 0

  // Last frame at or before a moment. Playback asks in order, so start
  // from the previous answer before falling back to a search.
  function indexAt(seconds) {
    const holds = (i) => i >= 0 && i < count - 1 && time(i) <= seconds && time(i + 1) > seconds
    if (holds(recent)) return recent
    if (holds(recent + 1)) return ++recent
    let lo = 0,
      hi = count - 1
    while (lo < hi) {
      const k = (lo + hi + 1) >> 1
      if (time(k) <= seconds) lo = k
      else hi = k - 1
    }
    return (recent = lo)
  }
  function locate(seconds) {
    const t = clamp(seconds, 0, duration)
    const i = indexAt(t)
    if (i === count - 1) return [i, 0]
    return [i, (t - time(i)) / (time(i + 1) - time(i))]
  }
  function value(name, seconds, mode = 'lin') {
    const k = column(name)
    const [i, u] = locate(seconds)
    const a = data[i * stride + k]
    return u ? blend(a, data[(i + 1) * stride + k], u, mode) : a
  }
  const place = (m) => ({
    ...m,
    at: clamp(m.time - from, 0, duration),
    until: clamp((m.end ?? m.time) - from, 0, duration),
  })
  const traces = { speed: 'effects.speed', altitude: 'p.y', air: 'effects.air' }

  return {
    from,
    duration,
    count,
    trees,
    boxes,
    markers,
    meta,
    moments: moments.map(place),
    cues: cues.map(place),
    guestsAt: (t, p) => sampleGuests(guests, from + t, p),
    frameTime: (i) => time(clamp(i, 0, count - 1)),
    indexAt,
    value,
    sample(seconds, out) {
      const [i, u] = locate(seconds)
      return readFrame(data, i, u, strings, out)
    },
    // An even row of points for a graph under the timeline.
    trace(name, points = 120) {
      const key = traces[name]
      if (!key) throw Error('Unknown replay trace ' + name)
      return Float32Array.from({ length: points }, (_, i) => {
        const v = value(key, (duration * i) / Math.max(1, points - 1))
        return v === v ? v : 0
      })
    },
    // Plain data for structured cloning, which is how IndexedDB stores it.
    save: () => ({
      ...{ format, channels: [...channels], data, strings, moments, cues, guests },
      ...{ trees, boxes, markers, meta },
    }),
  }
}

export function loadClip(saved) {
  if (saved?.format !== format || !(saved.data instanceof Float64Array))
    throw Error('Unsupported replay file')
  // A later build may add or move channels. Match them by name and leave
  // the ones this recording never had empty.
  if (saved.channels.length === stride && saved.channels.every((name, i) => name === channels[i]))
    return createClip(saved)
  const width = saved.channels.length
  const count = saved.data.length / width
  if (!Number.isInteger(count)) throw Error('Damaged replay file')
  const data = new Float64Array(count * stride).fill(NaN)
  for (const [k, name] of saved.channels.entries()) {
    const to = channels.indexOf(name)
    if (to >= 0) for (let i = 0; i < count; i++) data[i * stride + to] = saved.data[i * width + k]
  }
  return createClip({ ...saved, data })
}
