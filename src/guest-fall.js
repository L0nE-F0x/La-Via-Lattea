import { clamp, mix, random, V } from './geometry.js'
import { poleLength } from './snowgear.js'
import { shedsMitts } from './crash-playback.js'

const down = V(0, -1, 0)
const liveDraw = random(713211)
const falls = [
  // Slide on the hip, turn onto the forearm, sit back, or spin across
  // the piste. Sweep is a change of heading, roll turns the chest.
  { sweep: 0.22, roll: 0.04, curl: 0.08, split: 0.26, kick: 0.095 },
  { sweep: -0.59, roll: -0.83, curl: 0.19, split: -0.18, kick: 0.21 },
  { sweep: 0.58, roll: 1.06, curl: -0.12, split: 0.14, kick: 0.19 },
  { sweep: 1.51, roll: 0.37, curl: 0.13, split: -0.31, kick: 0.28 },
]
let last = -1
// The hit leaves its relative speed on the fall, up to half a metre of push,
// and its heading. From behind is positive.
function push({ dx = 0, dz = 0, yaw = 0 }) {
  const length = Math.hypot(dx, dz)
  if (!length) return { force: 0.5, along: 0 }
  return { force: clamp(length / 0.55), along: (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / length }
}
export function skierMotion(fall, replay = false) {
  // Draw once per impact. Reusing an actor or skipping frames must
  // never restart a movement or change which leg was thrown loose.
  // Old clips may end before the first posed frame. Such a seek must
  // leave both the live sequence and its last choice untouched.
  const draw = replay ? random(Math.round(fall.at * 1000) ^ 713211) : liveDraw
  const { glance = 0 } = fall
  const { force, along } = push(fall)
  const square = 1 - glance
  // A scrape slides or spins them out. A square hit throws them on past
  // their skis from behind, or sits them down from the front.
  const odds = [
    0.3 + 1.1 * glance,
    0.25 + square * (0.5 + 0.9 * Math.max(0, along)),
    0.25 + square * (0.5 + 0.9 * Math.max(0, -along)),
    0.45 + 1.3 * glance,
  ]
  if (!replay && last >= 0) odds[last] = 0
  let pick = draw() * odds.reduce((a, b) => a + b)
  const choice = odds.findIndex((chance) => chance && (pick -= chance) < 0)
  if (!replay) last = choice
  const { sweep, roll, curl, split, kick } = falls[choice]
  return {
    sweep: sweep * (1 + 0.35 * glance),
    roll: roll * (1 - 0.45 * glance),
    curl: curl + 0.07 * along * square,
    split: split * (1 + 0.3 * glance),
    kick: kick * mix(1, 0.6, glance),
    strength: (0.84 + 0.31 * draw()) * mix(0.88, 1.06, force),
    delay: draw() * 0.09,
  }
}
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
export function braceFall(actor, kind, age, side = 1, rise = 1.7, duration = 1.15, motion) {
  const { limbs, torso, hips, helmet } = actor
  const up = ease(age, rise, rise + duration)
  const weight = ease(age, 0, 0.265) * (1 - up)
  if (!weight || !limbs) return
  const board = kind === 'board'
  const push = Math.sin(up * Math.PI)
  const reach = Math.sin(Math.PI * clamp(age / (0.62 + (motion?.delay ?? 0))))
  const kick = motion ? motion.strength * Math.sin(Math.PI * clamp((age - 0.13 - motion.delay) / 0.74)) : 0
  const curl = motion ? motion.curl * weight : 0
  const bend = weight * (0.12 + 0.08 * reach) + 0.11 * push + 0.22 * curl
  const shift = V(0, -bend, -0.45 * bend)
  torso.position.add(shift)
  hips.position.add(shift)
  torso.rotateX(0.14 * weight + 0.33 * push + curl * (1 + kick))
  if (motion) torso.rotateY(side * (0.22 * kick - 0.26 * motion.roll * weight))
  helmet.parent.rotateX(0.23 * weight - 0.21 * push - 0.86 * curl)
  if (motion) helmet.parent.rotateY(side * (0.35 * kick + 0.22 * motion.sweep * weight))
  for (const { s, shoe, hand, thigh, calf, upper, fore } of limbs) {
    const planted = board ? s < 0 : s * side < 0
    if (!board) {
      shoe.position.z += s * side * weight * (motion?.split ?? 0.24)
      shoe.position.y += weight * (planted ? 0.015 : 0.14 + kick * (motion?.kick ?? 0))
      if (motion) shoe.position.x += s * weight * (planted ? -0.018 : 0.051 + kick * 0.149)
      if (motion !== attached) {
        shoe.rotateX(weight * (planted ? -0.2 : 0.38 + 0.61 * kick))
        shoe.rotateY(weight * s * 0.32)
      }
    }
    const ankle = V(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
    const hip = thigh.position.clone().add(shift)
    const knee = V(Math.sin(shoe.rotation.y), 0, Math.cos(shoe.rotation.y))
    fold(thigh, calf, hip, ankle, knee, 0.434, 0.422, motion ? 1 : weight)

    const anchor = V(s * 0.183, 0.409, 0)
      .applyQuaternion(torso.quaternion)
      .add(torso.position)
    anchor.lerp(upper.position, 1 - weight)
    const spread = (planted ? 0.063 : 0.15) + 0.21 * reach
    const target = V(s * spread, planted ? -0.23 - 0.22 * push : -0.12 + 0.16 * reach, 0.34 + 0.065 * reach)
    if (board && side > 0) target.z = planted ? -0.35 : 0.18
    if (motion) {
      target.y += planted ? -0.115 * reach : 0.28 * kick
      target.z += planted ? 0.14 * reach : -0.31 * motion.roll - 0.23 * kick
      target.x += s * (planted ? 0.02 : 0.15 * motion.strength)
    }
    target.clampLength(0, 0.6).add(anchor)
    if (board) target.z = clamp(target.z, -0.207, 0.21)
    hand.position.lerp(target, weight)
    if (motion) {
      // Solve these arms once the shoulder contact height is known.
      upper.position.copy(anchor)
      continue
    }
    hand.rotateZ(-s * (weight * 0.42 + push * 0.39))
    const elbow = board ? V(s * 0.64, -0.49, side * 0.35) : V(-s * 0.14, -0.44, -1)
    fold(upper, fore, anchor, hand.position, elbow, 0.321, 0.283, weight)
  }
}

// Work in the skier's local slope frame. The hips slide along the snow
// as the body rolls, then a glove presses down before the legs unfold.
function tumble(actor, fall, motion) {
  const { age, side, tilt, rise, duration } = fall
  const { root, frame, torso, helmet, hips, limbs } = actor
  const up = ease(age, rise, rise + duration)
  const slide = ease(age, 0.09, 1.05 + motion.delay) * (1 - up)
  const turn = side * motion.sweep * motion.strength * slide
  const hit = Math.sin(Math.PI * clamp((age - 0.33) / 0.32))
  const angle = side * tilt * (1.51 + 0.11 * hit)
  const roll = side * motion.roll * (0.74 * tilt + 0.26 * slide)
  const sin = Math.sin(angle)
  const normal = V(sin * Math.cos(roll), Math.cos(angle), sin * Math.sin(roll))
  const support = normal.clone().multiply(frame.scale)
  const length = support.length()
  const head = helmet.parent.position.clone().applyQuaternion(torso.quaternion).add(torso.position)
  let lift = Math.max(0.16 - support.dot(hips.position), 0.179 - support.dot(head))
  for (const { shoe, calf, upper } of limbs) {
    const toe = V(0, 0.037, 0.184).applyQuaternion(shoe.quaternion).add(shoe.position)
    const heel = V(0, 0.062, -0.114).applyQuaternion(shoe.quaternion).add(shoe.position)
    lift = Math.max(
      lift,
      0.068 - support.dot(toe),
      0.071 - support.dot(heel),
      0.094 - support.dot(calf.position),
      0.108 - support.dot(upper.position),
    )
  }
  const weight = ease(tilt, 0, 0.65)
  const height = mix(0.042, lift, weight) + 0.047 * hit
  for (const { s, hand, upper, fore } of limbs) {
    const planted = s * side < 0
    const wrist = hand.position
    const reach = wrist.clone().sub(upper.position)
    const dy = 0.077 - height - support.dot(wrist)
    reach.addScaledVector(support, (weight * (planted ? dy : Math.max(0, dy))) / support.lengthSq())
    wrist.copy(upper.position).add(reach.clampLength(0.18, 0.594))
    const elbow = V(s * 0.61, -0.39, -1).lerp(normal.clone().add(V(s * 0.37, -0.54, -0.72)), weight)
    fold(upper, fore, upper.position, wrist, elbow, 0.321, 0.283)
    // Fan the poles out on the slope, keeping the baskets above snow.
    const axis = V(0, -1, 0).applyQuaternion(hand.quaternion)
    const tip = V(s * 0.32, -0.76, planted ? 0.67 : -0.62)
    const depth = clamp((height + support.dot(wrist) - 0.026) / (poleLength * length), -0.2, 0.99)
    const vertical = Math.max(-depth, mix(axis.dot(support) / length, -depth, weight))
    axis.lerp(tip, weight)
    axis.addScaledVector(support, -axis.dot(support) / support.lengthSq()).normalize()
    axis.multiplyScalar(Math.sqrt(1 - vertical * vertical)).addScaledVector(support, vertical / length)
    hand.quaternion.setFromUnitVectors(down, axis)
  }
  root.rotateY(turn)
  root.translateX(root.scale.y * frame.scale.y * hips.position.y * sin)
  root.translateY(root.scale.y * (height - 0.042))
  root.rotateZ(angle)
  root.rotateY(roll)
}

// The player keeps both bindings through the slide. Keep the blades close
// to parallel and level instead of reusing the released-ski guest pose.
const attached = { roll: 0, sweep: 0, strength: 1, delay: 0, curl: 0.02, split: 0.04, kick: 0.08 }
export function skiFall(actor, fall) {
  braceFall(actor, 'ski', fall.age, fall.side, fall.rise, fall.duration, attached)
  tumble(actor, fall, attached)
}

export function recoverGuest(actor, kind, fall, pitch, roll) {
  // A pool slot may change hands on the very next frame. Always set the
  // blade visibility from this guest, including after offscreen recovery.
  // A replay can also show them in the seconds before the hit.
  const down = !!fall && !fall.upright && fall.age > 0
  const bare = down && shedsMitts(kind, fall.glance)
  for (const { shoe, hand } of actor.limbs) {
    if (kind === 'ski') for (const blade of shoe.children) blade.visible = !down
    // Only the liner is left once the outer mitt has come off.
    hand.scale.setScalar(bare ? 1 - 0.16 * fall.tilt : 1)
  }
  // The recorder can sample the exact impact, before the first slide.
  // Choose the motion now while keeping the standing pose at age zero.
  if (kind === 'ski' && fall && !fall.upright && fall.age >= 0) fall.motion ??= skierMotion(fall)
  if (!down) return
  const { age, side, rise, duration, tilt, glance = 0 } = fall
  const root = actor.root
  const motion = kind === 'ski' ? fall.motion : null
  braceFall(actor, kind, age, side, rise, duration, motion)
  if (motion) return tumble(actor, fall, motion)
  if (kind === 'walk') root.rotation.set(pitch * tilt, root.rotation.y, roll * tilt, 'YXZ')
  const angle = side * tilt * (1.52 + 0.065 * Math.sin(11 * age) * Math.exp(-2 * age))
  // Rotate around the pelvis, keeping the centre of the visible body
  // above the moving contact point even on a banked piste.
  const height = actor.frame.scale.y * root.scale.y
  // A scrape spins them round on the way down. Anyone hit square on is
  // knocked flat with a harder bounce.
  const { force } = push(fall)
  const vary = Math.sin((fall.x ?? 0) * 12.9 + (fall.z ?? 0) * 7.8)
  const spin = side * (0.14 + 0.86 * glance + 0.16 * vary) * ease(age, 0.08, 0.96)
  root.rotateY(spin * (1 - ease(age, rise, rise + duration)))
  root.translateX(height * (kind === 'walk' ? 0.82 : 0.72) * Math.sin(angle))
  const bounce = age < rise ? 0.044 + 0.062 * force * (1 - glance) : 0
  root.translateY(height * (0.23 * tilt + bounce * Math.sin(Math.PI * tilt)))
  root.rotateZ(angle)
}
