import { clamp, mix } from './math.js'
import { skierMotion } from './guest-fall.js'
import { wrap } from './routes.js'

// The live crowd advances lessons, starts new journeys and assigns collision
// bodies. Scrubbing must never wind those systems back. Sample the visible
// guests at 10 Hz, plus the precise impact frame. Share a small immutable
// identity between samples and keep the moving parts in a flat buffer.
const width = 10
export function guestRecorder() {
  const identities = new WeakMap()
  const frames = []
  let head = 0
  return {
    clear() {
      frames.length = 0
      head = 0
    },
    record(visitors, time, cut, impact, oldest) {
      if (!visitors) return
      const last = frames.length > head ? frames[frames.length - 1] : null
      if (!cut && !impact && last && time - last.time < 0.1 - 1e-8) return
      while (frames.length - head > 1 && frames[head + 1].time <= oldest) head++
      if (head > 32 && head * 2 >= frames.length) {
        frames.splice(0, head)
        head = 0
      }
      const n = visitors.length
      const guests = new Array(n)
      const poses = new Float32Array(n * width)
      const falls = new Map()
      for (let i = 0; i < n; i++) {
        const { g, q } = visitors[i]
        let id = identities.get(g)
        if (!id) {
          id = { kind: g.kind, outfit: g.outfit, variant: g.variant, scale: g.scale, local: g.local }
          identities.set(g, id)
        }
        guests[i] = id
        const off = i * width
        poses[off] = q.x
        poses[off + 1] = q.z
        poses[off + 2] = q.yaw
        poses[off + 3] = q.speed
        poses[off + 4] = q.turn
        poses[off + 5] = g.local ? g.step : q.step
        poses[off + 6] = g.pace ?? 0
        poses[off + 7] = q.carry ?? 1
        poses[off + 8] = q.walk ? 1 : 0
        poses[off + 9] = g.full ? 1 : 0
        if (g.fall) falls.set(i, { ...g.fall, motion: g.fall.motion && { ...g.fall.motion } })
      }
      frames.push({ time, guests, poses, falls })
    },
    capture(start, end) {
      let first = head
      for (let i = frames.length - 1; i >= head; i--) {
        if (frames[i].time <= start) {
          first = i
          break
        }
      }
      let last = head - 1
      for (let i = frames.length - 1; i >= head; i--) {
        if (frames[i].time <= end) {
          last = i
          break
        }
      }
      return last < first ? [] : frames.slice(first, last + 1)
    },
  }
}

// Older clips can start a skier's fall before the first articulated pose.
// Look up the same impact by identity, even when the crowd changes order.
function recordedMotion(frames, index, id, fall) {
  for (let k = index + 1; k < frames.length; k++) {
    const frame = frames[k]
    const next = frame.falls.get(frame.guests.indexOf(id))
    if (!next || next.at !== fall.at) break
    if (next.motion) return next.motion
  }
  return skierMotion(fall, true)
}

export function sampleGuests(frames, time, p) {
  const index = frames.findLastIndex((f) => f.time <= time)
  const a = frames[index]
  if (!a) return []
  const b = frames[index + 1]
  const next = b && new Map(b.guests.map((id, i) => [id, i]))
  const u = b ? clamp((time - a.time) / (b.time - a.time)) : 0
  return a.guests.map((id, i) => {
    const j = next?.get(id)
    const k = i * width
    const l = j * width
    const here = a.poses
    const there = b?.poses
    // A recycled course slot can reappear at the top of a lift.
    const continuous = j != null && Math.hypot(here[k] - there[l], here[k + 1] - there[l + 1]) < 6
    const at = (n) => (continuous ? mix(here[k + n], there[l + n], u) : here[k + n])
    const yaw = here[k + 2] + (continuous ? wrap(there[l + 2] - here[k + 2]) * u : 0)
    const q = {
      x: at(0),
      z: at(1),
      yaw,
      speed: at(3),
      turn: at(4),
      step: at(5),
      carry: at(7),
      walk: !!here[k + 8],
    }
    const g = { ...id, step: q.step, pace: at(6), full: !!here[k + 9] }
    const fall = a.falls.get(i)
    if (fall) {
      g.fall = { ...fall }
      const later = b?.falls.get(j)
      if (later && later.at === fall.at) {
        g.fall.age = mix(fall.age, later.age, u)
        g.fall.tilt = mix(fall.tilt, later.tilt, u)
      }
      if (g.kind === 'ski' && !q.walk && !fall.upright) {
        const motion = fall.motion ?? recordedMotion(frames, index, id, fall)
        g.fall.motion = { ...motion }
      }
    }
    const d = Math.hypot(q.x - p[0], q.z - p[1])
    return { g, q, d, priority: d * (g.full ? 0.77 : 1) }
  })
}
