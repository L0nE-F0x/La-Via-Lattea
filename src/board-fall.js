import { Euler, Quaternion } from 'three/webgpu'
import { V, mix, clamp } from './geometry.js'
import { fallImpactTime } from './riding.js'
import { smooth } from './lift-system.js'
import { fold } from './guest-fall.js'

// In the rider's stance +X runs along the board towards the tail and
// +Z points across it towards the toes. Positive roll lands on the heels.
// Solve in this frame so turning through switch never swaps the bindings.
const rotation = new Euler()
const palm = new Quaternion()
const palmsUp = V()
const _centre = V()
const _head = V()
const _shoulder = V()
const _ankle = V()
const _hip = V()
const _knee = V()
const _anchor = V()
const _target = V()
const _snowTmp = V()
const _wrist = V()
const _pole = V()
const _arm = V()
const _reachAxis = V()
const _probe = V()
const _charOut = { wrap: 0, daze: 0, rebound: 0, thrown: 0, flail: 0 }
const rigid = new Set(['tree', 'rock', 'obstacle'])
const people = new Set(['ski', 'board', 'walk'])
const bell = (age, centre, width) => Math.exp(-(((age - centre) / width) ** 2))

// What the rider hit, on top of the shared slide. A trunk folds them round
// it and leaves them shaking their head. Another rider knocks them over for
// a second bounce. A scrape spins them out with an arm in the air. Every
// part depends on the age of the fall alone, so it can be drawn at any time.
function character({ kind, age, force, rise, glance = 0 }, hit) {
  const square = 1 - glance
  const power = 0.62 + 0.38 * force
  const wall = rigid.has(kind) ? square : 0
  const person = people.has(kind)
  _charOut.wrap = wall * power * Math.sin(Math.PI * clamp(age / (0.72 * hit))) ** 1.3
  _charOut.daze = wall * smooth(hit + 0.2, hit + 0.55, age) * (1 - smooth(rise - 0.1, rise + 0.3, age))
  _charOut.rebound = person ? square * power * bell(age, hit + 0.27, 0.115) : 0
  _charOut.thrown = person ? square * power * bell(age, 0.72 * hit, 0.14) : 0
  _charOut.flail = glance * smooth(0.04, 0.8 * hit, age) * (1 - smooth(hit + 0.14, hit + 0.5, age))
  return _charOut
}

export function poseBoardFall(actor, fall) {
  const { age, side, tilt, force, rise, duration, lead = 1 } = fall
  if (!tilt) return 0
  const { root, torso, hips, helmet, limbs } = actor
  const toe = side < 0
  const hit = fallImpactTime(force)
  const { wrap, daze, rebound, thrown, flail } = character(fall, hit)
  const impact = Math.exp(-(((age - hit) / 0.13) ** 2)) * (0.58 + 0.42 * force)
  const slide = smooth(hit, rise, age)
  const recovery = clamp((age - rise) / duration)
  const press = smooth(0, 0.43, recovery)
  const squat = smooth(0.13, 0.54, recovery)
  const weight = smooth(0, 0.77, tilt)
  const angle = side * tilt * ((toe ? 1.46 : 1.27) + 0.06 * impact + 0.17 * rebound - 0.02 * flail)
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)

  // The hips fold first on heels. On toes the knees take the load before
  // the chest drops onto the forearms. Draw the board back under the hips
  // only after the shoulders have lifted.
  // The visible rigid hips indicate the bulkier fallback jacket and
  // trouser cuffs. Allow for their thickness until the fitted suit loads.
  const padding = hips.visible ? 0.052 : 0
  const height = (toe ? 0.925 : 0.756) - 0.071 * impact - (toe ? 0.365 : 0.22) * squat - 0.11 * wrap
  const back = (toe ? 0.026 + 0.75 * padding : 0.238 - padding) + 0.029 * impact + 0.142 * squat
  const centre = _centre.set(-lead * (0.031 + 0.036 * press), height, -back)
  torso.position.lerp(centre, weight)
  centre.y -= 0.021
  hips.position.lerp(centre, weight)
  hips.rotation.y = mix(hips.rotation.y, -lead * (0.12 + 0.08 * press), weight)
  hips.rotation.z = mix(hips.rotation.z, side * lead * (0.085 - 0.04 * slide), weight)
  const pitch = toe
    ? 0.142 + 0.073 * impact - 0.1 * slide - 0.28 * press + 0.53 * squat
    : -0.055 - 0.033 * impact + 0.245 * slide + 0.94 * press
  const turn = -lead * (0.31 + 0.093 * slide + 0.09 * press)
  torso.rotation.set(
    mix(torso.rotation.x, pitch, weight) + 0.62 * wrap + 0.16 * rebound,
    mix(torso.rotation.y, turn, weight) - lead * (0.38 * thrown - 0.34 * flail),
    mix(torso.rotation.z, side * lead * (0.11 + 0.075 * impact), weight) + side * lead * 0.2 * thrown,
    'YXZ',
  )
  const neck = helmet.parent
  const tuck = toe ? -0.33 - 0.16 * slide : 0.56 - 0.12 * slide - 0.92 * press
  neck.rotation.set(
    mix(neck.rotation.x, tuck, weight) - 0.34 * wrap + 0.2 * rebound,
    mix(neck.rotation.y, -lead * (0.42 + (toe ? 0.49 : 0.21) * slide), weight) +
      0.21 * daze * Math.sin(7.4 * (age - hit)) +
      lead * 0.3 * flail,
    mix(neck.rotation.z, -side * lead * 0.11, weight) + 0.09 * daze * Math.sin(3.7 * (age - hit)),
  )

  // Support along the slope normal, measured from the edge, heel cup
  // and protruding boot toes. A hard impact can kick the edge clear.
  const normal = (p) => p.y * cos + p.z * sin
  const edge = Math.abs(sin)
  const head = _head.copy(neck.position).applyQuaternion(torso.quaternion).add(torso.position)
  const shoulder = _shoulder
    .set(-side * lead * 0.183, 0.409, 0)
    .applyQuaternion(torso.quaternion)
    .add(torso.position)
  let y = Math.max(
    0.145 * edge,
    0.166 * edge - 0.035 * cos,
    toe ? 0.181 * edge - 0.067 * cos : 0.206 * edge - 0.265 * cos,
    0.141 + padding - normal(hips.position),
    0.134 + padding - normal(shoulder),
    0.183 - normal(head),
  )
  for (const { s, shoe, thigh, calf } of limbs) {
    const ankle = _ankle.set(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
    const hip = _hip
      .set(s * 0.099, 0, 0)
      .applyQuaternion(hips.quaternion)
      .add(hips.position)
    hip.y += 0.021
    const knee = _knee.set(Math.sin(shoe.rotation.y) + s * weight * 0.16, 0, 1)
    fold(thigh, calf, hip, ankle, knee, 0.434, 0.422)
    y = Math.max(y, 0.089 + 0.46 * padding - normal(calf.position))
  }

  // Keep the bracing palms on the moving snow plane. As the rider
  // pushes up they release at arm's length and open for balance.
  const x = sin * (0.66 - 0.11 * squat)
  const brace = smooth(0, 0.68, tilt)
  const reach = Math.sin(brace * Math.PI)
  const fromSnow = (out, lateral, up, across) =>
    out.set(lateral, cos * up - sin * across, sin * up + cos * across)
  for (const { s, upper, fore, hand } of limbs) {
    const anchor = _anchor
      .set(s * 0.183, 0.409, 0)
      .applyQuaternion(torso.quaternion)
      .add(torso.position)
    const planted = toe || s === -lead
    let target
    if (planted) {
      const sideReach = toe ? 0.351 + 0.047 * s * lead : 0.424
      const across = toe ? 0.937 + 0.042 * s * lead - 0.137 * slide : -0.236
      target = fromSnow(_target, s * sideReach, 0.073 - y, across - x).sub(anchor)
    } else {
      // The free glove sweeps from beside the chest towards the board.
      target = fromSnow(
        _target,
        s * (0.322 - 0.11 * slide + 0.119 * press),
        0.226 + 0.092 * impact - 0.098 * slide - 0.127 * press,
        0.277 + 0.107 * slide + 0.096 * press,
      )
      // Reach up and out for balance through a scrape.
      target.lerp(fromSnow(_snowTmp, s * 0.43, 0.39 + 0.07 * Math.sin(9 * age), 0.05), 0.85 * flail)
      target.lerp(fromSnow(_snowTmp, s * 0.5, 0.24, -0.16), 0.7 * Math.max(thrown, rebound))
    }
    const wrist = _wrist.subVectors(hand.position, upper.position)
    const pole = _pole.subVectors(fore.position, upper.position)
    pole.addScaledVector(wrist, -pole.dot(wrist) / wrist.lengthSq()).normalize()
    wrist.lerp(target, brace)
    wrist.x += s * 0.221 * reach * (1 - wrap)
    // Both forearms come up in front of the face before a trunk.
    wrist.lerp(palmsUp.set(s * -0.05, 0.1, 0.42), 0.74 * wrap)
    wrist.clampLength(0.235, 0.596)
    hand.position.copy(anchor).add(wrist)
    const lift = toe ? 1.25 : planted ? 0.21 : -0.31
    pole.lerp(fromSnow(_snowTmp, s * 0.89, lift, -0.69), brace)
    pole.lerp(palmsUp.set(s * 0.72, -0.5, -0.2), 0.8 * wrap)
    fold(upper, fore, anchor, hand.position, pole, 0.321, 0.283)
    // Carry the sleeve round the elbow without spinning the forearm
    // independently when a glove reaches out towards the snow.
    const arm = _arm.subVectors(fore.position, anchor).normalize()
    const reachAxis = _reachAxis.subVectors(hand.position, fore.position).normalize()
    palm.setFromUnitVectors(arm, reachAxis).multiply(upper.quaternion)
    fore.quaternion.slerp(palm, brace)
    if (planted) {
      palm.setFromEuler(rotation.set(angle, s * (toe ? -1.62 : -1.84), s * 1.44))
      hand.quaternion.slerp(palm, brace)
    } else hand.quaternion.slerp(fore.quaternion, brace)
  }
  root.translateX(x)
  root.translateY(y)
  root.rotateZ(angle)
  return angle
}

// The body and board can span different patches of snow near a piste
// shoulder. Check the extremities against the raised surface after the
// articulated pose has found support on the local tangent plane.
export function groundFall(actor, fall, floor) {
  const angle = poseBoardFall(actor, fall)
  const { root, hips, limbs, torso, helmet } = actor
  const { tilt, side } = fall
  const probe = _probe
  const edge = root.localToWorld(V(-side * 0.135, 0, 0))
  const body = hips.getWorldPosition(V()).lerp(torso.localToWorld(probe.set(0, 0.38, 0)), 0.42)
  body.lerp(root.position, 1 - tilt)
  const gap = edge.y - floor(edge.x, edge.z)
  let lift = -gap
  const support = (point, radius) => {
    lift = Math.max(lift, floor(point.x, point.z) + radius - point.y)
  }
  support(root.localToWorld(probe.set(-Math.sign(angle) * 0.135, 0, -0.61)), 0)
  support(root.localToWorld(probe.set(-Math.sign(angle) * 0.135, 0, 0.61)), 0)
  support(hips.getWorldPosition(probe), 0.128)
  support(helmet.getWorldPosition(probe), 0.146)
  for (const { hand, calf } of limbs) {
    support(hand.getWorldPosition(probe), 0.053)
    support(calf.getWorldPosition(probe), 0.082)
  }
  const correction = clamp(lift, 0, 0.12) * tilt
  root.position.y += correction
  edge.y += correction
  body.y += correction
  return { body, edge, tilt, gap: Math.max(0, gap + correction - 0.014) }
}
