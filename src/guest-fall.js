import { clamp, V } from './geometry.js'

const down = V(0, -1, 0)
function ease(t, a, b) {
  const u = clamp((t - a) / (b - a))
  return u * u * (3 - 2 * u)
}

function align(segment, start, end) {
  const axis = end.clone().sub(start)
  segment.position.copy(start)
  segment.scale.y = axis.length()
  segment.quaternion.setFromUnitVectors(down, axis.normalize())
}

// Keep both halves of the sleeve or trouser joined as the hand braces
// and the knees fold. The original pose supplies the bend at either end.
export function fold(upper, lower, anchor, end, pole, a, b, weight = 1) {
  const axis = end.clone().sub(anchor)
  const span = Math.max(0.001, axis.length())
  axis.multiplyScalar(1 / span)
  pole.addScaledVector(axis, -axis.dot(pole)).normalize()
  const along = (a * a - b * b + span * span) / (2 * span)
  const joint = anchor
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0.0001, a * a - along * along)))
  const mid = lower.position.clone().lerp(joint, weight)
  align(upper, anchor, mid)
  align(lower, mid, end)
}

// Call after the regular pose. A brief reach precedes impact, followed
// by a curled rest and a push off the snow. Root rotation belongs to the
// caller so the rider and nearby guests can share the same joint motion.
export function braceFall(actor, kind, age, side = 1, rise = 1.7, duration = 1.15) {
  const { limbs, torso, hips, helmet } = actor
  const up = ease(age, rise, rise + duration)
  const weight = ease(age, 0, 0.265) * (1 - up)
  if (!weight || !limbs) return
  const board = kind === 'board'
  const push = Math.sin(up * Math.PI)
  const reach = Math.sin(Math.PI * clamp(age / 0.62))
  const bend = weight * (0.12 + 0.08 * reach) + 0.11 * push
  const shift = V(0, -bend, -0.45 * bend)
  torso.position.add(shift)
  hips.position.add(shift)
  torso.rotateX(0.14 * weight + 0.33 * push)
  helmet.parent.rotateX(0.23 * weight - 0.21 * push)
  for (const { s, shoe, hand, thigh, calf, upper, fore } of limbs) {
    const planted = board ? s < 0 : s * side < 0
    if (!board) {
      shoe.position.z += s * side * weight * 0.24
      shoe.position.y += weight * (planted ? 0.015 : 0.14)
      shoe.rotateX(weight * (planted ? -0.2 : 0.38))
      shoe.rotateY(weight * s * 0.32)
    }
    const ankle = V(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
    const hip = thigh.position.clone().add(shift)
    const knee = V(Math.sin(shoe.rotation.y), 0, Math.cos(shoe.rotation.y))
    fold(thigh, calf, hip, ankle, knee, 0.434, 0.422, weight)

    const anchor = V(s * 0.183, 0.409, 0)
      .applyQuaternion(torso.quaternion)
      .add(torso.position)
    anchor.lerp(upper.position, 1 - weight)
    const spread = (planted ? 0.063 : 0.15) + 0.21 * reach
    const target = V(s * spread, planted ? -0.23 - 0.22 * push : -0.12 + 0.16 * reach, 0.34 + 0.065 * reach)
    if (board && side > 0) target.z = planted ? -0.35 : 0.18
    target.clampLength(0, 0.6).add(anchor)
    if (board) target.z = clamp(target.z, -0.207, 0.21)
    hand.position.lerp(target, weight)
    hand.rotateZ(-s * (weight * 0.42 + push * 0.39))
    const elbow = board ? V(s * 0.64, -0.49, side * 0.35) : V(-s * 0.14, -0.44, -1)
    fold(upper, fore, anchor, hand.position, elbow, 0.321, 0.283, weight)
  }
}

export function recoverGuest(actor, kind, fall, pitch, roll) {
  // A pool slot may change hands on the very next frame. Always set the
  // blade visibility from this guest, including after offscreen recovery.
  if (kind === 'ski') {
    for (const { shoe } of actor.limbs)
      for (const blade of shoe.children) blade.visible = !fall || fall.upright
  }
  if (!fall || fall.upright) return
  const { age, side, rise, duration, tilt } = fall
  const root = actor.root
  braceFall(actor, kind, age, side, rise, duration)
  if (kind === 'walk') root.rotation.set(pitch * tilt, root.rotation.y, roll * tilt, 'YXZ')
  const angle = side * tilt * (1.52 + 0.065 * Math.sin(11 * age) * Math.exp(-2 * age))
  // Rotate around the pelvis, keeping the centre of the visible body
  // above the moving contact point even on a banked piste.
  const height = actor.frame.scale.y * root.scale.y
  root.translateX(height * (kind === 'walk' ? 0.82 : 0.72) * Math.sin(angle))
  const bounce = age < rise ? 0.044 : 0
  root.translateY(height * (0.23 * tilt + bounce * Math.sin(Math.PI * tilt)))
  root.rotateZ(angle)
}
