import { clamp, mix } from './geometry.js'
import { wrap } from './routes.js'

export const tick = 1 / 120
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt)
const g = 9.81

// World-space downhill gradient. A footprint at least the length of the board
// filters out changes of normal at the edges of the elevation grid.
export function fallLine(H, [x, z], d = 1.45) {
  const dx = (H(x - d, z) - H(x + d, z)) / (2 * d)
  const dz = (H(x, z - d) - H(x, z + d)) / (2 * d)
  return { dx, dz, grade: Math.hypot(dx, dz), yaw: Math.atan2(dx, dz) }
}

export function motion(yaw, speed = 0) {
  return {
    vx: Math.sin(yaw) * speed,
    vz: Math.cos(yaw) * speed,
    yaw,
    speed,
    edge: 0,
    slip: 0,
    skid: 1,
    compression: 0,
    lift: 0,
    coastingAir: false,
    vertical: 0,
  }
}

// Face the direction of the input independently of the orbit camera. Use a
// normalized stick so that diagonals and cardinal directions cover equal ground.
export function walkStep(m, dt, heading, left, forward, hurry, slope) {
  const length = Math.hypot(left, forward)
  const target = heading + Math.atan2(left, forward)
  const sin = Math.sin(target),
    cos = Math.cos(target)
  const uphill = -(slope.dx * sin + slope.dz * cos)
  const pace = ((hurry ? 4.95 : 2.64) * Math.min(1, length)) / (1 + Math.max(0, uphill) * 1.8)
  const response = ease(length ? 13 : 21, dt)
  m.vx = mix(m.vx, sin * pace, response)
  m.vz = mix(m.vz, cos * pace, response)
  if (length) m.yaw += wrap(target - m.yaw) * ease(16, dt)
  m.speed = Math.hypot(m.vx, m.vz)
  if (m.speed < 0.01) m.vx = m.vz = m.speed = 0
}

// The velocity is horizontal, in metres/second. Gravity is projected onto
// the terrain tangent plane. An edge resists lateral washout, but a flat
// board slides down the fall line even if the rider faces across the hill.
// No route or nearest-point information participates in this integration.
export function rideStep(m, dt, slope, steer, tuck, brake, powder) {
  const { dx, dz, grade } = slope
  const { speed, yaw } = m
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const gravity = g / (1 + grade * grade)
  const along = gravity * (sin * dx + cos * dz)
  const across = gravity * (cos * dx - sin * dz)
  const grip = clamp(speed / 3.8)
  m.edge = mix(m.edge, steer, ease(steer ? 8.4 : 11.2, dt))
  if (!brake && Math.abs(m.edge) > 0.12) m.skid = Math.sign(m.edge)
  const braking = brake ? m.skid * 1.13 : 0
  const pressure = Math.abs(m.edge)
  m.slip = mix(m.slip, braking || m.edge * 0.19 * grip, ease(8.2, dt))
  // Lean produces a turn with a speed-dependent radius and limited lateral
  // acceleration. Momentum persists through an edge change.
  const angular = Math.min(1.68, (powder ? 9.2 : 11.8) / Math.max(1, speed))
  const turn = m.edge * angular * (brake ? 0.66 : 1)
  const course = yaw + turn * dt
  const lateral = across * dt * (1 - grip * (0.73 + pressure * 0.24))
  // W is a skate at walking speed, then a tuck reducing aerodynamic drag.
  const skate = tuck && !brake ? 3.5 * clamp(1 - speed / 5.2) : 0
  const forward = speed + (along + skate) * dt
  const friction =
    (powder ? 0.39 : 0.145) +
    (tuck ? 0.0039 : 0.0066) * speed ** 2 +
    (powder ? 0.047 : 0) * speed +
    pressure ** 2 * grip * 1.25 +
    (brake ? 9.8 + 2.4 * Math.abs(m.slip) : 0)
  const v = Math.hypot(forward, lateral)
  m.speed = clamp(v - friction * dt, 0, 36)
  if (m.speed > 0) m.yaw = course + Math.atan2(lateral, forward)
  else if (!brake) m.yaw = course
  m.vx = Math.sin(m.yaw) * m.speed
  m.vz = Math.cos(m.yaw) * m.speed
}

export function launch(m, slope, charge) {
  m.coastingAir = false
  m.lift = 0.015
  m.vertical = 3.7 + clamp(charge / 0.75) * 2.65 - slope.dx * m.vx - slope.dz * m.vz
}

// At a convex break in the slope, carry the velocity from the snow under
// the back half of the board. Let the knees take small changes in grade.
// A longer probe alone would lift the board before reaching the crest.
export function crest(m, H, [x, z], height, dt) {
  if (m.speed < 8) return
  const sample = (t) => H(x + m.vx * t, z + m.vz * t)
  const back = 0.68 / m.speed
  const vertical = (height - sample(-back)) / back
  const clearance = (t) => height + (vertical - 0.5 * g * t) * t - sample(t)
  if (clearance(dt) <= 0.004 || clearance(0.16) < 0.14) return
  m.lift = 0.001
  m.vertical = vertical
  m.coastingAir = true
}

// Integrate in world space. A landing on falling terrain happens later
// than a landing on rising terrain, even at the same takeoff speed.
export function fly(m, dt, oldHeight, newHeight) {
  m.lift += oldHeight - newHeight + dt * (m.vertical - g * dt * 0.5)
  m.vertical -= g * dt
  if (m.lift > 0) return false
  m.lift = m.vertical = 0
  return true
}

// Remove only the component pointing into the contact. Repeated face
// contacts must never compound a slowdown along the tangent.
export function deflect(m, x, z) {
  const length = Math.hypot(x, z)
  if (length < 0.000001) return 0
  const nx = x / length,
    nz = z / length
  const impact = Math.max(0, -m.vx * nx - m.vz * nz)
  m.vx += nx * impact
  m.vz += nz * impact
  m.speed = Math.hypot(m.vx, m.vz)
  if (m.speed > 0.12) m.yaw += wrap(Math.atan2(m.vx, m.vz) - m.yaw)
  return impact
}
