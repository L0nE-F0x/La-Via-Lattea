import { Euler, Quaternion } from 'three/webgpu'
import { V, mix } from './geometry.js'
import { smooth } from './lift-system.js'

// All the hard points are in the passenger's frame. Linkage, mittens and
// pelvis read the same sample, including on the first frame after a skip.
const up = V(0, 1, 0)
const palm = (s) => V(-s * 0.046, -0.112, 0.012)
export const towEye = V(0, 1.073, 0.684)
export const towSleeve = [V(0, 0.191, 0.374), V(0, 0.573, 0.55)]

export function towTiming(r, t) {
  if (!r?.l.surface || r.l.carpet || t < -0.88 || t >= r.l.ops.trip) return null
  return {
    towTime: t,
    towExit: t - r.l.ops.trip,
    towType: r.type,
    towGauge: r.l.gauge,
    towSpeed: r.l.ops.slow,
  }
}

export function towPose(r, t, board = false, pitch = 0, scale) {
  const timing = towTiming(r, t)
  return timing && { r, pitch, scale, timing, ...towPassenger(timing, board) }
}

// Keep only the timing, carrier kind and return arc on the rider tape.
// Recreate the same IK targets for any seek, including a saved ride.
export function towPassenger(skating, board) {
  if (!skating?.towType) return null
  const { towTime: t, towExit: age, towType, towGauge, towSpeed } = skating
  // Catch with the outside hand, open the free leg, then bring the
  // platter through the gap as the rear boot comes onto the stomp pad.
  const reach = smooth(-0.51, 0.16, t) * smooth(-0.16, -0.797, age)
  const turn = smooth(0.04, 0.79, t) * smooth(-0.39, -1.03, age)
  const tuck = smooth(0.41, 1.16, t) * smooth(-0.57, -1.29, age)
  const hold = smooth(0.52, 1.13, t) * smooth(-0.87, -1.46, age)
  const load = smooth(0.72, 1.39, t) * smooth(-0.88, -1.35, age)
  const watch =
    smooth(-0.88, -0.28, t) * smooth(1.72, 0.52, t) + smooth(-1.51, -0.87, age) * smooth(0, -0.45, age)
  const tension = smooth(0, 0.25, t) * smooth(0, -0.36, age)
  const pulse = load * (0.011 * Math.sin(1.87 * t) + 0.006 * Math.sin(3.17 * t))
  const bar = towType !== 'platter'
  // Before time zero the incoming pole is rounding the bullwheel. Reach
  // back along that arc, not forwards to where the pole will be later.
  const incoming = t < 0 ? (-t * towSpeed) / towGauge : 0
  const yaw = mix(-0.37, board ? 1.115 : 0, turn) + incoming
  const origin = V(
    mix(0.496, board ? -0.321 : -0.02, turn),
    mix(0.724, board ? 0.737 : 0.777, tuck) + pulse - 0.087 * Math.sin(tuck * Math.PI),
    mix(0.271, board ? 0.197 : 0.301, tuck),
  )
  if (incoming) {
    origin.applyAxisAngle(up, incoming)
    origin.x += towGauge * (Math.cos(incoming) - 1)
    origin.z -= towGauge * Math.sin(incoming)
  }
  // On a bar the upright passes on the outside of the passenger.
  if (bar) origin.add(V(0.25, 0, -0.087).applyAxisAngle(up, yaw).multiplyScalar(turn))
  const grip = (s, f, amount) => {
    const pos = towSleeve[0].clone().lerp(towSleeve[1], f).applyAxisAngle(up, yaw).add(origin)
    const rotation = new Quaternion().setFromEuler(new Euler(-1.69, yaw - 0.78 * s, 0.18 * s, 'YXZ'))
    const wrist = pos.clone().sub(palm(s).applyQuaternion(rotation))
    return { amount, wrist, rotation }
  }
  return {
    yaw,
    origin,
    load,
    watch,
    tension,
    fit: smooth(0, 0.16, t) * smooth(0, -0.16, age),
    incoming,
    pulse,
    turn,
    right: grip(1, 0.68, reach),
    left: grip(-1, 0.25, hold),
  }
}

// Use a hint below and outside the shoulder for a folded elbow. Start
// the sweep from the wrist so the sleeve doesn't pass across the torso.
export function towGlove(s, tow, anchor, wrist, pole) {
  const grip = s > 0 ? tow.right : tow.left
  if (!grip.amount) return null
  wrist.lerp(grip.wrist, grip.amount)
  wrist.y += 0.068 * Math.sin(Math.PI * grip.amount)
  wrist.sub(anchor).clampLength(0, 0.597).add(anchor)
  pole.lerp(V(s * 0.66, -0.87, -0.22), grip.amount)
  return grip
}
