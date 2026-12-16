import { clamp, mix } from './geometry.js'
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
  return {
    clear() {
      frames.length = 0
    },
    record(visitors, time, cut, impact, oldest) {
      if (!visitors) return
      if (!cut && !impact && time - frames.at(-1)?.time < 0.1 - 1e-8) return
      while (frames.length > 1 && frames[1].time <= oldest) frames.shift()
      const guests = []
      const poses = new Float32Array(visitors.length * width)
      const falls = new Map()
      for (const { g, q } of visitors) {
        if (!identities.has(g)) {
          const { kind, outfit, variant, scale, local } = g
          identities.set(g, { kind, outfit, variant, scale, local })
        }
        const i = guests.length
        guests.push(identities.get(g))
        poses.set(
          [
            q.x,
            q.z,
            q.yaw,
            q.speed,
            q.turn,
            g.local ? g.step : q.step,
            g.pace ?? 0,
            q.carry ?? 1,
            +!!q.walk,
            +!!g.full,
          ],
          i * width,
        )
        if (g.fall) falls.set(i, { ...g.fall, motion: g.fall.motion && { ...g.fall.motion } })
      }
      frames.push({ time, guests, poses, falls })
    },
    capture(start, end) {
      const first = Math.max(
        0,
        frames.findLastIndex((f) => f.time <= start),
      )
      return frames.slice(first, frames.findLastIndex((f) => f.time <= end) + 1)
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
