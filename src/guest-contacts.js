import { clamp, mix } from './geometry.js'
import { advance } from './slope-traffic.js'

function smooth(x) {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}

function contact(guest) {
  const body = {
    hit(vx = 0, vz = 0, glance = 0) {
      if (guest.fall && !guest.fall.upright) return false
      const { kind, x, z, yaw } = body
      const dx = vx - body.vx,
        dz = vz - body.vz
      const cross = dx * Math.cos(yaw) - dz * Math.sin(yaw)
      const side = Math.abs(cross) > 0.2 ? -Math.sign(cross) : guest.outfit % 2 ? 1 : -1
      // Most of the slide follows the existing clear path. Only move
      // sideways within its available clearance beside trees and fences.
      const impulse = Math.min(0.052, 0.55 / Math.max(0.001, Math.hypot(dx, dz)))
      guest.fall = {
        at: body.time,
        speedFraction: guest.fall?.pace ?? 1,
        side,
        kind,
        glance,
        x,
        z,
        yaw,
        dx: dx * impulse,
        dz: dz * impulse,
        phase: guest.phase,
        step: guest.step,
        carry: body.carry,
        glide: clamp(0.24 + 0.044 * Math.hypot(body.vx, body.vz), 0.25, 0.87),
        rise: kind === 'ski' ? 2.02 : 1.67,
        duration: kind === 'walk' ? 1 : 1.22,
        restart: kind === 'walk' ? 0.51 : 1.81,
        delay: 0,
      }
      body.down = true
      return true
    },
  }
  return body
}

// Use one stable body per guest. Render slots can be reassigned at any
// time, including when another skier wears exactly the same outfit.
export function publishBody(guest, q, t, previous) {
  const body = (guest.body ??= contact(guest))
  const kind = guest.kind === 'walk' || q.walk ? 'walk' : guest.kind
  const dt = body.time === previous ? t - previous : 0
  const continuous = dt > 0 && dt <= 0.25 && Math.hypot(q.x - body.x, q.z - body.z) < dt * 30 + 0.001
  body.dt = continuous ? dt : 0
  body.prevX = continuous ? body.x : q.x
  body.prevZ = continuous ? body.z : q.z
  body.vx = continuous ? (q.x - body.x) / dt : q.speed * Math.sin(q.yaw)
  body.vz = continuous ? (q.z - body.z) / dt : q.speed * Math.cos(q.yaw)
  body.x = q.x
  body.z = q.z
  body.yaw = q.yaw
  body.kind = kind
  body.outfit = guest.outfit
  body.variant = guest.variant
  body.scale = guest.scale ?? 1
  body.time = t
  body.carry = q.carry
  const scale = guest.scale ?? 1
  const tilt = guest.fall?.tilt ?? 0
  body.height = scale * mix(kind === 'walk' ? 1.81 : 1.58, 0.77, tilt)
  body.radius = scale * mix(kind === 'walk' ? 0.35 : kind === 'ski' ? 0.43 : 0.46, 0.77, tilt)
  body.down = !!guest.fall && !guest.fall.upright
  return body
}

// Integrate a decelerating slide, a complete stop, then a gradual return
// to speed. Shift this journey's start by the lost time, so a guest cannot
// jump to where they would have been without the collision.
export function delayJourney(guest, now, journey = guest) {
  const f = guest.fall
  if (!f) return
  const { glide, rise, duration, restart } = f
  const stand = rise + duration
  const age = (f.age = clamp(now - f.at, 0, stand + restart))
  const stop = clamp(age / glide)
  const resume = clamp((age - stand) / restart)
  const travel = f.speedFraction * glide * (stop - stop ** 2 + stop ** 3 / 3) + (restart * resume ** 2) / 2
  const delay = age - travel
  if (!guest.local) journey.started += delay - f.delay
  f.delay = delay
  f.pace = f.speedFraction * (1 - stop) ** 2 + resume
  f.tilt = smooth(age / 0.49) * (1 - smooth((age - rise) / duration))
  f.upright = age >= stand
  if (age >= stand + restart) guest.fall = null
}

// A lesson normally shares a single clock. Only split the timetable
// after a crash, preserving each pupil's current distance and stopping slot.
export function advanceCourse(entry, now, level, observed, emit) {
  const { squad } = entry
  if (squad.length === 1) {
    if (squad[0].fall) delayJourney(squad[0], now, entry)
  } else if (entry.individual || squad.some((guest) => guest.fall)) {
    entry.individual ??= squad.map((guest, i) => ({
      ...entry,
      started: entry.started - squad.at(-1).delay + guest.delay,
      slot: entry.slot - i,
      goals: [entry.goals[i]],
      squad: [guest],
    }))
    for (const part of entry.individual) advanceCourse(part, now, level, observed, emit)
    return
  }
  advance(entry, now, level, observed, emit)
}

export function applyImpact(guest, q, now) {
  if (guest.local) delayJourney(guest, now)
  const f = guest.fall
  if (!f) return
  if (guest.local && !f.upright) {
    // Residents have their own walking loop. Pause both their position
    // and phase while they are down so the loop can resume naturally.
    guest.phase = f.phase - 0.26 * f.age
    guest.p = [f.x, f.z]
    guest.step = f.step
    guest.yaw = f.yaw
    q.x = f.x
    q.z = f.z
    q.yaw = f.yaw
    q.speed = 0
  }
  if (!f.upright) {
    const push = (1 - (1 - clamp(f.age / 0.49)) ** 2) * (1 - smooth((f.age - f.rise) / f.duration))
    q.x += push * f.dx
    q.z += push * f.dz
    q.walk = f.kind === 'walk'
    q.carry = f.carry
  }
  q.speed *= f.pace
  q.turn *= f.pace * f.pace
}
